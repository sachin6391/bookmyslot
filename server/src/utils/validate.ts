import { z } from 'zod';
import { ApiError } from './ApiError';

/** Parse unknown input with a Zod schema; throws a 400 ApiError with field errors on failure. */
export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw ApiError.badRequest('Validation failed', z.flattenError(result.error).fieldErrors);
  }
  return result.data;
}
