import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MAX_BYTES = 1_048_576;
const MAX_DIM = 1024;

interface ImageInfo {
  format: 'png' | 'jpeg';
  width: number;
  height: number;
}

function inspectImage(buf: Buffer): ImageInfo {
  if (
    buf.length >= 24 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    if (
      buf.length < 36 ||
      buf[buf.length - 8] !== 0x49 ||
      buf[buf.length - 7] !== 0x45 ||
      buf[buf.length - 6] !== 0x4e ||
      buf[buf.length - 5] !== 0x44
    ) {
      throw new Error('PNG missing IEND trailer');
    }
    return {
      format: 'png',
      width: buf.readUInt32BE(16),
      height: buf.readUInt32BE(20),
    };
  }

  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    if (buf[buf.length - 2] !== 0xff || buf[buf.length - 1] !== 0xd9) {
      throw new Error('JPEG missing EOI end marker');
    }
    let offset = 2;
    while (offset + 4 < buf.length) {
      if (buf[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = buf[offset + 1];
      offset += 2;
      if (marker === 0xd8 || marker === 0xd9 || (marker >= 0xd0 && marker <= 0xd7)) {
        continue;
      }
      if (offset + 2 > buf.length) break;
      const segLen = buf.readUInt16BE(offset);
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && offset + 7 <= buf.length) {
        return {
          format: 'jpeg',
          height: buf.readUInt16BE(offset + 3),
          width: buf.readUInt16BE(offset + 5),
        };
      }
      offset += segLen;
    }
    throw new Error('JPEG missing SOF frame header');
  }

  throw new Error('entry.png is neither a valid PNG nor a valid JPEG');
}

function main(): void {
  const rootDir = dirname(fileURLToPath(import.meta.url));
  const sourcePath = join(rootDir, 'entry.png');
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const targetPath = join(outDir, 'entry.png');

  const payload = readFileSync(sourcePath);
  if (payload.length === 0 || payload.length > MAX_BYTES) {
    throw new Error(`Invalid payload size: ${payload.length} bytes (limit ${MAX_BYTES})`);
  }

  const info = inspectImage(payload);
  if (info.width <= 0 || info.height <= 0 || info.width > MAX_DIM || info.height > MAX_DIM) {
    throw new Error(`Invalid dimensions: ${info.width}x${info.height} (max ${MAX_DIM}x${MAX_DIM})`);
  }

  mkdirSync(outDir, { recursive: true });
  writeFileSync(targetPath, payload);
}

main();
