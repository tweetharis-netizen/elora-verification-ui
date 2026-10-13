/**
 * test-document-upload-security.mts
 *
 * Comprehensive regression tests for Phase 2B upload security fixes:
 *   1. Validate actual legacy Word document structure (OLE2 + FIB + 1Table)
 *   2. Strengthen WebP validation (RIFF + WEBP markers, sizes, chunk validation)
 *   3. Make private class authorization database-authoritative (deny in-memory fallbacks for non-demo users)
 *   4. Hermetic test suite (isolated mocked env, unique temp storage root, strict cleanup)
 *   5. Strengthen bounded-decompression test evidence (stream limits, oversized entries, malformed ZIPs)
 */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';
import * as CFB from 'cfb';
import jwt from 'jsonwebtoken';

// ─── Hermetic Environment Isolation ─────────────────────────────────────────

const savedEnv = { ...process.env };
const originalCwd = process.cwd();

const TEST_JWT_SECRET = 'upload-security-test-secret-key-32-chars-long';

// Cleanse environment variables so tests never interact with real services
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = TEST_JWT_SECRET;
process.env.SUPABASE_URL = 'https://mock.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'mock-test-key';
process.env.SUPABASE_KEY = 'mock-test-key';
process.env.SUPABASE_ANON_KEY = 'mock-test-key';
process.env.DATABASE_URL = '';
process.env.SUPABASE_DB_URL = '';
delete process.env.VERCEL;

const testRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'elora-upload-security-'));
const testAttachmentRoot = path.join(testRoot, 'assignment-attachments');
process.env.ASSIGNMENT_ATTACHMENTS_DIR = testAttachmentRoot;

// Import uploadSecurity after environment has been initialized
const {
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
  readEntryBounded,
  safeOriginalFilename,
  DOCX_ENTRY_MAX_BYTES,
  DOCX_VALIDATION_BUDGET_BYTES,
} = await import('../server/services/uploadSecurity.js');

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

/**
 * Builds a valid minimal legacy DOC (Word 97 binary format) in memory.
 * Structure: OLE2 container with WordDocument stream (containing valid FIB:
 * wIdent=0xA5EC, nFib=0x00C1, lid=0x0409, fWhichTblStm=1 -> 1Table) and 1Table stream.
 */
function buildMinimalLegacyDoc(): Buffer {
  const cfb = CFB.utils.cfb_new();
  const wordDoc = Buffer.alloc(256);
  wordDoc.writeUInt16LE(0xA5EC, 0); // wIdent
  wordDoc.writeUInt16LE(0x00C1, 2); // nFib (Word 97)
  wordDoc.writeUInt16LE(0x0409, 6); // lid (en-US)
  wordDoc.writeUInt16LE(0x0200, 10); // flags: bit 9 (fWhichTblStm = 1 -> 1Table)
  wordDoc.writeUInt16LE(0x00C1, 12); // nFibBack
  wordDoc.writeUInt16LE(0x000E, 32); // csw = 14
  wordDoc.writeUInt16LE(0x0016, 62); // cslw = 22
  CFB.utils.cfb_add(cfb, 'WordDocument', wordDoc);
  CFB.utils.cfb_add(cfb, '1Table', Buffer.alloc(64));
  return Buffer.from(CFB.write(cfb, { type: 'buffer' }) as Uint8Array);
}

/**
 * A verified real 1x1 transparent WebP image (42 bytes, VP8 keyframe, RIFF size 34).
 */
const REAL_WEBP = Buffer.from(
  'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA',
  'base64'
);

try {
  // ─── Section 1: Core validation unit tests ────────────────────────────────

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

  // isValidLegacyDoc — actual legacy Word document structure validation
  const MINIMAL_DOC = buildMinimalLegacyDoc();
  assert.equal(isValidLegacyDoc(MINIMAL_DOC), true, 'Genuine minimal legacy DOC passes validation');
  assert.equal(isValidLegacyDoc(Buffer.from('not a doc')), false, 'Garbage buffer is rejected as legacy DOC');
  assert.equal(isValidLegacyDoc(MINIMAL_PDF), false, 'PDF bytes are rejected as legacy DOC');

  // Reject zero-filled WordDocument stream (flawed synthetic fixture)
  const zeroFilledCfb = CFB.utils.cfb_new();
  CFB.utils.cfb_add(zeroFilledCfb, 'WordDocument', Buffer.alloc(32));
  const zeroFilledDoc = Buffer.from(CFB.write(zeroFilledCfb, { type: 'buffer' }) as Uint8Array);
  assert.equal(isValidLegacyDoc(zeroFilledDoc), false, 'Zero-filled WordDocument stream is rejected');

  // Reject non-Word OLE2 container (e.g. Excel Workbook)
  const nonWordCfb = CFB.utils.cfb_new();
  CFB.utils.cfb_add(nonWordCfb, 'Workbook', Buffer.alloc(64));
  const nonWordDoc = Buffer.from(CFB.write(nonWordCfb, { type: 'buffer' }) as Uint8Array);
  assert.equal(isValidLegacyDoc(nonWordDoc), false, 'Non-Word OLE2 container is rejected');

  // Reject WordDocument missing required Table stream
  const missingTableCfb = CFB.utils.cfb_new();
  const wordDocNoTable = Buffer.alloc(256);
  wordDocNoTable.writeUInt16LE(0xA5EC, 0); // wIdent
  wordDocNoTable.writeUInt16LE(0x00C1, 2); // nFib (Word 97)
  wordDocNoTable.writeUInt16LE(0x0200, 10); // requests 1Table
  CFB.utils.cfb_add(missingTableCfb, 'WordDocument', wordDocNoTable);
  const missingTableDoc = Buffer.from(CFB.write(missingTableCfb, { type: 'buffer' }) as Uint8Array);
  assert.equal(isValidLegacyDoc(missingTableDoc), false, 'WordDocument missing 1Table stream is rejected');

  // Reject invalid wIdent magic bytes
  const badIdentCfb = CFB.utils.cfb_new();
  const badIdentDoc = Buffer.alloc(256);
  badIdentDoc.writeUInt16LE(0x1234, 0); // bad wIdent
  badIdentDoc.writeUInt16LE(0x00C1, 2);
  CFB.utils.cfb_add(badIdentCfb, 'WordDocument', badIdentDoc);
  CFB.utils.cfb_add(badIdentCfb, '1Table', Buffer.alloc(64));
  const badIdentFile = Buffer.from(CFB.write(badIdentCfb, { type: 'buffer' }) as Uint8Array);
  assert.equal(isValidLegacyDoc(badIdentFile), false, 'WordDocument with bad wIdent is rejected');

  // isValidWebP — verified real WebP fixture and structural checks
  assert.equal(isValidWebP(REAL_WEBP), true, 'Verified real WebP passes validation');
  assert.equal(isValidWebP(Buffer.from('RIFF____JPEG')), false, 'RIFF with non-WEBP marker rejected');
  assert.equal(isValidWebP(Buffer.from('not webp')), false, 'Non-RIFF buffer rejected as WebP');
  assert.equal(isValidWebP(Buffer.alloc(6)), false, 'Too-short buffer rejected as WebP');

  // Reject bare RIFFxxxxWEBP header (no chunks)
  const bareWebpHeader = Buffer.from('RIFF\x04\x00\x00\x00WEBP');
  assert.equal(isValidWebP(bareWebpHeader), false, 'Bare RIFFxxxxWEBP header rejected');

  // Reject truncated WebP
  assert.equal(isValidWebP(REAL_WEBP.subarray(0, 30)), false, 'Truncated WebP rejected');

  // Reject invalid chunk length (declared payload size > remaining buffer)
  const badChunkWebp = Buffer.from(REAL_WEBP);
  badChunkWebp.writeUInt32LE(9999, 16);
  assert.equal(isValidWebP(badChunkWebp), false, 'Invalid chunk length rejected');

  // Reject declared RIFF size mismatch
  const badRiffSizeWebp = Buffer.from(REAL_WEBP);
  badRiffSizeWebp.writeUInt32LE(100, 4);
  assert.equal(isValidWebP(badRiffSizeWebp), false, 'Mismatched declared RIFF size rejected');

  // ── New A2 checks: VP8X-only and extended WebP ────────────────────────────

  /**
   * Build a VP8X-only extended WebP container (no VP8/VP8L bitstream chunk).
   * This is a structurally valid RIFF/WEBP container but carries no decodable
   * image data. isValidWebP must reject it.
   *
   * Layout:
   *   [0..3]  "RIFF"
   *   [4..7]  riffSize = 20 (WEBP marker 4 + VP8X chunk 8 + VP8X payload 10 = 22, minus 4 WEBP = 18)
   *   [8..11] "WEBP"
   *   [12..15] "VP8X"
   *   [16..19] chunkSize = 10
   *   [20..29] VP8X payload (10 bytes, all zeros)
   * Total: 30 bytes. riffSize = 30 - 8 = 22.
   */
  const vp8xOnlyContainer = Buffer.alloc(30);
  vp8xOnlyContainer.write('RIFF', 0, 'ascii');
  vp8xOnlyContainer.writeUInt32LE(22, 4);   // riffSize = total(30) - 8 = 22
  vp8xOnlyContainer.write('WEBP', 8, 'ascii');
  vp8xOnlyContainer.write('VP8X', 12, 'ascii');
  vp8xOnlyContainer.writeUInt32LE(10, 16);  // VP8X payload is exactly 10 bytes
  // bytes 20-29: VP8X payload (flags + reserved, all zero)
  assert.equal(isValidWebP(vp8xOnlyContainer), false, 'VP8X-only container (no image bitstream) is rejected');

  /**
   * Build an extended WebP container that has VP8X first, then a valid VP8 chunk.
   * This is a legitimate extended WebP file and must be accepted.
   *
   * We derive the VP8 chunk from REAL_WEBP (bytes 12 onward are the VP8 chunk header + payload).
   * REAL_WEBP layout: [0..11]=RIFF header, [12..15]="VP8 ", [16..19]=chunkSize, [20..end]=payload
   */
  const vp8ChunkSize = REAL_WEBP.readUInt32LE(16);
  const vp8Payload = REAL_WEBP.subarray(20, 20 + vp8ChunkSize);
  // Assemble: RIFF header + WEBP marker + VP8X chunk + VP8 chunk
  const vp8xPayloadSize = 10;
  const vp8xChunkTotalSize = 8 + vp8xPayloadSize; // FourCC + chunkSize field + payload
  const vp8ChunkTotalSize = 8 + vp8ChunkSize;
  const extendedWebpBody = vp8xChunkTotalSize + vp8ChunkTotalSize; // bytes after "WEBP"
  const extendedWebp = Buffer.alloc(12 + extendedWebpBody);
  extendedWebp.write('RIFF', 0, 'ascii');
  extendedWebp.writeUInt32LE(4 + extendedWebpBody, 4); // riffSize = "WEBP" (4) + chunks
  extendedWebp.write('WEBP', 8, 'ascii');
  // VP8X chunk
  extendedWebp.write('VP8X', 12, 'ascii');
  extendedWebp.writeUInt32LE(vp8xPayloadSize, 16);
  // VP8X payload: flags byte at offset 0, reserved bytes at 1..3, canvas_width-1 at 4..6, canvas_height-1 at 7..9
  // (all zeros is fine for minimal testing)
  let pos = 20 + vp8xPayloadSize;
  // VP8 chunk
  extendedWebp.write('VP8 ', pos, 'ascii'); pos += 4;
  extendedWebp.writeUInt32LE(vp8ChunkSize, pos); pos += 4;
  vp8Payload.copy(extendedWebp, pos);
  assert.equal(isValidWebP(extendedWebp), true, 'Extended WebP (VP8X + VP8 bitstream) is accepted');

  // Confirm real WebP still passes (regression)
  assert.equal(isValidWebP(REAL_WEBP), true, 'Real WebP still passes after VP8X-only check');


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
  assert.equal(await isSupportedDocument(Buffer.from('%PDF-broken-body')), false, 'PDF sig + unreadable body is rejected');

  console.log('✓ Section 2 passed');

  // ─── Section 3: isSupportedCopilotFile — doc branch ─────────────────────────

  console.log('Section 3: isSupportedCopilotFile doc branch');

  assert.equal(await isSupportedCopilotFile(MINIMAL_DOCX, 'doc'), true, 'Real DOCX passes doc validation');
  assert.equal(await isSupportedCopilotFile(MINIMAL_DOC, 'doc'), true, 'Real legacy DOC passes doc validation');
  assert.equal(await isSupportedCopilotFile(zeroFilledDoc, 'doc'), false, 'Zero-filled legacy DOC fails doc validation');
  assert.equal(await isSupportedCopilotFile(Buffer.from('PK\x03\x04not-a-real-zip'), 'doc'), false, 'Fake ZIP fails doc validation');
  assert.equal(await isSupportedCopilotFile(MINIMAL_PDF, 'pdf'), true, 'Real PDF passes pdf validation');
  assert.equal(await isSupportedCopilotFile(Buffer.from('not a pdf'), 'pdf'), false, 'Garbage fails pdf validation');
  assert.equal(await isSupportedCopilotFile(Buffer.from('plain text'), 'text'), true, 'Plain text passes text validation');
  assert.equal(await isSupportedCopilotFile(Buffer.from([0, 1, 2]), 'text'), false, 'Binary data fails text validation');

  // WebP as image type
  assert.equal(await isSupportedCopilotFile(REAL_WEBP, 'image'), true, 'Valid WebP passes image validation');
  assert.equal(await isSupportedCopilotFile(bareWebpHeader, 'image'), false, 'Bare WebP header fails image validation');
  assert.equal(await isSupportedCopilotFile(Buffer.from('RIFF____JPEG'), 'image'), false, 'Non-WEBP RIFF fails image validation');

  // PNG as image type
  const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
  assert.equal(await isSupportedCopilotFile(PNG_HEADER, 'image'), true, 'PNG header passes image validation');

  console.log('✓ Section 3 passed');

  // ─── Section 4: MIME/extension conflict tests ────────────────────────────────

  console.log('Section 4: MIME and extension conflict tests');

  assert.equal(
    await isSupportedCopilotFile(MINIMAL_PDF, 'text', 'document.txt', 'text/plain'),
    false,
    'Valid PDF bytes sent as text/plain must be rejected by text validator'
  );

  assert.equal(
    await isSupportedCopilotFile(MINIMAL_PDF, 'pdf', 'document.pdf', 'application/pdf'),
    true,
    'Valid PDF with correct MIME/extension passes'
  );

  assert.equal(
    await isSupportedCopilotFile(MINIMAL_DOCX, 'pdf', 'fake.pdf', 'application/pdf'),
    false,
    'DOCX bytes labeled as PDF must be rejected'
  );

  assert.equal(
    await isSupportedCopilotFile(MINIMAL_PDF, 'doc', 'fake.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
    false,
    'PDF bytes labeled as DOCX must be rejected'
  );

  console.log('✓ Section 4 passed');

  // ─── Section 5: DOCX bounded decompression tests ────────────────────────────

  console.log('Section 5: DOCX bounded decompression (zip bomb defense)');

  // 5a. Direct evidence that readEntryBounded terminates consumption at bound
  const chunkSize = 64 * 1024;
  let emittedChunks = 0;
  const mockExpandedStream = new Readable({
    read() {
      emittedChunks++;
      // Continuously produce 64 KB chunks until destroyed
      this.push(Buffer.alloc(chunkSize, 0x41));
    },
  });

  const testBudget = { value: DOCX_VALIDATION_BUDGET_BYTES };
  const boundedResult = await readEntryBounded(mockExpandedStream, DOCX_ENTRY_MAX_BYTES, testBudget);

  assert.equal(boundedResult.limitExceeded, true, 'readEntryBounded flags limit exceeded');
  assert.equal(
    boundedResult.data.length,
    DOCX_ENTRY_MAX_BYTES,
    'readEntryBounded bounds buffered content to exactly DOCX_ENTRY_MAX_BYTES'
  );
  assert.equal(mockExpandedStream.destroyed, true, 'Stream is destroyed as soon as limit is reached');
  assert.ok(
    emittedChunks <= (DOCX_ENTRY_MAX_BYTES / chunkSize) + 2,
    `Stream stops consuming without draining infinite data (emitted ${emittedChunks} chunks)`
  );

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

  // 5b. Oversized decompressed content (10 MB expanded text) rejected quickly
  const largeExpandedSize = 10 * 1024 * 1024;
  const oversizedDocx = await buildOversizedDocxEntry(largeExpandedSize);
  const t0 = Date.now();
  const oversizedResult = await isValidDocx(oversizedDocx);
  const elapsed = Date.now() - t0;
  assert.equal(oversizedResult, false, 'DOCX with 10MB expanded content must be rejected');
  assert.ok(elapsed < 5000, `Validation of oversized entry must stop quickly (took ${elapsed}ms)`);

  // 5c. Malformed ZIP archives rejected gracefully
  assert.equal(await isValidDocx(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00])), false, 'Truncated ZIP rejected');
  assert.equal(await isValidDocx(Buffer.alloc(256, 0xff)), false, 'Garbage bytes rejected as DOCX');

  // ZIP with valid outer structure but missing required word/document.xml
  const missingDocxEntries: { name: string; content: Buffer }[] = [
    {
      name: '[Content_Types].xml',
      content: Buffer.from('<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'),
    },
    {
      name: '_rels/.rels',
      content: Buffer.from('<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>'),
    },
  ];
  const missingParts: Buffer[] = [];
  const missingCd: Buffer[] = [];
  let mOffset = 0;
  for (const { name, content } of missingDocxEntries) {
    const nameBytes = Buffer.from(name, 'utf8');
    const compressed = await deflate(content);
    const crc = crc32(content);
    const lh = Buffer.allocUnsafe(30 + nameBytes.length);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(0, 6);
    lh.writeUInt16LE(8, 8);
    lh.writeUInt16LE(0, 10);
    lh.writeUInt16LE(0, 12);
    lh.writeUInt32LE(crc >>> 0, 14);
    lh.writeUInt32LE(compressed.length, 18);
    lh.writeUInt32LE(content.length, 22);
    lh.writeUInt16LE(nameBytes.length, 26);
    lh.writeUInt16LE(0, 28);
    nameBytes.copy(lh, 30);
    missingParts.push(lh, compressed);

    const cd = Buffer.allocUnsafe(46 + nameBytes.length);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0, 8);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt16LE(0, 12);
    cd.writeUInt16LE(0, 14);
    cd.writeUInt32LE(crc >>> 0, 16);
    cd.writeUInt32LE(compressed.length, 20);
    cd.writeUInt32LE(content.length, 24);
    cd.writeUInt16LE(nameBytes.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(mOffset, 42);
    nameBytes.copy(cd, 46);
    missingCd.push(cd);
    mOffset += lh.length + compressed.length;
  }
  const mCdBuf = Buffer.concat(missingCd);
  const mEocd = Buffer.allocUnsafe(22);
  mEocd.writeUInt32LE(0x06054b50, 0);
  mEocd.writeUInt16LE(0, 4);
  mEocd.writeUInt16LE(0, 6);
  mEocd.writeUInt16LE(missingDocxEntries.length, 8);
  mEocd.writeUInt16LE(missingDocxEntries.length, 10);
  mEocd.writeUInt32LE(mCdBuf.length, 12);
  mEocd.writeUInt32LE(mOffset, 16);
  mEocd.writeUInt16LE(0, 20);
  const zipMissingDocXml = Buffer.concat([...missingParts, mCdBuf, mEocd]);
  assert.equal(await isValidDocx(zipMissingDocXml), false, 'ZIP missing word/document.xml is rejected');

  console.log(`✓ Section 5 passed (oversized entry validation took ${elapsed}ms)`);

  // ─── Section 6: Route-level authentication & authorization with signed JWT ───

  console.log('Section 6: Route authentication with signed backend JWT');

  process.chdir(testRoot);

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

  // Hermetic stub: explicitly stub Supabase client before importing routes
  const supabaseModule = await import('../server/supabase.js');
  supabaseModule.supabase.auth.getUser = async () => ({
    data: { user: null },
    error: new Error('Hermetic test stub: remote Supabase calls disabled') as any,
  });

  const express = (await import('express')).default;
  const supertest = (await import('supertest')).default;
  const multer = (await import('multer')).default;
  const { default: documentRoutes } = await import('../server/routes/documents.js');
  const { default: filesRoutes } = await import('../server/routes/files.routes.js');
  const { getAuthorizedClassKnowledge, buildClassKnowledgePrompt } = await import('../server/services/classKnowledge.js');
  const { isTeacherInClass, canUserAccessClass } = await import('../server/services/classroomAuth.js');
  const { db: memoryDb } = await import('../server/db.js');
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

  // 6j. Files endpoint: verified real WebP returns type=image
  const fileWebpRes = await request
    .post('/api/files/upload')
    .set('Authorization', `Bearer ${teacherToken}`)
    .attach('file', REAL_WEBP, { filename: 'photo.webp', contentType: 'image/webp' })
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

  // 6l. Database-authoritative regression test: in-memory class without DB ownership is DENIED
  (memoryDb as any).classes = (memoryDb as any).classes || [];
  (memoryDb as any).classes.push({
    id: 'unpersisted-memory-class',
    name: 'Unpersisted Class',
    teacherId: 'jwt_teacher_2',
    teacherIds: ['jwt_teacher_2'],
  });

  // Database has no row for 'unpersisted-memory-class'.
  // Non-demo teacher must be denied access despite in-memory match:
  assert.equal(
    await isTeacherInClass('jwt_teacher_2', 'unpersisted-memory-class'),
    false,
    'Ordinary teacher must be denied access to unpersisted in-memory class'
  );
  assert.equal(
    await canUserAccessClass('jwt_teacher_2', 'teacher', 'unpersisted-memory-class'),
    false,
    'canUserAccessClass denies teacher access when class is not persisted in DB'
  );

  // Private document upload to unpersisted class must be rejected with 403
  await request
    .post('/api/documents/upload')
    .set('Authorization', `Bearer ${otherTeacherToken}`)
    .field('classId', 'unpersisted-memory-class')
    .attach('file', MINIMAL_PDF, { filename: 'test.pdf', contentType: 'application/pdf' })
    .expect(403);

  // Private class knowledge reads for unpersisted class must return empty
  const unpersistedDocs = await getAuthorizedClassKnowledge('jwt_teacher_2', 'teacher', 'unpersisted-memory-class');
  assert.equal(unpersistedDocs.length, 0, 'Class knowledge reads denied for unpersisted in-memory class');

  // Student in-memory enrollment without DB record must be denied for non-demo users
  (memoryDb as any).enrollments = (memoryDb as any).enrollments || [];
  (memoryDb as any).enrollments.push({
    classId: 'unpersisted-memory-class',
    studentId: 'jwt_student_1',
    status: 'active',
  });
  assert.equal(
    await canUserAccessClass('jwt_student_1', 'student', 'unpersisted-memory-class'),
    false,
    'Ordinary student must be denied access when enrollment is only in memory'
  );

  // Seed the demo class into the in-memory DB so the demo fallback can find it.
  // (server/db.ts initialises `classes` as an empty array; demo teacher ownership
  // is declared here explicitly to keep the test self-contained.)
  (memoryDb as any).classes = (memoryDb as any).classes || [];
  if (!(memoryDb as any).classes.find((c: any) => c.id === '1')) {
    (memoryDb as any).classes.push({
      id: '1',
      name: 'Demo Sec 3 Mathematics',
      teacherId: 'teacher_1',
      teacherIds: ['teacher_1'],
    });
  }

  // Preserved legitimate demo teacher access
  assert.equal(
    await isTeacherInClass('teacher_1', '1'),
    true,
    'Preserved demo teacher can access demo class'
  );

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
  assert.equal(isPathInside(testAttachmentRoot, storedPath1), true, 'Path containment verified within test attachment root');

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
  const existingFiles = fsSync.readdirSync(testAttachmentRoot);
  const rollbackFile = existingFiles.find(f => f.includes('att_test_rollback'));
  assert.equal(rollbackFile, undefined, 'File from failed DB write was cleaned up from disk');

  console.log('✓ Section 8 passed');

  // ─── Section 9: Document ID response consistency ─────────────────────────
  //
  // A1 requirement: the document upload endpoint must:
  //   1. Generate the document ID exactly once.
  //   2. Store that exact ID in class_knowledge.
  //   3. Return it as `documentId` in the HTTP response.
  //   4. Never return `undefined` for a successful upload.

  console.log('Section 9: Document ID response consistency');

  // Recreate class_knowledge table (was dropped in section 7 for fail-closed test)
  const idTestDb = new Database(path.join(testRoot, 'elora.db'));
  idTestDb.exec(`
    CREATE TABLE IF NOT EXISTS class_knowledge (
      id TEXT PRIMARY KEY,
      class_id TEXT NOT NULL,
      file_name TEXT,
      filename TEXT,
      content TEXT,
      extracted_text TEXT NOT NULL
    );
    DROP TRIGGER IF EXISTS fail_attachment_insert;
  `);
  idTestDb.close();

  // Upload a valid PDF and capture the response documentId
  const docIdUploadRes = await request
    .post('/api/documents/upload')
    .set('Authorization', `Bearer ${teacherToken}`)
    .field('classId', 'class-owned')
    .attach('file', MINIMAL_PDF, { filename: 'id-test.pdf', contentType: 'application/pdf' })
    .expect(200);

  assert.equal(docIdUploadRes.body.success, true, 'Document upload response has success=true');
  assert.ok(
    typeof docIdUploadRes.body.documentId === 'string' && docIdUploadRes.body.documentId.length > 0,
    `Response includes a non-empty documentId string (got: ${JSON.stringify(docIdUploadRes.body.documentId)})`
  );
  assert.notEqual(
    docIdUploadRes.body.documentId,
    undefined,
    'documentId must not be undefined in a successful upload response'
  );

  // Verify the returned documentId matches what was actually persisted in the database
  const returnedId = docIdUploadRes.body.documentId;
  const verifyDb = new Database(path.join(testRoot, 'elora.db'));
  const persistedRow = verifyDb.prepare('SELECT id FROM class_knowledge WHERE id = ?').get(returnedId) as { id: string } | undefined;
  verifyDb.close();

  assert.ok(persistedRow, `DB record exists for documentId=${returnedId}`);
  assert.equal(
    persistedRow!.id,
    returnedId,
    'Persisted database ID matches the documentId returned in the HTTP response'
  );

  // Two uploads must produce two distinct documentIds (not the same UUID each time)
  const docIdUploadRes2 = await request
    .post('/api/documents/upload')
    .set('Authorization', `Bearer ${teacherToken}`)
    .field('classId', 'class-owned')
    .attach('file', MINIMAL_PDF, { filename: 'id-test-2.pdf', contentType: 'application/pdf' })
    .expect(200);

  assert.notEqual(
    docIdUploadRes2.body.documentId,
    returnedId,
    'Each upload returns a distinct documentId'
  );

  console.log('✓ Section 9 passed');

} finally {

  try {
    const { closeDatabaseForTests } = await import('../server/database.js');
    closeDatabaseForTests();
  } catch {}

  process.chdir(originalCwd);

  // Restore modified environment variables
  for (const key of Object.keys(process.env)) {
    if (!(key in savedEnv)) {
      delete process.env[key];
    }
  }
  for (const [key, val] of Object.entries(savedEnv)) {
    if (val !== undefined) {
      process.env[key] = val;
    }
  }

  // Remove temporary directory and all test-created files
  await fs.rm(testRoot, { recursive: true, force: true });
}

console.log('🎉 All document upload security tests passed successfully!');
