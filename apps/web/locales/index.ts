import type { Dict, Locale } from "@/lib/i18n/config";
import ruCommon from "./ru/common.json";
import ruErrors from "./ru/errors.json";
import ruPublic from "./ru/public.json";
import ruAuth from "./ru/auth.json";
import ruAdmin from "./ru/admin.json";
import ruTeacher from "./ru/teacher.json";
import ruExam from "./ru/exam.json";
import ruStudent from "./ru/student.json";
import kkCommon from "./kk/common.json";
import kkErrors from "./kk/errors.json";
import kkPublic from "./kk/public.json";
import kkAuth from "./kk/auth.json";
import kkAdmin from "./kk/admin.json";
import kkTeacher from "./kk/teacher.json";
import kkExam from "./kk/exam.json";
import kkStudent from "./kk/student.json";
import enCommon from "./en/common.json";
import enErrors from "./en/errors.json";
import enPublic from "./en/public.json";
import enAuth from "./en/auth.json";
import enAdmin from "./en/admin.json";
import enTeacher from "./en/teacher.json";
import enExam from "./en/exam.json";
import enStudent from "./en/student.json";

/** Namespaces: common (+nav/status/verdict…), errors, public, auth, admin, teacher, exam, student. */
export const NAMESPACES = ["common", "errors", "public", "auth", "admin", "teacher", "exam", "student"] as const;

export const dictionaries: Record<Locale, Dict> = {
  ru: { ...ruCommon, ...ruErrors, ...ruPublic, ...ruAuth, ...ruAdmin, ...ruTeacher, ...ruExam, ...ruStudent } as Dict,
  kk: { ...kkCommon, ...kkErrors, ...kkPublic, ...kkAuth, ...kkAdmin, ...kkTeacher, ...kkExam, ...kkStudent } as Dict,
  en: { ...enCommon, ...enErrors, ...enPublic, ...enAuth, ...enAdmin, ...enTeacher, ...enExam, ...enStudent } as Dict,
};
