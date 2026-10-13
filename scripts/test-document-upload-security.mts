import assert from 'node:assert/strict';
import {
  hasPdfSignature,
  isPathInside,
  isSafeAttachmentId,
  isSupportedCopilotFile,
  isSupportedDocument,
  safeOriginalFilename,
} from '../server/services/uploadSecurity.js';

const pdf = Buffer.from('%PDF-1.7\n');
const docx = Buffer.concat([
  Buffer.from([0x50, 0x4b, 0x03, 0x04]),
  Buffer.from('[Content_Types].xml'),
]);

assert.equal(hasPdfSignature(pdf), true);
assert.equal(hasPdfSignature(Buffer.from('not a pdf')), false);
assert.equal(isSupportedDocument(pdf), true);
assert.equal(isSupportedDocument(docx), true);
assert.equal(isSupportedDocument(Buffer.from('PK\x03\x04not-a-docx')), false);
assert.equal(isSupportedCopilotFile(Buffer.from('not a pdf'), 'pdf'), false);
assert.equal(isSupportedCopilotFile(Buffer.from('plain text'), 'text'), true);
assert.equal(isSupportedCopilotFile(Buffer.from([0, 1, 2]), 'text'), false);
assert.equal(isSafeAttachmentId('attachment_01'), true);
assert.equal(isSafeAttachmentId('../escape'), false);
assert.equal(isPathInside('uploads/attachments', 'uploads/attachments/file.pdf'), true);
assert.equal(isPathInside('uploads/attachments', 'uploads/attachments/../secret'), false);
assert.equal(safeOriginalFilename('../../private.pdf'), 'private.pdf');

console.log('document upload security regression tests passed');
