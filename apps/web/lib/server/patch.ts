import "server-only";
import { z } from "zod";

/**
 * PATCH body schema derived from a create schema: every field optional and
 * WITHOUT defaults. (In Zod 4, `.partial()` still applies `.default()` values,
 * so a partial update would silently reset omitted fields to their defaults.)
 * `strict` rejects unknown keys.
 */
export function patchSchema<S extends z.ZodRawShape>(schema: z.ZodObject<S>, opts: { strict?: boolean } = {}): z.ZodType<Partial<z.output<z.ZodObject<S>>>> {
  const shape: Record<string, z.ZodType> = {};
  for (const [key, field] of Object.entries(schema.shape)) {
    let inner = field as z.ZodType;
    while (inner instanceof z.ZodDefault || inner instanceof z.ZodPrefault || inner instanceof z.ZodCatch) {
      inner = (inner as unknown as { unwrap(): z.ZodType }).unwrap();
    }
    shape[key] = inner.optional();
  }
  const obj = z.object(shape);
  return (opts.strict ? obj.strict() : obj) as unknown as z.ZodType<Partial<z.output<z.ZodObject<S>>>>;
}
