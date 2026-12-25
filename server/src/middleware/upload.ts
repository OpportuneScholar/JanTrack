import multer from 'multer';
import { env } from '../config/env';
import { ApiError } from '../utils/errors';

const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'];

export const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.maxUploadMb * 1024 * 1024,
    files: 5,
    fields: 40,
    fieldSize: 1024 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new ApiError(400, 'Only JPEG, PNG or WebP images are allowed.', 'INVALID_FILE_TYPE'));
    }
  },
});

/** Checks the file signature (magic bytes) so a renamed file cannot pass as an image. */
export function detectImageType(buffer: Buffer): 'jpg' | 'png' | 'webp' | null {
  if (!buffer || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'png';
  }
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

/** Validates that every uploaded file is a real, allowed image. Throws ApiError(400) otherwise. */
export function assertValidImages(files: Express.Multer.File[] | undefined): Express.Multer.File[] {
  const list = files || [];
  for (const file of list) {
    if (!detectImageType(file.buffer)) {
      throw new ApiError(400, 'One of the uploaded files is not a valid JPEG, PNG or WebP image.', 'INVALID_IMAGE');
    }
  }
  return list;
}

export function mimeForImageType(type: 'jpg' | 'png' | 'webp'): string {
  return type === 'jpg' ? 'image/jpeg' : type === 'png' ? 'image/png' : 'image/webp';
}
