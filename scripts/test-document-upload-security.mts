/**
 * test-document-upload-security.mts
 *
 * Comprehensive regression tests for Phase 2B upload security fixes:
 *   1. isSupportedDocument() awaits async validators correctly
 *   2. isSupportedCopilotFile() DOCX and legacy DOC branches execute properly
 *   3. DOCX decompression is bounded — oversized entries and malformed ZIPs are rejected
 *   4. WebP signature validation (RIFF/WEBP markers)
 *   5. MIME/extension conflict rejection (valid PDF sent as text/plain with .txt extension)
 *   6. Route authentication with signed backend JWT and database-backed role resolution
 *   7. Class knowledge authorization & LLM context-building path
 *   8. Assignment attachment endpoint status (unmounted in production) & isolated handler testing
 */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';
import * as CFB from 'cfb';
import jwt from 'jsonwebtoken';
import {
  hasPdfSignature,
  isPathInside,
  parseUploadLimit,
  isSafeAttachmentId,
  isSupportedCopilotFile,
  isSupportedDocument,
  isValidDocx,
  isValidLegacyDoc,
  isValidPdf,
  isValidWebP,
  safeOriginalFilename,
  DOCX_ENTRY_MAX_BYTES,
  DOCX_VALIDATION_BUDGET_BYTES,
} from '../server/services/uploadSecurity.js';

// ─── Fixture builders ───────────────────────────────────────────────────────

/**
 * A genuine minimal PDF with one empty page — parseable by unpdf/pdfjs.
 */
const MINIMAL_PDF = Buffer.from(
  `%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << >> >>
endobj
4 0 obj
<< /Length 0 >>
stream
endstream
endobj
xref
0 5
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000226 00000 n 
trailer
<< /Root 1 0 R /Size 5 >>
startxref
275
%%EOF`
);

const deflate = promisify(zlib.deflateRaw);

/**
 * Builds a minimal valid DOCX archive in memory.
 * Uses raw Deflate (method 8) for the three required entries.
 */
async function buildMinimalDocx(): Promise<Buffer> {
  const entries: { name: string; content: Buffer }[] = [
    {
      name: '[Content_Types].xml',
      content: Buffer.from(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
          '</Types>'
      ),
    },
    {
      name: '_rels/.rels',
      content: Buffer.from(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
          '</Relationships>'
      ),
    },
    {
      name: 'word/document.xml',
      content: Buffer.from(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<w:document xmlns:wpc="http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas" ' +
          'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
          '<w:body><w:p><w:r><w:t>Hello</w:t></w:r></w:p></w:body>' +
          '</w:document>'
      ),
    },
  ];

  const parts: Buffer[] = [];
  const centralDir: Buffer[] = [];

  let offset = 0;
  for (const { name, content } of entries) {
    const nameBytes = Buffer.from(name, 'utf8');
    const compressed = await deflate(content);
    const crc = crc32(content);

    // Local file header
    const localHeader = Buffer.allocUnsafe(30 + nameBytes.length);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0, 6); // flags
    localHeader.writeUInt16LE(8, 8); // method: deflate
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0, 12); // mod date
    localHeader.writeUInt32LE(crc >>> 0, 14); // crc32
    localHeader.writeUInt32LE(compressed.length, 18); // compressed size
    localHeader.writeUInt32LE(content.length, 22); // uncompressed size
    localHeader.writeUInt16LE(nameBytes.length, 26); // name length
    localHeader.writeUInt16LE(0, 28); // extra length
    nameBytes.copy(localHeader, 30);

    parts.push(localHeader, compressed);

    // Central directory entry
    const cdEntry = Buffer.allocUnsafe(46 + nameBytes.length);
    cdEntry.writeUInt32LE(0x02014b50, 0); // signature
    cdEntry.writeUInt16LE(20, 4); // version made by
    cdEntry.writeUInt16LE(20, 6); // version needed
    cdEntry.writeUInt16LE(0, 8); // flags
    cdEntry.writeUInt16LE(8, 10); // method
    cdEntry.writeUInt16LE(0, 12); // mod time
    cdEntry.writeUInt16LE(0, 14); // mod date
    cdEntry.writeUInt32LE(crc >>> 0, 16); // crc32
    cdEntry.writeUInt32LE(compressed.length, 20); // compressed size
    cdEntry.writeUInt32LE(content.length, 24); // uncompressed size
    cdEntry.writeUInt16LE(nameBytes.length, 28); // name length
    cdEntry.writeUInt16LE(0, 30); // extra length
    cdEntry.writeUInt16LE(0, 32); // comment length
    cdEntry.writeUInt16LE(0, 34); // disk start
    cdEntry.writeUInt16LE(0, 36); // int attrs
    cdEntry.writeUInt32LE(0, 38); // ext attrs
    cdEntry.writeUInt32LE(offset, 42); // local header offset
    nameBytes.copy(cdEntry, 46);
    centralDir.push(cdEntry);

    offset += localHeader.length + compressed.length;
  }

  const cdBuffer = Buffer.concat(centralDir);
  const eocd = Buffer.allocUnsafe(22);
  eocd.writeUInt32LE(0x06054b50, 0); // EOCD signature
  eocd.writeUInt16LE(0, 4); // disk number
  eocd.writeUInt16LE(0, 6); // start disk
  eocd.writeUInt16LE(entries.length, 8); // entries on disk
  eocd.writeUInt16LE(entries.length, 10); // total entries
  eocd.writeUInt32LE(cdBuffer.length, 12); // CD size
  eocd.writeUInt32LE(offset, 16); // CD offset
  eocd.writeUInt16LE(0, 20); // comment length

  return Buffer.concat([...parts, cdBuffer, eocd]);
}

/** CRC-32 table-based implementation (no deps). */
function crc32(buf: Buffer): number {
  const table = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) {
        if (c & 1) c = 0xedb88320 ^ (c >>> 1);
        else c = c >>> 1;
      }
      t[n] = c;
    }
    return t;
  })();
  let crc = 0xffffffff;
  for (const byte of buf) crc = table[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/**
 * Builds a minimal legacy DOC (OLE2 Compound File) with a real CFB structure.
 */
function buildMinimalLegacyDoc(): Buffer {
  const cfb = CFB.utils.cfb_new();
  CFB.utils.cfb_add(cfb, 'WordDocument', Buffer.alloc(32));
  return Buffer.from(CFB.write(cfb, { type: 'buffer' }) as Uint8Array);
}

/**
 * A minimal valid WebP buffer: RIFF + 4-byte size + WEBP + VP8  + minimal chunk.
 */
function buildMinimalWebP(): Buffer {
  const buf = Buffer.alloc(30);
  Buffer.from('RIFF').copy(buf, 0);
  buf.writeUInt32LE(22, 4); // file size - 8
  Buffer.from('WEBP').copy(buf, 8);
  Buffer.from('VP8 ').copy(buf, 12);
  buf.writeUInt32LE(10, 16); // chunk size
  buf[20] = 0x30; buf[21] = 0x01; buf[22] = 0x00;
  return buf;
}

// ─── Section 1: Core validation unit tests ──────────────────────────────────

console.log('Section 1: Core validation unit tests');

assert.equal(hasPdfSignature(MINIMAL_PDF), true, 'MINIMAL_PDF has PDF signature');
assert.equal(hasPdfSignature(Buffer.from('not a pdf')), false, 'Garbage buffer fails PDF signature');

// isValidPdf — genuine valid PDF (parsed by unpdf)
assert.equal(await isValidPdf(MINIMAL_PDF), true, 'MINIMAL_PDF is a valid PDF');
assert.equal(await isValidPdf(Buffer.from('%PDF-invalid')), false, 'PDF signature + invalid body is rejected');
assert.equal(await isValidPdf(Buffer.from('not a pdf')), false, 'Non-PDF bytes are rejected');

// isValidDocx — genuine valid DOCX package
const MINIMAL_DOCX = await buildMinimalDocx();
assert.ok(MINIMAL_DOCX.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])), 'DOCX starts with ZIP sig');
assert.equal(await isValidDocx(MINIMAL_DOCX), true, 'Genuine minimal DOCX passes validation');
assert.equal(await isValidDocx(Buffer.from('PK\x03\x04not-a-real-zip')), false, 'Fake ZIP is rejected as DOCX');
assert.equal(await isValidDocx(MINIMAL_PDF), false, 'PDF bytes are rejected as DOCX');

// isValidLegacyDoc — genuine minimal legacy DOC fixture
const MINIMAL_DOC = buildMinimalLegacyDoc();
assert.equal(isValidLegacyDoc(MINIMAL_DOC), true, 'Genuine minimal legacy DOC passes validation');
assert.equal(isValidLegacyDoc(Buffer.from('not a doc')), false, 'Garbage buffer is rejected as legacy DOC');
assert.equal(isValidLegacyDoc(MINIMAL_PDF), false, 'PDF bytes are rejected as legacy DOC');

// isValidWebP — RIFF/WEBP markers
const MINIMAL_WEBP = buildMinimalWebP();
assert.equal(isValidWebP(MINIMAL_WEBP), true, 'Genuine minimal WebP passes validation');
assert.equal(isValidWebP(Buffer.from('RIFF____JPEG')), false, 'RIFF with non-WEBP marker rejected');
assert.equal(isValidWebP(Buffer.from('not webp')), false, 'Non-RIFF buffer rejected as WebP');
assert.equal(isValidWebP(Buffer.alloc(6)), false, 'Too-short buffer rejected as WebP');

// parseUploadLimit
assert.equal(parseUploadLimit(undefined, 100), 100);
assert.equal(parseUploadLimit('250', 100), 250);
assert.equal(parseUploadLimit('1.5', 100), 100);
assert.equal(parseUploadLimit('0', 100), 100);
assert.equal(parseUploadLimit('-1', 100), 100);
assert.equal(parseUploadLimit('not-a-number', 100), 100);
assert.equal(parseUploadLimit('Infinity', 100), 100);
assert.equal(parseUploadLimit('NaN', 100), 100);

// safeOriginalFilename, isSafeAttachmentId, isPathInside
assert.equal(safeOriginalFilename('../../private.pdf'), 'private.pdf');
assert.equal(isSafeAttachmentId('attachment_01'), true);
assert.equal(isSafeAttachmentId('../escape'), false);
assert.equal(isPathInside('uploads/attachments', 'uploads/attachments/file.pdf'), true);
assert.equal(isPathInside('uploads/attachments', 'uploads/attachments/../secret'), false);

console.log('✓ Section 1 passed');

// ─── Section 2: isSupportedDocument (awaits async validators correctly) ─────

console.log('Section 2: isSupportedDocument awaits async validators');

assert.equal(await isSupportedDocument(MINIMAL_PDF), true, 'Real PDF is a supported document');
assert.equal(await isSupportedDocument(MINIMAL_DOCX), true, 'Real DOCX is a supported document');
assert.equal(await isSupportedDocument(MINIMAL_DOC), true, 'Real legacy DOC is a supported document');
assert.equal(await isSupportedDocument(Buffer.from('PK\x03\x04not-a-docx')), false, 'Fake DOCX ZIP is not a supported document');
assert.equal(await isSupportedDocument(Buffer.from('garbage')), false, 'Garbage buffer is not a supported document');
// Promise-as-boolean regression: if isSupportedDocument returned a Promise for isValidPdf
// instead of awaiting it, all non-DOCX, non-DOC buffers would pass. Verify the rejection:
assert.equal(await isSupportedDocument(Buffer.from('%PDF-broken-body')), false, 'PDF sig + unreadable body is rejected');

console.log('✓ Section 2 passed');

// ─── Section 3: isSupportedCopilotFile — doc branch ─────────────────────────

console.log('Section 3: isSupportedCopilotFile doc branch');

assert.equal(await isSupportedCopilotFile(MINIMAL_DOCX, 'doc'), true, 'Real DOCX passes doc validation');
assert.equal(await isSupportedCopilotFile(MINIMAL_DOC, 'doc'), true, 'Real legacy DOC passes doc validation');
assert.equal(await isSupportedCopilotFile(Buffer.from('PK\x03\x04not-a-real-zip'), 'doc'), false, 'Fake ZIP fails doc validation');
assert.equal(await isSupportedCopilotFile(MINIMAL_PDF, 'pdf'), true, 'Real PDF passes pdf validation');
assert.equal(await isSupportedCopilotFile(Buffer.from('not a pdf'), 'pdf'), false, 'Garbage fails pdf validation');
assert.equal(await isSupportedCopilotFile(Buffer.from('plain text'), 'text'), true, 'Plain text passes text validation');
assert.equal(await isSupportedCopilotFile(Buffer.from([0, 1, 2]), 'text'), false, 'Binary data fails text validation');
// WebP as image type
assert.equal(await isSupportedCopilotFile(MINIMAL_WEBP, 'image'), true, 'Valid WebP passes image validation');
assert.equal(await isSupportedCopilotFile(Buffer.from('RIFF____JPEG'), 'image'), false, 'Non-WEBP RIFF fails image validation');
// PNG as image type
const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
assert.equal(await isSupportedCopilotFile(PNG_HEADER, 'image'), true, 'PNG header passes image validation');

console.log('✓ Section 3 passed');

// ─── Section 4: MIME/extension conflict tests ────────────────────────────────

console.log('Section 4: MIME and extension conflict tests');

// A valid PDF sent as text/plain with a .txt filename must be rejected by the text validator
// (the PDF binary content is not valid UTF-8 text)
assert.equal(
  await isSupportedCopilotFile(MINIMAL_PDF, 'text', 'document.txt', 'text/plain'),
  false,
  'Valid PDF bytes sent as text/plain must be rejected by text validator'
);

// Valid PDF content, PDF MIME type — must pass
assert.equal(
  await isSupportedCopilotFile(MINIMAL_PDF, 'pdf', 'document.pdf', 'application/pdf'),
  true,
  'Valid PDF with correct MIME/extension passes'
);

// DOCX bytes sent as pdf type must fail (no PDF signature)
assert.equal(
  await isSupportedCopilotFile(MINIMAL_DOCX, 'pdf', 'fake.pdf', 'application/pdf'),
  false,
  'DOCX bytes labeled as PDF must be rejected'
);

// PDF bytes sent as doc type must fail (no ZIP or OLE2 signature)
assert.equal(
  await isSupportedCopilotFile(MINIMAL_PDF, 'doc', 'fake.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
  false,
  'PDF bytes labeled as DOCX must be rejected'
);

console.log('✓ Section 4 passed');

// ─── Section 5: DOCX bounded decompression tests ────────────────────────────

console.log('Section 5: DOCX bounded decompression (zip bomb defense)');

/**
 * Builds a DOCX-shaped ZIP where word/document.xml decompresses to `expandedSize` bytes.
 */
async function buildOversizedDocxEntry(expandedSize: number): Promise<Buffer> {
  const bigContent = Buffer.alloc(expandedSize, 0x41); // 'A' * expandedSize
  const entries: { name: string; content: Buffer }[] = [
    {
      name: '[Content_Types].xml',
      content: Buffer.from(
        '<?xml version="1.0"?>' +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '</Types>'
      ),
    },
    {
      name: '_rels/.rels',
      content: Buffer.from('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>'),
    },
    {
      name: 'word/document.xml',
      content: bigContent,
    },
  ];

  const parts: Buffer[] = [];
  const centralDir: Buffer[] = [];
  let offset = 0;

  for (const { name, content } of entries) {
    const nameBytes = Buffer.from(name, 'utf8');
    const compressed = await deflate(content);
    const crcVal = crc32(content);

    const localHeader = Buffer.allocUnsafe(30 + nameBytes.length);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crcVal >>> 0, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(content.length, 22);
    localHeader.writeUInt16LE(nameBytes.length, 26);
    localHeader.writeUInt16LE(0, 28);
    nameBytes.copy(localHeader, 30);
    parts.push(localHeader, compressed);

    const cdEntry = Buffer.allocUnsafe(46 + nameBytes.length);
    cdEntry.writeUInt32LE(0x02014b50, 0);
    cdEntry.writeUInt16LE(20, 4);
    cdEntry.writeUInt16LE(20, 6);
    cdEntry.writeUInt16LE(0, 8);
    cdEntry.writeUInt16LE(8, 10);
    cdEntry.writeUInt16LE(0, 12);
    cdEntry.writeUInt16LE(0, 14);
    cdEntry.writeUInt32LE(crcVal >>> 0, 16);
    cdEntry.writeUInt32LE(compressed.length, 20);
    cdEntry.writeUInt32LE(content.length, 24);
    cdEntry.writeUInt16LE(nameBytes.length, 28);
    cdEntry.writeUInt16LE(0, 30);
    cdEntry.writeUInt16LE(0, 32);
    cdEntry.writeUInt16LE(0, 34);
    cdEntry.writeUInt16LE(0, 36);
    cdEntry.writeUInt32LE(0, 38);
    cdEntry.writeUInt32LE(offset, 42);
    nameBytes.copy(cdEntry, 46);
    centralDir.push(cdEntry);

    offset += localHeader.length + compressed.length;
  }

  const cdBuffer = Buffer.concat(centralDir);
  const eocd = Buffer.allocUnsafe(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuffer.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...parts, cdBuffer, eocd]);
}

// An entry that expands to DOCX_ENTRY_MAX_BYTES + 1 byte must be rejected,
// and validation must terminate without buffering the full expanded content.
const oversizedEntrySize = DOCX_ENTRY_MAX_BYTES + 1;
const oversizedDocx = await buildOversizedDocxEntry(oversizedEntrySize);
const t0 = Date.now();
const oversizedResult = await isValidDocx(oversizedDocx);
const elapsed = Date.now() - t0;
assert.equal(oversizedResult, false, 'DOCX with oversized entry must be rejected');
assert.ok(elapsed < 5000, `Validation of oversized entry must stop quickly (took ${elapsed}ms)`);

// A malformed ZIP (truncated) must be rejected gracefully
assert.equal(await isValidDocx(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00])), false, 'Truncated ZIP rejected');
// Totally garbage bytes
assert.equal(await isValidDocx(Buffer.alloc(256, 0xff)), false, 'Garbage bytes rejected as DOCX');

console.log(`✓ Section 5 passed (oversized entry validation took ${elapsed}ms)`);

// ─── Section 6: Route-level authentication & authorization with signed JWT ───

console.log('Section 6: Route authentication with signed backend JWT');

const TEST_JWT_SECRET = 'upload-security-test-secret-key-32-chars-long';
process.env.JWT_SECRET = TEST_JWT_SECRET;

const testRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'elora-upload-security-'));
const previousCwd = process.cwd();
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
process.env.SUPABASE_DB_URL = '';
process.chdir(testRoot);

try {
  const testDb = new Database(path.join(testRoot, 'elora.db'));
  testDb.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      email TEXT,
      role TEXT NOT NULL,
      name TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE classes (
      id TEXT PRIMARY KEY,
      name TEXT,
      teacher_id TEXT NOT NULL
    );
    CREATE TABLE enrollments (
      class_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      status TEXT NOT NULL
    );
    CREATE TABLE parent_children (
      parent_id TEXT NOT NULL,
      child_id TEXT NOT NULL
    );
    CREATE TABLE class_knowledge (
      id TEXT PRIMARY KEY,
      class_id TEXT NOT NULL,
      file_name TEXT,
      filename TEXT,
      content TEXT,
      extracted_text TEXT NOT NULL
    );
    CREATE TABLE assignments (
      id TEXT PRIMARY KEY,
      title TEXT,
      teacher_id TEXT NOT NULL,
      class_id TEXT
    );
    CREATE TABLE assignment_attachments (
      assignment_id TEXT NOT NULL,
      attachment_id TEXT NOT NULL,
      file_name TEXT,
      mime_type TEXT,
      size_bytes INTEGER,
      storage_path TEXT,
      uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (assignment_id, attachment_id)
    );

    INSERT INTO users (id, email, role, name) VALUES
      ('jwt_teacher_1', 'teacher1@elora.test', 'teacher', 'Teacher Jenkins'),
      ('jwt_teacher_2', 'teacher2@elora.test', 'teacher', 'Teacher Smith'),
      ('jwt_student_1', 'student1@elora.test', 'student', 'Student Alice'),
      ('jwt_parent_1', 'parent1@elora.test', 'parent', 'Parent Bob');

    INSERT INTO classes (id, name, teacher_id) VALUES
      ('class-owned', 'Math 101', 'jwt_teacher_1'),
      ('class-other', 'Science 101', 'jwt_teacher_2');

    INSERT INTO enrollments (class_id, student_id, status) VALUES
      ('class-owned', 'jwt_student_1', 'active');

    INSERT INTO parent_children (parent_id, child_id) VALUES
      ('jwt_parent_1', 'jwt_student_1');

    INSERT INTO assignments (id, title, teacher_id, class_id) VALUES
      ('asg-owned', 'Homework 1', 'jwt_teacher_1', 'class-owned'),
      ('asg-other', 'Lab 1', 'jwt_teacher_2', 'class-other');
  `);
  testDb.close();

  // Create signed backend JWTs using JWT_SECRET
  const teacherToken = jwt.sign({ id: 'jwt_teacher_1' }, TEST_JWT_SECRET);
  const otherTeacherToken = jwt.sign({ id: 'jwt_teacher_2' }, TEST_JWT_SECRET);
  const studentToken = jwt.sign({ id: 'jwt_student_1' }, TEST_JWT_SECRET);
  const parentToken = jwt.sign({ id: 'jwt_parent_1' }, TEST_JWT_SECRET);

  const express = (await import('express')).default;
  const supertest = (await import('supertest')).default;
  const multer = (await import('multer')).default;
  const { default: documentRoutes } = await import('../server/routes/documents.js');
  const { default: filesRoutes } = await import('../server/routes/files.routes.js');
  const { getAuthorizedClassKnowledge, buildClassKnowledgePrompt } = await import('../server/services/classKnowledge.js');
  const { uploadAssignmentAttachment } = await import('../server/controllers/assignments.js');
  const { requireAuth, requireRole } = await import('../server/middleware/auth.js');

  const app = express();
  app.use(express.json());
  app.use('/api/documents', documentRoutes);
  app.use('/api/files', filesRoutes);
  const request = supertest(app);

  // 6a. Unauthenticated request (no token) must be rejected with 401
  const unauthedRes = await request.post('/api/documents/upload').expect(401);
  assert.ok(unauthedRes.body.error, 'Unauthenticated request rejected with 401');

  // 6b. Forged identity header (e.g. unknown x-user-id with no Bearer token) must be rejected
  const forgedRes = await request
    .post('/api/documents/upload')
    .set('x-user-id', 'evil_attacker_identity')
    .field('classId', 'class-owned')
    .attach('file', MINIMAL_PDF, { filename: 'doc.pdf', contentType: 'application/pdf' })
    .expect(401);
  assert.ok(forgedRes.body.error, 'Forged identity header rejected');

  // 6c. Student JWT cannot upload to a class (role-based rejection)
  await request
    .post('/api/documents/upload')
    .set('Authorization', `Bearer ${studentToken}`)
    .field('classId', 'class-owned')
    .attach('file', MINIMAL_PDF, { filename: 'doc.pdf', contentType: 'application/pdf' })
    .expect(403);

  // 6d. Teacher cannot upload to another teacher's class (cross-class rejection)
  await request
    .post('/api/documents/upload')
    .set('Authorization', `Bearer ${otherTeacherToken}`)
    .field('classId', 'class-owned')
    .attach('file', MINIMAL_PDF, { filename: 'doc.pdf', contentType: 'application/pdf' })
    .expect(403);

  // 6e. Authorized teacher JWT upload to owned class succeeds
  const uploadRes = await request
    .post('/api/documents/upload')
    .set('Authorization', `Bearer ${teacherToken}`)
    .field('classId', 'class-owned')
    .attach('file', MINIMAL_PDF, { filename: 'syllabus.pdf', contentType: 'application/pdf' })
    .expect(200);
  assert.equal(uploadRes.body.success, true, 'Authorized teacher upload succeeds');

  // 6f. Invalid file content (broken PDF body) is rejected
  const corruptUploadRes = await request
    .post('/api/documents/upload')
    .set('Authorization', `Bearer ${teacherToken}`)
    .field('classId', 'class-owned')
    .attach('file', Buffer.from('%PDF-not-readable'), { filename: 'broken.pdf', contentType: 'application/pdf' })
    .expect(400);
  assert.equal(corruptUploadRes.body.error, 'INVALID_FILE_CONTENT');

  // 6g. Missing classId is rejected
  await request
    .post('/api/documents/upload')
    .set('Authorization', `Bearer ${teacherToken}`)
    .attach('file', MINIMAL_PDF, { filename: 'syllabus.pdf', contentType: 'application/pdf' })
    .expect(400);

  // 6h. Missing file is rejected
  await request
    .post('/api/documents/upload')
    .set('Authorization', `Bearer ${teacherToken}`)
    .field('classId', 'class-owned')
    .expect(400);

  // 6i. Files endpoint: valid PDF returns type=pdf
  const filePdfRes = await request
    .post('/api/files/upload')
    .set('Authorization', `Bearer ${teacherToken}`)
    .attach('file', MINIMAL_PDF, { filename: 'notes.pdf', contentType: 'application/pdf' })
    .expect(200);
  assert.equal(filePdfRes.body.type, 'pdf', 'Files endpoint returns type=pdf');

  // 6j. Files endpoint: valid WebP returns type=image
  const fileWebpRes = await request
    .post('/api/files/upload')
    .set('Authorization', `Bearer ${teacherToken}`)
    .attach('file', MINIMAL_WEBP, { filename: 'photo.webp', contentType: 'image/webp' })
    .expect(200);
  assert.equal(fileWebpRes.body.type, 'image', 'Files endpoint returns type=image');

  // 6k. Files endpoint: fake DOCX is rejected
  const fakeDocxRes = await request
    .post('/api/files/upload')
    .set('Authorization', `Bearer ${teacherToken}`)
    .attach('file', Buffer.from('PK\x03\x04not-a-docx'), {
      filename: 'fake.docx',
      contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    })
    .expect(400);
  assert.equal(fakeDocxRes.body.error, 'INVALID_FILE_CONTENT');

  console.log('✓ Section 6 passed');

  // ─── Section 7: Class knowledge authorization & LLM context building ────────

  console.log('Section 7: Class knowledge authorization & LLM context building');

  // getAuthorizedClassKnowledge permissions
  const teacherOwnedDocs = await getAuthorizedClassKnowledge('jwt_teacher_1', 'teacher', 'class-owned');
  assert.equal(teacherOwnedDocs.length, 1, 'Teacher sees docs in their own class');

  const teacherOtherDocs = await getAuthorizedClassKnowledge('jwt_teacher_1', 'teacher', 'class-other');
  assert.equal(teacherOtherDocs.length, 0, 'Teacher cannot see docs in another teacher\'s class');

  const studentEnrolledDocs = await getAuthorizedClassKnowledge('jwt_student_1', 'student', 'class-owned');
  assert.equal(studentEnrolledDocs.length, 1, 'Enrolled student sees class docs');

  const studentOtherDocs = await getAuthorizedClassKnowledge('jwt_student_1', 'student', 'class-other');
  assert.equal(studentOtherDocs.length, 0, 'Student not enrolled cannot see docs');

  const parentEnrolledDocs = await getAuthorizedClassKnowledge('jwt_parent_1', 'parent', 'class-owned');
  assert.equal(parentEnrolledDocs.length, 1, 'Parent of enrolled student sees class docs');

  const parentOtherDocs = await getAuthorizedClassKnowledge('jwt_parent_1', 'parent', 'class-other');
  assert.equal(parentOtherDocs.length, 0, 'Parent cannot see docs for class where child is not enrolled');

  const unknownDocs = await getAuthorizedClassKnowledge('random_stranger', 'student', 'class-owned');
  assert.equal(unknownDocs.length, 0, 'Unknown user cannot access class docs');

  // LLM context-building path (buildClassKnowledgePrompt)
  const teacherPrompt = await buildClassKnowledgePrompt('jwt_teacher_1', 'teacher', 'class-owned');
  assert.ok(teacherPrompt.includes('<KNOWLEDGE_BASE>'), 'Teacher prompt includes KNOWLEDGE_BASE tag');
  assert.ok(teacherPrompt.includes('syllabus.pdf'), 'Teacher prompt includes syllabus document');

  const unauthorizedPrompt = await buildClassKnowledgePrompt('jwt_teacher_1', 'teacher', 'class-other');
  assert.equal(unauthorizedPrompt, '', 'Unauthorized teacher class returns empty prompt context');

  const studentPrompt = await buildClassKnowledgePrompt('jwt_student_1', 'student', 'class-owned');
  assert.ok(studentPrompt.includes('Rely strictly on these documents to answer the student'), 'Student prompt has student instructions');

  const unauthorizedStudentPrompt = await buildClassKnowledgePrompt('jwt_student_1', 'student', 'class-other');
  assert.equal(unauthorizedStudentPrompt, '', 'Unauthorized student class returns empty prompt context');

  const unauthorizedParentPrompt = await buildClassKnowledgePrompt('jwt_parent_1', 'parent', 'class-other');
  assert.equal(unauthorizedParentPrompt, '', 'Unauthorized parent class returns empty prompt context');

  // Database failure fails closed
  const brokenDb = new Database(path.join(testRoot, 'elora.db'));
  brokenDb.exec('DROP TABLE class_knowledge');
  brokenDb.close();

  const failClosedDocs = await getAuthorizedClassKnowledge('jwt_teacher_1', 'teacher', 'class-owned');
  assert.deepEqual(failClosedDocs, [], 'Database lookup error fails closed (returns empty array)');

  const failClosedPrompt = await buildClassKnowledgePrompt('jwt_teacher_1', 'teacher', 'class-owned');
  assert.equal(failClosedPrompt, '', 'Database error results in empty prompt string (fails closed)');

  console.log('✓ Section 7 passed');

  // ─── Section 8: Assignment attachment endpoint status & handler tests ────────

  console.log('Section 8: Assignment attachment endpoint status & handler tests');

  // 8a. Confirm production assignments router leaves /:id/attachments UNMOUNTED
  const prodAssignmentsRouter = (await import('../server/routes/assignments.js')).default;
  const prodApp = express();
  prodApp.use('/api/assignments', prodAssignmentsRouter);
  const prodRes = await supertest(prodApp).post('/api/assignments/asg-owned/attachments');
  assert.equal(prodRes.status, 404, 'Assignment attachment endpoint is unmounted in production routes');

  // 8b. Recreate class_knowledge and test attachment handler through isolated test router
  const restoreDb = new Database(path.join(testRoot, 'elora.db'));
  restoreDb.exec(`
    CREATE TABLE IF NOT EXISTS class_knowledge (
      id TEXT PRIMARY KEY,
      class_id TEXT NOT NULL,
      file_name TEXT,
      filename TEXT,
      content TEXT,
      extracted_text TEXT NOT NULL
    );
  `);
  restoreDb.close();

  const isolatedApp = express();
  isolatedApp.use(express.json());
  const isolatedRouter = express.Router();
  const attachmentUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 15 * 1024 * 1024 },
  });
  isolatedRouter.post(
    '/:id/attachments',
    requireAuth,
    requireRole('teacher'),
    attachmentUpload.single('file'),
    uploadAssignmentAttachment
  );
  isolatedApp.use('/api/assignments', isolatedRouter);
  const isolatedRequest = supertest(isolatedApp);

  // Unauthenticated -> 401
  await isolatedRequest.post('/api/assignments/asg-owned/attachments').expect(401);

  // Student -> 403
  await isolatedRequest
    .post('/api/assignments/asg-owned/attachments')
    .set('Authorization', `Bearer ${studentToken}`)
    .attach('file', MINIMAL_PDF, 'worksheet.pdf')
    .expect(403);

  // Non-owner teacher -> 404 (teacher doesn't own assignment asg-other)
  await isolatedRequest
    .post('/api/assignments/asg-other/attachments')
    .set('Authorization', `Bearer ${teacherToken}`)
    .attach('file', MINIMAL_PDF, 'worksheet.pdf')
    .expect(404);

  // Invalid attachment ID -> 400
  await isolatedRequest
    .post('/api/assignments/asg-owned/attachments')
    .set('Authorization', `Bearer ${teacherToken}`)
    .field('attachmentId', '../../escape_id')
    .attach('file', MINIMAL_PDF, 'worksheet.pdf')
    .expect(400);

  // Unsupported file content (corrupt body) -> 400 (confirms isSupportedDocument() check)
  const unsupportedRes = await isolatedRequest
    .post('/api/assignments/asg-owned/attachments')
    .set('Authorization', `Bearer ${teacherToken}`)
    .field('attachmentId', 'att_test_1')
    .attach('file', Buffer.from('corrupt non-doc file'), 'fake.pdf')
    .expect(400);
  assert.equal(unsupportedRes.body.error, 'Unsupported or invalid document content');

  // Valid PDF upload -> 201
  const validAttachmentRes = await isolatedRequest
    .post('/api/assignments/asg-owned/attachments')
    .set('Authorization', `Bearer ${teacherToken}`)
    .field('attachmentId', 'att_test_1')
    .attach('file', MINIMAL_PDF, 'worksheet.pdf')
    .expect(201);
  assert.equal(validAttachmentRes.body.attachmentId, 'att_test_1');
  assert.ok(validAttachmentRes.body.storagePath, 'Returns storage path');
  const storedPath1 = validAttachmentRes.body.storagePath;
  assert.equal(fsSync.existsSync(storedPath1), true, 'Attachment file was written to disk');
  assert.equal(isPathInside(path.resolve(process.cwd(), 'uploads', 'assignment-attachments'), storedPath1), true, 'Path containment verified');

  // Replacement cleanup: uploading a new attachment with the same attachmentId unlinks the old file
  const replaceAttachmentRes = await isolatedRequest
    .post('/api/assignments/asg-owned/attachments')
    .set('Authorization', `Bearer ${teacherToken}`)
    .field('attachmentId', 'att_test_1')
    .attach('file', MINIMAL_PDF, 'worksheet_v2.pdf')
    .expect(201);
  const storedPath2 = replaceAttachmentRes.body.storagePath;
  assert.notEqual(storedPath1, storedPath2, 'New file generated distinct filename');
  assert.equal(fsSync.existsSync(storedPath2), true, 'New replacement file exists on disk');
  assert.equal(fsSync.existsSync(storedPath1), false, 'Previous file was unlinked on replacement');

  // Failed database write: if DB fails, the written file is rolled back / unlinked
  const triggerDb = new Database(path.join(testRoot, 'elora.db'));
  triggerDb.exec(`
    CREATE TRIGGER fail_attachment_insert
    BEFORE INSERT ON assignment_attachments
    BEGIN SELECT RAISE(ABORT, 'forced test DB error'); END;
  `);
  triggerDb.close();

  const failedDbRes = await isolatedRequest
    .post('/api/assignments/asg-owned/attachments')
    .set('Authorization', `Bearer ${teacherToken}`)
    .field('attachmentId', 'att_test_rollback')
    .attach('file', MINIMAL_PDF, 'worksheet_rollback.pdf')
    .expect(500);
  assert.equal(failedDbRes.body.error, 'Failed to upload attachment');

  // Confirm no leftover files from the failed upload
  const uploadsDir = path.resolve(process.cwd(), 'uploads', 'assignment-attachments');
  const existingFiles = fsSync.readdirSync(uploadsDir);
  const rollbackFile = existingFiles.find(f => f.includes('att_test_rollback'));
  assert.equal(rollbackFile, undefined, 'File from failed DB write was cleaned up from disk');

  console.log('✓ Section 8 passed');

} finally {
  const { closeDatabaseForTests } = await import('../server/database.js');
  closeDatabaseForTests();
  process.chdir(previousCwd);
  await fs.rm(testRoot, { recursive: true, force: true });
}

console.log('🎉 All document upload security tests passed successfully!');
