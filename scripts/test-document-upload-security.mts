import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import {
  hasPdfSignature,
  isPathInside,
  parseUploadLimit,
  isSafeAttachmentId,
  isSupportedCopilotFile,
  isSupportedDocument,
  safeOriginalFilename,
} from '../server/services/uploadSecurity.js';

const pdf = Buffer.from(`%PDF-1.4
1 0 obj
<< /Type /Catalog /Pages 2 0 R >>
endobj
2 0 obj
<< /Type /Pages /Kids [3 0 R] /Count 1 >>
endobj
3 0 obj
<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources <<>> >>
endobj
4 0 obj
<< /Length 0 >>
stream
endstream
endobj
trailer
<< /Root 1 0 R >>
%%EOF`);
const docx = Buffer.concat([
  Buffer.from([0x50, 0x4b, 0x03, 0x04]),
  Buffer.from('[Content_Types].xml'),
]);

assert.equal(hasPdfSignature(pdf), true);
assert.equal(hasPdfSignature(Buffer.from('not a pdf')), false);
assert.equal(await isSupportedDocument(pdf), true);
assert.equal(await isSupportedDocument(Buffer.from('PK\x03\x04not-a-docx')), false);
assert.equal(await isSupportedDocument(docx), false);
assert.equal(await isSupportedCopilotFile(Buffer.from('not a pdf'), 'pdf'), false);
assert.equal(await isSupportedCopilotFile(Buffer.from('plain text'), 'text'), true);
assert.equal(await isSupportedCopilotFile(Buffer.from([0, 1, 2]), 'text'), false);
assert.equal(isSafeAttachmentId('attachment_01'), true);
assert.equal(isSafeAttachmentId('../escape'), false);
assert.equal(isPathInside('uploads/attachments', 'uploads/attachments/file.pdf'), true);
assert.equal(isPathInside('uploads/attachments', 'uploads/attachments/../secret'), false);
assert.equal(safeOriginalFilename('../../private.pdf'), 'private.pdf');
assert.equal(parseUploadLimit(undefined, 100), 100);
assert.equal(parseUploadLimit('250', 100), 250);
assert.equal(parseUploadLimit('1.5', 100), 100);
assert.equal(parseUploadLimit('0', 100), 100);
assert.equal(parseUploadLimit('-1', 100), 100);
assert.equal(parseUploadLimit('not-a-number', 100), 100);
assert.equal(parseUploadLimit('Infinity', 100), 100);
assert.equal(parseUploadLimit('NaN', 100), 100);

console.log('document upload security regression tests passed');

const testRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'elora-upload-security-'));
const previousCwd = process.cwd();
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
process.env.SUPABASE_DB_URL = '';
process.chdir(testRoot);

try {
  const testDb = new Database(path.join(testRoot, 'elora.db'));
  testDb.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY, role TEXT NOT NULL);
    CREATE TABLE classes (id TEXT PRIMARY KEY, teacher_id TEXT NOT NULL);
    CREATE TABLE enrollments (class_id TEXT NOT NULL, student_id TEXT NOT NULL, status TEXT NOT NULL);
    CREATE TABLE parent_children (parent_id TEXT NOT NULL, child_id TEXT NOT NULL);
    CREATE TABLE class_knowledge (
      id TEXT PRIMARY KEY,
      class_id TEXT NOT NULL,
      file_name TEXT,
      filename TEXT,
      content TEXT,
      extracted_text TEXT NOT NULL
    );
    INSERT INTO users VALUES
      ('teacher_1', 'teacher'),
      ('teacher_2', 'teacher'),
      ('student_1', 'student'),
      ('parent_1', 'parent');
    INSERT INTO classes VALUES ('class-owned', 'teacher_1'), ('class-other', 'teacher_2');
    INSERT INTO enrollments VALUES ('class-owned', 'student_1', 'active');
    INSERT INTO parent_children VALUES ('parent_1', 'student_1');
  `);
  testDb.close();

  const express = (await import('express')).default;
  const supertest = (await import('supertest')).default;
  const { default: documentRoutes } = await import('../server/routes/documents.js');
  const { default: filesRoutes } = await import('../server/routes/files.routes.js');
  const { getAuthorizedClassKnowledge } = await import('../server/services/classKnowledge.js');
  const app = express();
  app.use('/api/documents', documentRoutes);
  app.use('/api/files', filesRoutes);
  const request = supertest(app);

  const validUpload = () => request
    .post('/api/documents/upload')
    .set('x-user-id', 'teacher_1')
    .field('classId', 'class-owned')
    .attach('file', pdf, { filename: 'syllabus.pdf', contentType: 'application/pdf' });

  assert.equal((await request.post('/api/documents/upload').expect(401)).body.error.includes('Authentication'), true);
  assert.equal((await request.post('/api/documents/upload').set('x-user-id', 'student_1').field('classId', 'class-owned').attach('file', pdf, 'syllabus.pdf').expect(403)).status, 403);
  assert.equal((await request.post('/api/documents/upload').set('x-user-id', 'teacher_1').field('classId', 'class-other').attach('file', pdf, 'syllabus.pdf').expect(403)).status, 403);
  assert.equal((await validUpload().expect(200)).body.success, true);
  assert.equal((await getAuthorizedClassKnowledge('teacher_1', 'teacher', 'class-owned')).length, 1);
  assert.equal((await getAuthorizedClassKnowledge('teacher_1', 'teacher', 'class-other')).length, 0);
  assert.equal((await getAuthorizedClassKnowledge('student_1', 'student', 'class-owned')).length, 1);
  assert.equal((await getAuthorizedClassKnowledge('parent_1', 'parent', 'class-owned')).length, 1);
  assert.equal((await getAuthorizedClassKnowledge('student_1', 'student', 'class-other')).length, 0);
  assert.equal((await request.post('/api/files/upload').set('x-user-id', 'teacher_1').attach('file', pdf, { filename: 'notes.pdf', contentType: 'application/pdf' }).expect(200)).body.type, 'pdf');
  assert.equal((await request.post('/api/documents/upload').set('x-user-id', 'teacher_1').field('classId', 'class-owned').attach('file', Buffer.from('PK\x03\x04not-a-docx'), { filename: 'fake.pdf', contentType: 'application/pdf' }).expect(400)).body.error, 'INVALID_FILE_TYPE');
  assert.equal((await request.post('/api/files/upload').set('x-user-id', 'teacher_1').attach('file', Buffer.from('PK\x03\x04not-a-docx'), { filename: 'fake.docx', contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }).expect(400)).body.error, 'INVALID_FILE_CONTENT');
  assert.equal((await request.post('/api/files/upload').set('x-user-id', 'teacher_1').attach('file', Buffer.alloc(500 * 1024 + 1), { filename: 'large.txt', contentType: 'text/plain' }).expect(413)).body.error, 'FILE_TOO_LARGE');
  assert.equal((await request.post('/api/documents/upload').set('x-user-id', 'teacher_1').field('classId', 'class-owned').attach('file', Buffer.from('%PDF-not-readable'), { filename: 'broken.pdf', contentType: 'application/pdf' }).expect(400)).body.error, 'INVALID_FILE_CONTENT');
  assert.equal((await request.post('/api/documents/upload').set('x-user-id', 'teacher_1').field('classId', 'class-owned').attach('file', Buffer.alloc(10 * 1024 * 1024 + 1), { filename: 'large.pdf', contentType: 'application/pdf' }).expect(413)).body.error, 'FILE_TOO_LARGE');
  assert.equal((await request.post('/api/documents/upload').set('x-user-id', 'teacher_1').field('classId', 'class-owned').expect(400)).body.error, 'Missing file');

  const failureDb = new Database(path.join(testRoot, 'elora.db'));
  failureDb.exec(`CREATE TRIGGER fail_class_knowledge_insert
    BEFORE INSERT ON class_knowledge
    BEGIN SELECT RAISE(ABORT, 'forced test failure'); END;`);
  failureDb.close();
  assert.equal((await validUpload().expect(500)).body.error, 'Failed to process document');

  const brokenDb = new Database(path.join(testRoot, 'elora.db'));
  brokenDb.exec('DROP TABLE class_knowledge');
  brokenDb.close();
  assert.deepEqual(await getAuthorizedClassKnowledge('teacher_1', 'teacher', 'class-owned'), []);
} finally {
  const { closeDatabaseForTests } = await import('../server/database.js');
  closeDatabaseForTests();
  process.chdir(previousCwd);
  await fs.rm(testRoot, { recursive: true, force: true });
}

console.log('document upload route security tests passed');
