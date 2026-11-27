import type { Context } from 'hono';
import type { z } from 'zod';
import { badRequest } from './errors';

/** Parses and validates a JSON body with a zod schema. */
export async function body<S extends z.ZodType>(c: Context, schema: S): Promise<z.output<S>> {
  let data: unknown;
  try {
    data = await c.req.json();
  } catch {
    throw badRequest('invalid_json', 'The request body must be JSON.');
  }
  return schema.parse(data);
}

export function query<S extends z.ZodType>(c: Context, schema: S): z.output<S> {
  return schema.parse(c.req.query());
}

export function clientIp(c: Context): string {
  return c.req.header('cf-connecting-ip') ?? c.req.header('x-real-ip') ?? '0.0.0.0';
}
