import crypto from 'node:crypto';
import fs from 'node:fs';
import multer from 'multer';
import { env } from '../config/env.js';

const MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

fs.mkdirSync(env.uploadsDir, { recursive: true });
fs.mkdirSync(env.privateUploadsDir, { recursive: true });

function makeStorage(destinationDir) {
  return multer.diskStorage({
    destination: (_req, _file, cb) => {
      cb(null, destinationDir);
    },
    filename: (_req, file, cb) => {
      const ext = MIME_TO_EXT[file.mimetype];
      if (!ext) {
        return cb(new Error('Only JPEG, PNG, and WebP images are allowed.'));
      }
      const randomName = crypto.randomBytes(16).toString('hex');
      return cb(null, `${randomName}${ext}`);
    },
  });
}

function fileFilter(_req, file, cb) {
  if (!MIME_TO_EXT[file.mimetype]) {
    const err = new Error('Only JPEG, PNG, and WebP image files are allowed.');
    err.statusCode = 400;
    return cb(err);
  }
  return cb(null, true);
}

export const uploadItemImage = multer({
  storage: makeStorage(env.uploadsDir),
  fileFilter,
  limits: {
    fileSize: MAX_IMAGE_SIZE_BYTES,
    files: 1,
  },
});

export const uploadPrivateProofImage = multer({
  storage: makeStorage(env.privateUploadsDir),
  fileFilter,
  limits: {
    fileSize: MAX_IMAGE_SIZE_BYTES,
    files: 1,
  },
});

/**
 * Checks the actual binary header (magic bytes) of an uploaded file so a
 * renamed script or mismatched file format cannot bypass MIME filtering.
 */
export function hasValidImageSignature(filePath, expectedMimeType = '') {
  if (!filePath || !fs.existsSync(filePath)) return false;

  const fd = fs.openSync(filePath, 'r');
  try {
    const header = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, header, 0, 12, 0);
    if (bytesRead < 12) return false;

    const isJpeg = header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
    const isPng =
      header[0] === 0x89 &&
      header[1] === 0x50 &&
      header[2] === 0x4e &&
      header[3] === 0x47 &&
      header[4] === 0x0d &&
      header[5] === 0x0a &&
      header[6] === 0x1a &&
      header[7] === 0x0a;
    const isWebp =
      header.toString('ascii', 0, 4) === 'RIFF' &&
      header.toString('ascii', 8, 12) === 'WEBP';

    if (expectedMimeType === 'image/jpeg') return isJpeg;
    if (expectedMimeType === 'image/png') return isPng;
    if (expectedMimeType === 'image/webp') return isWebp;
    if (expectedMimeType) return false;

    return isJpeg || isPng || isWebp;
  } finally {
    fs.closeSync(fd);
  }
}

export function removeUploadedFile(filePath) {
  if (filePath && fs.existsSync(filePath)) {
    try {
      fs.unlinkSync(filePath);
    } catch {
      // Ignore cleanup errors
    }
  }
}
