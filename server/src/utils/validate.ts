import { ZodTypeAny, z } from 'zod';
import { ApiError } from './errors';

export function parseWith<T extends ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    const fields: Record<string, string> = {};
    for (const issue of result.error.issues) {
      const key = issue.path.join('.') || '_';
      if (!fields[key]) fields[key] = issue.message;
    }
    throw new ApiError(
      400,
      'Some fields are invalid. Please check the form and try again.',
      'VALIDATION_ERROR',
      fields
    );
  }
  return result.data;
}

/** Safely parses a JSON string field (from multipart forms) into an object. */
export function parseJsonField(value: unknown): unknown {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'object') return value;
  if (typeof value !== 'string') return undefined;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

export const objectIdSchema = z
  .string()
  .regex(/^[a-f\d]{24}$/i, 'Invalid identifier.');
