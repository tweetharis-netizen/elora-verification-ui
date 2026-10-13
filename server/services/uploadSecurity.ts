import path from 'node:path';
import { TextDecoder } from 'node:util';
import * as CFB from 'cfb';
import unzipper from 'unzipper';

const DEFAULT_DOCUMENT_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
const DEFAULT_ASSIGNMENT_ATTACHMENT_MAX_BYTES = 15 * 1024 * 1024;

export function parseUploadLimit(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && Number.isInteger(value) && value > 0 ? value : fallback;
}

export const DOCUMENT_UPLOAD_MAX_BYTES = parseUploadLimit(
  process.env.DOCUMENT_UPLOAD_MAX_BYTES,
  DEFAULT_DOCUMENT_UPLOAD_MAX_BYTES
);
export const ASSIGNMENT_ATTACHMENT_MAX_BYTES = parseUploadLimit(
  process.env.ASSIGNMENT_ATTACHMENT_MAX_BYTES,
  DEFAULT_ASSIGNMENT_ATTACHMENT_MAX_BYTES
);

const PDF_SIGNATURE = Buffer.from('%PDF-');
const ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const DOC_SIGNATURE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

export function hasPdfSignature(buffer: Buffer): boolean {
  return buffer.length >= PDF_SIGNATURE.length && buffer.subarray(0, PDF_SIGNATURE.length).equals(PDF_SIGNATURE);
}

export async function isValidPdf(buffer: Buffer): Promise<boolean> {
  if (!hasPdfSignature(buffer)) return false;
  try {
    const { getDocumentProxy } = await import('unpdf');
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    return Number(pdf.numPages) > 0;
  } catch {
    return false;
  }
}

export async function isValidDocx(buffer: Buffer): Promise<boolean> {
  if (!buffer.subarray(0, ZIP_SIGNATURE.length).equals(ZIP_SIGNATURE)) return false;
  try {
    const directory = await unzipper.Open.buffer(buffer);
    const entries = new Map(directory.files.map((entry) => [entry.path, entry]));
    const required = ['[Content_Types].xml', '_rels/.rels', 'word/document.xml'];
    if (!required.every((name) => entries.get(name)?.type === 'File')) return false;
    const contentTypes = await entries.get('[Content_Types].xml')!.buffer();
    const documentXml = await entries.get('word/document.xml')!.buffer();
    return (
      contentTypes.includes(Buffer.from('<Types')) &&
      contentTypes.includes(Buffer.from('wordprocessingml.document.main+xml')) &&
      documentXml.includes(Buffer.from('<w:document'))
    );
  } catch {
    return false;
  }
}

export async function isSupportedDocument(buffer: Buffer): Promise<boolean> {
  return isValidPdf(buffer) || isValidDocx(buffer) || isValidLegacyDoc(buffer);
}

export function isValidLegacyDoc(buffer: Buffer): boolean {
  if (!buffer.subarray(0, DOC_SIGNATURE.length).equals(DOC_SIGNATURE)) return false;
  try {
    const container = CFB.parse(buffer, { type: 'buffer' });
    return Boolean(CFB.find(container, 'WordDocument'));
  } catch {
    return false;
  }
}

function isValidUtf8Text(buffer: Buffer): boolean {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    return !/[^\x09\x0a\x0d\x20-\x7e\u00a0-\uffff]/u.test(text);
  } catch {
    return false;
  }
}

function isValidTextFormat(buffer: Buffer, fileName: string, mimeType: string): boolean {
  if (!isValidUtf8Text(buffer)) return false;
  const text = buffer.toString('utf8').trim();
  if (mimeType === 'application/json' || fileName.toLowerCase().endsWith('.json')) {
    try {
      JSON.parse(text);
      return true;
    } catch {
      return false;
    }
  }
  if (mimeType.includes('csv') || /\.(csv|tsv)$/i.test(fileName)) {
    return text.length > 0 && text.split(/\r?\n/u).every((line) => line.length === 0 || /[,;\t]/u.test(line));
  }
  return true;
}

export async function isSupportedCopilotFile(
  buffer: Buffer,
  fileType: 'pdf' | 'image' | 'doc' | 'text',
  fileName = '',
  mimeType = ''
): Promise<boolean> {
  if (fileType === 'pdf') return isValidPdf(buffer);
  if (fileType === 'doc') return isValidDocx(buffer) || isValidLegacyDoc(buffer);
  if (fileType === 'text') return isValidTextFormat(buffer, fileName, mimeType);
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
