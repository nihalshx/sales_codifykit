import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { ZodError } from 'zod';

export class ApiError extends Error {
  constructor(
    public status: ContentfulStatusCode,
    public code: string,
    message: string,
    public field?: string,
    public headers?: Record<string, string>,
  ) {
    super(message);
  }
}

export const badRequest = (code: string, message: string, field?: string) =>
  new ApiError(400, code, message, field);
export const unauthorized = (message = 'Please sign in again.', code = 'unauthorized') =>
  new ApiError(401, code, message);
export const forbidden = (message = 'You don’t have access to this.', code = 'forbidden') =>
  new ApiError(403, code, message);
export const notFound = (message = 'Not found.') => new ApiError(404, 'not_found', message);
export const conflict = (code: string, message: string, field?: string) =>
  new ApiError(409, code, message, field);

export function errorResponse(c: Context, err: unknown): Response {
  if (err instanceof ApiError) {
    if (err.headers) for (const [k, v] of Object.entries(err.headers)) c.header(k, v);
    return c.json({ error: { code: err.code, message: err.message, field: err.field } }, err.status);
  }
  if (err instanceof ZodError) {
    const first = err.issues[0];
    const field = first?.path.join('.') || undefined;
    return c.json(
      {
        error: {
          code: 'invalid_input',
          message: first ? `${field ? `${field}: ` : ''}${first.message}` : 'Invalid input',
          field,
        },
      },
      400,
    );
  }
  console.error('Unhandled error', err);
  return c.json({ error: { code: 'server_error', message: 'Something went wrong. Please try again.' } }, 500);
}
