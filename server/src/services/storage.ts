import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { v2 as cloudinary } from 'cloudinary';
import { cloudinaryEnabled, env } from '../config/env';
import { detectImageType } from '../middleware/upload';
import { ApiError } from '../utils/errors';

if (cloudinaryEnabled) {
  cloudinary.config({
    cloud_name: env.cloudinary.cloudName,
    api_key: env.cloudinary.apiKey,
    api_secret: env.cloudinary.apiSecret,
    secure: true,
  });
}

export interface StoredImage {
  url: string;
  publicId?: string;
  storage: 'cloudinary' | 'local';
}

/**
 * Stores an uploaded image.
 * Uses Cloudinary when all CLOUDINARY_* variables are configured.
 * Otherwise stores the file on local disk (server/uploads) as demo storage.
 */
export async function saveImage(file: Express.Multer.File, folder = 'complaints'): Promise<StoredImage> {
  const type = detectImageType(file.buffer);
  if (!type) {
    throw new ApiError(400, 'One of the uploaded files is not a valid image.', 'INVALID_IMAGE');
  }

  if (cloudinaryEnabled) {
    try {
      const result = await new Promise<any>((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          {
            folder: `jantrack/${folder}`,
            resource_type: 'image',
            transformation: [{ width: 1600, height: 1600, crop: 'limit' }, { quality: 'auto' }],
          },
          (err, res) => (err ? reject(err) : resolve(res))
        );
        stream.end(file.buffer);
      });
      return { url: result.secure_url, publicId: result.public_id, storage: 'cloudinary' };
    } catch (err: any) {
      // eslint-disable-next-line no-console
      console.error('[storage] Cloudinary upload failed. Falling back to local storage:', err?.message);
    }
  }

  const safeFolder = folder.replace(/[^a-z0-9_-]/gi, '') || 'complaints';
  const dir = path.join(env.uploadDir, safeFolder);
  await fs.mkdir(dir, { recursive: true });
  const name = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${type}`;
  await fs.writeFile(path.join(dir, name), file.buffer);
  return { url: `/uploads/${safeFolder}/${name}`, storage: 'local' };
}

export async function saveImages(files: Express.Multer.File[], folder = 'complaints'): Promise<StoredImage[]> {
  const results: StoredImage[] = [];
  for (const file of files) {
    results.push(await saveImage(file, folder));
  }
  return results;
}

export function storageMode(): 'cloudinary' | 'local' {
  return cloudinaryEnabled ? 'cloudinary' : 'local';
}
