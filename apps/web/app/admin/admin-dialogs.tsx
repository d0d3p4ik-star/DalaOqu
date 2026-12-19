"use client";
import { useEffect, useState } from "react";
import { KeyRound, TriangleAlert } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FormError, Input, Select, Textarea } from "@/components/ui/form";
import { CopyButton } from "@/components/ui/misc";
import { api } from "@/lib/client/api";
import { useAction, useApi } from "@/lib/client/hooks";
import { useT } from "@/lib/i18n/client";

export interface SchoolRow {
  id: string;
  name: string;
  slug: string;
  city: string;
  country: string;
  contactEmail: string;
  status: string;
  effectiveStatus: string;
  expiresAt: string | null;
  notes: string | null;
  requireRegisteredStudents: boolean;
  createdAt: string;
  license?: { type: string; expiresAt: string | null } | null;
  counts?: { teachers: number; students: number; assessments: number; submissions?: number; rooms?: number };
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);

export function SchoolFormDialog({
  open,
  onClose,
  school,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  school?: SchoolRow | null;
  onSaved: (s: SchoolRow) => void;
}) {
  const t = useT();
  const { busy, error, run, setError } = useAction();
  const [f, setF] = useState({
    name: "",
    slug: "",
    city: "",
    country: "Қазақстан",
    contactEmail: "",
    expiresAt: "",
    notes: "",
    status: "PENDING",
    licenseType: "TRIAL",
    maxTeachers: "",
    requireRegisteredStudents: false,
  });
  useEffect(() => {
    if (!open) return;
    setError(null);
    setF({
      name: school?.name ?? "",
      slug: school?.slug ?? "",
      city: school?.city ?? "",
      country: school?.country ?? "Қазақстан",
      contactEmail: school?.contactEmail ?? "",
      expiresAt: school?.expiresAt ? school.expiresAt.slice(0, 10) : "",
      notes: school?.notes ?? "",
      status: "PENDING",
      licenseType: "TRIAL",
      maxTeachers: "",
      requireRegisteredStudents: school?.requireRegisteredStudents ?? false,
    });
  }, [open, school, setError]);
  const set = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }));

  const submit = () =>
    run(async () => {
      const base = {
        name: f.name,
        slug: f.slug || slugify(f.name),
        city: f.city,
        country: f.country,
        contactEmail: f.contactEmail,
        expiresAt: f.expiresAt || null,
        notes: f.notes || null,
        requireRegisteredStudents: f.requireRegisteredStudents,
      };
      const saved = school
        ? await api<SchoolRow>(`admin/schools/${school.id}`, { method: "PATCH", body: base })
        : await api<SchoolRow>("admin/schools", {
            body: { ...base, status: f.status, licenseType: f.licenseType || undefined, maxTeachers: f.maxTeachers ? Number(f.maxTeachers) : null },
          });
      onSaved(saved);
      onClose();
    });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={school ? t("admin.schools.editTitle") : t("admin.schools.new")}
      description={t("admin.schools.formHint")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button>
          <Button loading={busy} onClick={submit}>{school ? t("common.saveChanges") : t("common.create")}</Button>
        </>
      }
    >
      <div className="space-y-4">
        <FormError>{error}</FormError>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("admin.schools.name")}>
            <Input value={f.name} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <Field label={t("admin.schools.slug")} hint={t("admin.schools.slugHint")}>
            <Input className="font-mono" placeholder={slugify(f.name) || "school-7-almaty"} value={f.slug} onChange={(e) => set("slug", e.target.value.toLowerCase())} />
          </Field>
          <Field label={t("admin.schools.city")}>
            <Input value={f.city} onChange={(e) => set("city", e.target.value)} />
          </Field>
          <Field label={t("admin.schools.country")}>
            <Input value={f.country} onChange={(e) => set("country", e.target.value)} />
          </Field>
          <Field label={t("admin.schools.contactEmail")}>
            <Input type="email" value={f.contactEmail} onChange={(e) => set("contactEmail", e.target.value)} />
          </Field>
          <Field label={t("admin.schools.expiresAt")} hint={t("common.optional")}>
            <Input type="date" value={f.expiresAt} onChange={(e) => set("expiresAt", e.target.value)} />
          </Field>
          {!school && (
            <>
              <Field label={t("admin.schools.initialStatus")}>
                <Select value={f.status} onChange={(e) => set("status", e.target.value)}>
                  <option value="PENDING">{t("status.PENDING")}</option>
                  <option value="ACTIVE">{t("status.ACTIVE")}</option>
                </Select>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t("admin.schools.licenseType")}>
                  <Select value={f.licenseType} onChange={(e) => set("licenseType", e.target.value)}>
                    {["TRIAL", "BASIC", "STANDARD", "ENTERPRISE"].map((l) => (
                      <option key={l} value={l}>{t(`licenseType.${l}`)}</option>
                    ))}
                  </Select>
                </Field>
                <Field label={t("admin.licenses.maxTeachers")}>
                  <Input type="number" min={1} placeholder="∞" value={f.maxTeachers} onChange={(e) => set("maxTeachers", e.target.value)} />
                </Field>
              </div>
            </>
          )}
        </div>
        <Field label={t("common.notes")}>
          <Textarea rows={3} value={f.notes} onChange={(e) => set("notes", e.target.value)} />
        </Field>
        <Checkbox
          checked={f.requireRegisteredStudents}
          onChange={(v) => set("requireRegisteredStudents", v)}
          label={t("admin.schools.requireRegistered")}
          description={t("admin.schools.requireRegisteredHint")}
        />
      </div>
    </Dialog>
  );
}

interface GeneratedKey {
  id: string;
  rawKey: string;
  type: string;
  hint: string;
}

export function KeyGenerateDialog({
  open,
  onClose,
  schoolId,
  onGenerated,
}: {
  open: boolean;
  onClose: () => void;
  schoolId?: string;
  onGenerated: () => void;
}) {
  const t = useT();
  const { busy, error, run, setError } = useAction();
  const schools = useApi<{ items: SchoolRow[] }>(open && !schoolId ? "admin/schools" : null);
  const [f, setF] = useState({ type: "TEACHER_INVITATION", schoolId: schoolId ?? "", expiresAt: "", maxActivations: "1", description: "", count: "1" });
  const [result, setResult] = useState<GeneratedKey[] | null>(null);
  useEffect(() => {
    if (open) {
      setResult(null);
      setError(null);
      setF({ type: "TEACHER_INVITATION", schoolId: schoolId ?? "", expiresAt: "", maxActivations: "1", description: "", count: "1" });
    }
  }, [open, schoolId, setError]);
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));

  const close = () => {
    setResult(null);
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={close}
      size="lg"
      title={result ? t("admin.keys.generatedTitle") : t("admin.keys.generate")}
      description={result ? undefined : t("admin.keys.generateHint")}
      footer={
        result ? (
          <Button onClick={close}>{t("admin.keys.savedThem")}</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={close}>{t("common.cancel")}</Button>
            <Button
              loading={busy}
              icon={<KeyRound className="size-4" />}
              onClick={() =>
                run(async () => {
                  const r = await api<{ keys: GeneratedKey[] }>("admin/access-keys", {
                    body: {
                      type: f.type,
                      schoolId: f.schoolId,
                      expiresAt: f.expiresAt || null,
                      maxActivations: f.maxActivations ? Number(f.maxActivations) : null,
                      description: f.description || undefined,
                      count: Number(f.count) || 1,
                    },
                  });
                  setResult(r.keys);
                  onGenerated();
                })
              }
            >
              {t("admin.keys.generate")}
            </Button>
          </>
        )
      }
    >
      {result ? (
        <div className="space-y-4">
          <div className="flex gap-2.5 rounded-lg border border-warning/30 bg-warning-soft px-3.5 py-3 text-[13px] text-[#7a5320]">
            <TriangleAlert className="mt-px size-4 shrink-0" />
            {t("admin.keys.shownOnce")}
          </div>
          <ul className="divide-y divide-line rounded-lg border border-line">
            {result.map((k) => (
              <li key={k.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                <code className="break-all font-mono text-[13px] tracking-wide text-ink">{k.rawKey}</code>
                <CopyButton value={k.rawKey} />
              </li>
            ))}
          </ul>
          {result.length > 1 && <CopyButton value={result.map((k) => k.rawKey).join("\n")} label={t("admin.keys.copyAll")} />}
        </div>
      ) : (
        <div className="space-y-4">
          <FormError>{error}</FormError>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("common.type")}>
              <Select
                value={f.type}
                onChange={(e) => {
                  set("type", e.target.value);
                  set("maxActivations", e.target.value === "TEACHER_INVITATION" ? "1" : "");
                }}
              >
                <option value="TEACHER_INVITATION">{t("keyType.TEACHER_INVITATION")}</option>
                <option value="SCHOOL_ACCESS">{t("keyType.SCHOOL_ACCESS")}</option>
              </Select>
            </Field>
            {!schoolId && (
              <Field label={t("common.school")}>
                <Select value={f.schoolId} onChange={(e) => set("schoolId", e.target.value)}>
                  <option value="">{t("common.select")}</option>
                  {schools.data?.items.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </Select>
              </Field>
            )}
            <Field label={t("admin.keys.maxActivations")} hint={t("admin.keys.maxActivationsHint")}>
              <Input type="number" min={1} placeholder="∞" value={f.maxActivations} onChange={(e) => set("maxActivations", e.target.value)} />
            </Field>
            <Field label={t("admin.keys.expiresAt")} hint={t("common.optional")}>
              <Input type="date" value={f.expiresAt} onChange={(e) => set("expiresAt", e.target.value)} />
            </Field>
            <Field label={t("admin.keys.count")}>
              <Input type="number" min={1} max={50} value={f.count} onChange={(e) => set("count", e.target.value)} />
            </Field>
          </div>
          <Field label={t("common.description")} hint={t("admin.keys.descriptionHint")}>
            <Input value={f.description} onChange={(e) => set("description", e.target.value)} />
          </Field>
        </div>
      )}
    </Dialog>
  );
}
