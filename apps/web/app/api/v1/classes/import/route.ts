import { z } from "zod";
import { E, readBody, route } from "@/lib/server/api";
import { requireTeacher } from "@/lib/server/rbac";
import { addStudents, getOwnedClass, previewCsvImport } from "@/lib/server/domain/classes";

const body = z.object({
  classId: z.string().max(40),
  csv: z.string().min(1).max(512 * 1024),
  /** false → validate and preview only; true → write (only when every row is valid). */
  commit: z.boolean().default(false),
  createAccounts: z.boolean().default(false),
});

/** POST /api/v1/classes/import — CSV roster import with validation preview before committing. */
export const POST = route(async ({ req }) => {
  const ctx = await requireTeacher({ write: true });
  const b = await readBody(req, body, 600 * 1024);
  const c = await getOwnedClass(ctx, b.classId);
  const { rows, valid } = previewCsvImport(b.csv);
  const invalid = rows.filter((r) => r.errors.length).length;
  if (!b.commit) return { committed: false, rows, validCount: valid.length, invalidCount: invalid };
  if (invalid > 0 || valid.length === 0) {
    throw E.unprocessable("VALIDATION_ERROR", "CSV contains invalid rows", rows.filter((r) => r.errors.length));
  }
  const res = await addStudents(ctx, c.id, valid, b.createAccounts);
  return { committed: true, rows, validCount: valid.length, invalidCount: 0, added: res.added, credentials: res.credentials };
});
