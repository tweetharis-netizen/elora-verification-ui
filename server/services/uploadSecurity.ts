import path from 'node:path';

export const DOCUMENT_UPLOAD_MAX_BYTES = Number(process.env.DOCUMENT_UPLOAD_MAX_BYTES || 10 * 1024 * 1024);
export const ASSIGNMENT_ATTACHMENT_MAX_BYTES = Number(
  process.env.ASSIGNMENT_ATTACHMENT_MAX_BYTES || 15 * 1024 * 1024
);

const PDF_SIGNATURE = Buffer.from('%PDF-');
const ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const DOC_SIGNATURE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

export function hasPdfSignature(buffer: Buffer): boolean {
  return buffer.length >= PDF_SIGNATURE.length && buffer.subarray(0, PDF_SIGNATURE.length).equals(PDF_SIGNATURE);
}

export function isSupportedDocument(buffer: Buffer): boolean {
  if (hasPdfSignature(buffer) || (buffer.length >= DOC_SIGNATURE.length && buffer.subarray(0, DOC_SIGNATURE.length).equals(DOC_SIGNATURE))) {
    return true;
  }

  if (buffer.length < ZIP_SIGNATURE.length || !buffer.subarray(0, ZIP_SIGNATURE.length).equals(ZIP_SIGNATURE)) {
    return false;
  }

  return buffer.includes(Buffer.from('[Content_Types].xml'));
}

export function isSupportedCopilotFile(
  buffer: Buffer,
  fileType: 'pdf' | 'image' | 'doc' | 'text'
): boolean {
  if (fileType === 'pdf' || fileType === 'doc') {
    return isSupportedDocument(buffer);
  }
  if (fileType === 'text') {
    return !buffer.includes(0);
  }
  return (
    (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) ||
    (buffer.length >= 3 && buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) ||
    (buffer.length >= 6 && (buffer.subarray(0, 6).equals(Buffer.from('GIF87a')) || buffer.subarray(0, 6).equals(Buffer.from('GIF89a')))) ||
    (buffer.length >= 2 && buffer.subarray(0, 2).equals(Buffer.from('BM')))
  );
}

export function safeOriginalFilename(filename: string): string {
  const basename = path.basename(filename || 'upload');
  const cleaned = basename.replace(/[^\w.\- ]/g, '_').replace(/\s+/g, ' ').trim();
  return cleaned || 'upload';
}

export function isSafeAttachmentId(value: string): boolean {
  return /^[A-Za-z0-9_-]{1,128}$/.test(value);
}

export function isPathInside(root: string, target: string): boolean {
  const resolvedRoot = path.resolve(root);
  const resolvedTarget = path.resolve(target);
  return resolvedTarget === resolvedRoot || resolvedTarget.startsWith(`${resolvedRoot}${path.sep}`);
}
