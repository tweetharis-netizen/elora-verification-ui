import path from 'node:path';
import { TextDecoder } from 'node:util';
import * as CFB from 'cfb';
import unzipper from 'unzipper';

const DEFAULT_DOCUMENT_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
const DEFAULT_ASSIGNMENT_ATTACHMENT_MAX_BYTES = 15 * 1024 * 1024;

/**
 * DOCX decompression safety limits.
 *
 * Each required XML entry is capped at DOCX_ENTRY_MAX_BYTES to prevent zip-bomb
 * amplification. The total decompressed bytes consumed across all required entries
 * during validation is capped at DOCX_VALIDATION_BUDGET_BYTES.
 *
 * These limits are deliberately independent of the upload size limit: a 10 MB
 * compressed file could expand to many times that size. We stop reading from the
 * stream as soon as the per-entry or total budget is exceeded, so we never buffer
 * the fully expanded content.
 *
 * Both limits are well above any plausible document header/manifest size
 * (typical [Content_Types].xml < 4 KB; word/document.xml < 1 MB for large docs).
 */
export const DOCX_ENTRY_MAX_BYTES = 2 * 1024 * 1024; // 2 MB per required entry
export const DOCX_VALIDATION_BUDGET_BYTES = 4 * 1024 * 1024; // 4 MB total across all entries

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

// WebP: RIFF....WEBP (bytes 0-3 = "RIFF", bytes 8-11 = "WEBP")
const RIFF_SIGNATURE = Buffer.from('RIFF');
const WEBP_MARKER = Buffer.from('WEBP');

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

/**
 * Reads at most `limit` bytes from an unzipper Entry stream.
 * Returns the bytes read and whether the limit was exceeded.
 */
export async function readEntryBounded(
  entryStream: any,
  limit: number,
  remainingBudget: { value: number }
): Promise<{ data: Buffer; limitExceeded: boolean }> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalRead = 0;
    let limitExceeded = false;

    entryStream.on('data', (chunk: Buffer) => {
      if (limitExceeded) return;
      const available = Math.min(limit - totalRead, remainingBudget.value, chunk.length);
      if (available <= 0) {
        limitExceeded = true;
        entryStream.destroy();
        return;
      }
      const slice = chunk.subarray(0, available);
      chunks.push(slice);
      totalRead += slice.length;
      remainingBudget.value -= slice.length;
      if (totalRead >= limit || remainingBudget.value <= 0) {
        limitExceeded = true;
        entryStream.destroy();
      }
    });
    entryStream.on('end', () => resolve({ data: Buffer.concat(chunks), limitExceeded }));
    entryStream.on('error', (err: any) => {
      // Suppress errors from early destroy()
      if (limitExceeded) {
        resolve({ data: Buffer.concat(chunks), limitExceeded: true });
      } else {
        reject(err);
      }
    });
    entryStream.on('close', () => {
      if (limitExceeded) resolve({ data: Buffer.concat(chunks), limitExceeded: true });
    });
  });
}

/**
 * Validates a DOCX buffer with bounded decompression.
 *
 * Required entries validated:
 *   - [Content_Types].xml  — must contain <Types and wordprocessingml.document.main+xml
 *   - _rels/.rels          — must exist as a File entry
 *   - word/document.xml    — must contain <w:document
 *
 * Each entry is read up to DOCX_ENTRY_MAX_BYTES. The total decompressed bytes
 * consumed across all entries is capped at DOCX_VALIDATION_BUDGET_BYTES.
 * Reading stops the moment either limit is reached; the full decompressed content
 * is never buffered.
 */
export async function isValidDocx(buffer: Buffer): Promise<boolean> {
  if (!buffer.subarray(0, ZIP_SIGNATURE.length).equals(ZIP_SIGNATURE)) return false;
  try {
    const directory = await unzipper.Open.buffer(buffer);
    const entries = new Map(directory.files.map((entry) => [entry.path, entry]));
    const required = ['[Content_Types].xml', '_rels/.rels', 'word/document.xml'];
    if (!required.every((name) => (entries.get(name) as any)?.type === 'File')) return false;

    const budget = { value: DOCX_VALIDATION_BUDGET_BYTES };

    // Read [Content_Types].xml — bounded
    const contentTypesEntry = entries.get('[Content_Types].xml')!;
    const { data: contentTypes, limitExceeded: ctExceeded } = await readEntryBounded(
      (contentTypesEntry as any).stream(),
      DOCX_ENTRY_MAX_BYTES,
      budget
    );
    // If limit exceeded the snippet we have is enough to check — but a valid
    // manifest won't exceed 2 MB, so treat exceeded as suspicious/invalid.
    if (ctExceeded) return false;
    if (
      !contentTypes.includes(Buffer.from('<Types')) ||
      !contentTypes.includes(Buffer.from('wordprocessingml.document.main+xml'))
    ) {
      return false;
    }

    // Skip reading _rels/.rels content — existence as 'File' type is sufficient
    // for structure validation. This avoids spending budget on it.

    // Read word/document.xml — bounded
    const documentEntry = entries.get('word/document.xml')!;
    const { data: documentXml, limitExceeded: docExceeded } = await readEntryBounded(
      (documentEntry as any).stream(),
      DOCX_ENTRY_MAX_BYTES,
      budget
    );
    if (docExceeded) return false;
    return documentXml.includes(Buffer.from('<w:document'));
  } catch {
    return false;
  }
}

/**
 * Validates a legacy Word document (.doc) binary format.
 *
 * Structural criteria verified:
 *   1. OLE2 Compound File Binary (CFB) container signature ([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]).
 *   2. Container parses safely into structured storage without errors.
 *   3. Contains a 'WordDocument' stream.
 *   4. Stream starts with the File Information Block (FIB) base header (minimum 32 bytes).
 *   5. wIdent magic number equals 0xA5EC (little-endian [0xec, 0xa5]).
 *   6. nFib indicates a valid Word binary format version (Word 6.0/95 through Word 2007+).
 *   7. For Word 97 and later (nFib >= 0x00C1), verifies the presence of the accompanying
 *      table stream ('0Table' or '1Table') indicated by the fWhichTblStm flag in FibBase.
 *   8. Verifies FIB word and dword count fields (csw, cslw) when present.
 *
 * Note: Validating legacy Word binary structures confirms format validity (OLE2 container,
 * FIB header, version indicators, and table streams), but this format validation does not
 * claim full DOC safety or antivirus protection.
 */
export function isValidLegacyDoc(buffer: Buffer): boolean {
  if (!Buffer.isBuffer(buffer) || buffer.length < 512) return false;
  if (!buffer.subarray(0, DOC_SIGNATURE.length).equals(DOC_SIGNATURE)) return false;
  try {
    const container = CFB.parse(buffer, { type: 'buffer' });
    if (!container) return false;

    const entry = CFB.find(container, 'WordDocument');
    if (!entry || !entry.content) return false;

    const content = Buffer.isBuffer(entry.content) ? entry.content : Buffer.from(entry.content);
    if (content.length < 32) return false;

    // wIdent (bytes 0..1, little-endian): MUST be 0xA5EC
    const wIdent = content.readUInt16LE(0);
    if (wIdent !== 0xa5ec) return false;

    // nFib (bytes 2..3, little-endian): Word format version
    const nFib = content.readUInt16LE(2);
    if (nFib < 0x0065 || nFib > 0x0200) return false;

    // For Word 97 and later (nFib >= 0x00C1):
    if (nFib >= 0x00c1) {
      // Bit 9 of flags at offset 10 is fWhichTblStm:
      // 0 = 0Table, 1 = 1Table
      const flags = content.readUInt16LE(10);
      const fWhichTblStm = (flags & 0x0200) !== 0;
      const tableStreamName = fWhichTblStm ? '1Table' : '0Table';
      const tableEntry = CFB.find(container, tableStreamName);
      if (!tableEntry) return false;

      // Verify csw (offset 32) and cslw (offset 62) if stream is large enough
      if (content.length >= 34) {
        const csw = content.readUInt16LE(32);
        if (csw !== 0x000e) return false;
      }
      if (content.length >= 64) {
        const cslw = content.readUInt16LE(62);
        if (cslw !== 0x0016) return false;
      }
    }

    return true;
  } catch {
    return false;
  }
}

/**
 * Validates a WebP buffer by inspecting the RIFF container and chunks.
 *
 * Verifies:
 *   1. Minimum 12-byte RIFF container header:
 *      - Bytes 0..3: "RIFF"
 *      - Bytes 8..11: "WEBP"
 *   2. Declared RIFF file size in bytes 4..7:
 *      - Must equal buffer.length - 8 (or allow 1-byte padding if odd).
 *      - Buffer cannot be truncated, nor have unaligned/excess trailing content.
 *   3. Rejects bare headers (minimum 20 bytes needed for RIFF + WEBP + 1 chunk header).
 *   4. Parses chunk headers:
 *      - First chunk must be one of "VP8 ", "VP8L", or "VP8X".
 *      - Validates chunk payload boundaries against buffer length.
 *      - Validates internal chunk signatures (e.g. VP8 keyframe start code 0x9D012A,
 *        VP8L signature byte 0x2F, VP8X exact 10-byte payload length).
 *      - Handles 2-byte alignment padding per RIFF specification.
 *   5. Extended WebP (VP8X) containers must contain at least one image bitstream
 *      chunk (VP8 or VP8L). Chunks may appear in any valid order. A VP8X-only
 *      container with no image data is rejected.
 */
export function isValidWebP(buffer: Buffer): boolean {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
  if (!buffer.subarray(0, 4).equals(RIFF_SIGNATURE)) return false;
  if (!buffer.subarray(8, 12).equals(WEBP_MARKER)) return false;

  const riffSize = buffer.readUInt32LE(4);
  const expectedTotal = riffSize + 8;
  // Consistency with actual buffer length:
  // Must not be truncated, and must not have arbitrary trailing content (at most 1 padding byte for odd riffSize).
  if (buffer.length < expectedTotal || buffer.length > expectedTotal + 1) {
    return false;
  }

  // Bare RIFFxxxxWEBP header (12 bytes) has no chunks and must be rejected.
  // A chunk header needs 8 bytes (4-byte FourCC + 4-byte size), so min size is 20.
  if (buffer.length < 20) return false;

  let offset = 12;
  let chunkCount = 0;
  let isExtended = false;        // True when the first chunk is VP8X
  let hasImageBitstream = false; // True when a VP8 or VP8L chunk is found

  while (offset < buffer.length) {
    if (offset + 8 > buffer.length) return false;

    const fourCC = buffer.subarray(offset, offset + 4).toString('ascii');
    const chunkSize = buffer.readUInt32LE(offset + 4);

    if (chunkCount === 0 && !['VP8 ', 'VP8L', 'VP8X'].includes(fourCC)) {
      return false;
    }

    const payloadStart = offset + 8;
    const payloadEnd = payloadStart + chunkSize;
    if (payloadEnd > buffer.length) return false;

    if (fourCC === 'VP8 ') {
      if (chunkSize < 10) return false;
      // Keyframe start code: 0x9D 0x01 0x2A at payload offsets 3..5
      if (
        buffer[payloadStart + 3] !== 0x9d ||
        buffer[payloadStart + 4] !== 0x01 ||
        buffer[payloadStart + 5] !== 0x2a
      ) {
        return false;
      }
      hasImageBitstream = true;
    } else if (fourCC === 'VP8L') {
      if (chunkSize < 5 || buffer[payloadStart] !== 0x2f) return false;
      hasImageBitstream = true;
    } else if (fourCC === 'VP8X') {
      if (chunkSize !== 10) return false;
      if (chunkCount === 0) isExtended = true;
    }
    // Other known ancillary chunks (ICCP, ANIM, ANMF, EXIF, XMP_, ALPH) are
    // allowed in extended WebP containers without additional content validation.

    const padding = chunkSize % 2;
    offset = payloadEnd + padding;
    chunkCount++;
  }

  if (chunkCount === 0) return false;
  if (!(offset === buffer.length || offset === buffer.length + 1)) return false;

  // Extended WebP containers (VP8X) must contain at least one VP8 or VP8L
  // image bitstream chunk. A VP8X-only container carries no decodable image
  // content and must be rejected.
  if (isExtended && !hasImageBitstream) return false;

  return true;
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
  if (
    hasPdfSignature(buffer) ||
    buffer.subarray(0, ZIP_SIGNATURE.length).equals(ZIP_SIGNATURE) ||
    buffer.subarray(0, DOC_SIGNATURE.length).equals(DOC_SIGNATURE) ||
    isValidWebP(buffer) ||
    (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) ||
    (buffer.length >= 3 && buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])))
  ) {
    return false;
  }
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

/**
 * Returns true if the buffer is a supported class-knowledge document
 * (PDF, DOCX, or legacy DOC). Each async validator is awaited in sequence;
 * a Promise is never coerced to a boolean.
 */
export async function isSupportedDocument(buffer: Buffer): Promise<boolean> {
  if (await isValidPdf(buffer)) return true;
  if (await isValidDocx(buffer)) return true;
  if (isValidLegacyDoc(buffer)) return true;
  return false;
}

/**
 * Returns true if the buffer passes format validation for the given Copilot
 * file type. All async validators are explicitly awaited.
 */
export async function isSupportedCopilotFile(
  buffer: Buffer,
  fileType: 'pdf' | 'image' | 'doc' | 'text',
  fileName = '',
  mimeType = ''
): Promise<boolean> {
  if (fileType === 'pdf') return isValidPdf(buffer);
  if (fileType === 'doc') {
    // DOCX and legacy DOC each execute as intended — both are awaited/called.
    const docxValid = await isValidDocx(buffer);
    if (docxValid) return true;
    return isValidLegacyDoc(buffer);
  }
  if (fileType === 'text') return isValidTextFormat(buffer, fileName, mimeType);
  // image: PNG, JPEG, GIF, BMP, WebP
  return (
    (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) ||
    (buffer.length >= 3 && buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) ||
    (buffer.length >= 6 && (buffer.subarray(0, 6).equals(Buffer.from('GIF87a')) || buffer.subarray(0, 6).equals(Buffer.from('GIF89a')))) ||
    (buffer.length >= 2 && buffer.subarray(0, 2).equals(Buffer.from('BM'))) ||
    isValidWebP(buffer)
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
