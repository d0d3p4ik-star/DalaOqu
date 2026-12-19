"use client";
import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import { ApiClientError } from "./api";

/** Translate a zod/server message code into a localised field error. */
export function fieldMessage(t: (k: string) => string, msg?: string): string | undefined {
  if (!msg) return undefined;
  const key = `errors.field.${msg}`;
  const tr = t(key);
  if (tr !== key) return tr;
  if (/^(Too small|String must|Invalid input|Required)/i.test(msg) || msg.includes("expected")) return t("errors.VALIDATION_ERROR");
  return msg;
}

/** Map server-side VALIDATION_ERROR details onto react-hook-form fields. Returns true if mapped. */
export function applyServerErrors<T extends FieldValues>(e: unknown, setError: UseFormSetError<T>, t: (k: string) => string): boolean {
  if (!(e instanceof ApiClientError) || e.code !== "VALIDATION_ERROR" || !Array.isArray(e.details)) return false;
  let mapped = false;
  for (const d of e.details as { path: string; message: string }[]) {
    if (d.path) {
      setError(d.path as Path<T>, { message: fieldMessage(t, d.message) });
      mapped = true;
    }
  }
  return mapped;
}
