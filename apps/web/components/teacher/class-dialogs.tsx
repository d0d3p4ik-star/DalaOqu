"use client";
import { useEffect, useRef, useState } from "react";
import { FileUp, KeyRound } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, FormError, Input, Textarea } from "@/components/ui/form";
import { Alert, CopyButton } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Table, THead, Th, Tr, Td } from "@/components/ui/table";
import { api } from "@/lib/client/api";
import { useAction } from "@/lib/client/hooks";
import { useT } from "@/lib/i18n/client";

export interface Credential {
  studentId: string;
  fullName: string;
  username: string;
  temporaryPassword: string;
}

export function ClassFormDialog({
  open,
  onClose,
  onSaved,
  initial,
}: {
  open: boolean;
  onClose: () => void;
  onSaved: (c: { id: string }) => void;
  initial?: { id: string; name: string; gradeLevel: string | null; description: string | null };
}) {
  const t = useT();
  const [f, setF] = useState({ name: "", gradeLevel: "", description: "" });
  const { busy, error, run } = useAction();
  useEffect(() => {
    if (open) setF({ name: initial?.name ?? "", gradeLevel: initial?.gradeLevel ?? "", description: initial?.description ?? "" });
  }, [open, initial]);
  const submit = () =>
    run(async () => {
      const body = { name: f.name.trim(), gradeLevel: f.gradeLevel.trim() || null, description: f.description.trim() || null };
      const c = initial
        ? await api<{ id: string }>(`classes/${initial.id}`, { method: "PATCH", body })
        : await api<{ id: string }>("classes", { body });
      onSaved(c);
      onClose();
    });
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={initial ? t("teacher.classes.edit") : t("teacher.classes.new")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button>
          <Button loading={busy} disabled={!f.name.trim()} onClick={submit}>{initial ? t("common.save") : t("common.create")}</Button>
        </>
      }
    >
      <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), submit())}>
        <FormError>{error}</FormError>
        <div className="grid grid-cols-[1fr_120px] gap-3">
          <Field label={t("teacher.classes.name")} hint={t("teacher.classes.nameHint")}>
            <Input autoFocus value={f.name} maxLength={40} onChange={(e) => setF({ ...f, name: e.target.value })} />
          </Field>
          <Field label={t("teacher.classes.grade")}>
            <Input value={f.gradeLevel} maxLength={20} onChange={(e) => setF({ ...f, gradeLevel: e.target.value })} />
          </Field>
        </div>
        <Field label={t("common.description")}>
          <Textarea rows={2} maxLength={500} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </Field>
      </form>
    </Dialog>
  );
}

export function AddStudentDialog({ open, onClose, classId, onDone }: { open: boolean; onClose: () => void; classId: string; onDone: (creds: Credential[]) => void }) {
  const t = useT();
  const [f, setF] = useState({ fullName: "", studentCode: "", email: "", createAccount: false });
  const { busy, error, run } = useAction();
  useEffect(() => {
    if (open) setF({ fullName: "", studentCode: "", email: "", createAccount: false });
  }, [open]);
  const submit = () =>
    run(async () => {
      const r = await api<{ credentials: Credential[] }>(`classes/${classId}/students`, {
        body: {
          students: [{ fullName: f.fullName.trim(), studentCode: f.studentCode.trim() || undefined, email: f.email.trim() || undefined }],
          createAccounts: f.createAccount,
        },
      });
      onDone(r.credentials);
      onClose();
    });
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t("teacher.classes.addStudent")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button>
          <Button loading={busy} disabled={f.fullName.trim().length < 2} onClick={submit}>{t("common.add")}</Button>
        </>
      }
    >
      <form className="space-y-4" onSubmit={(e) => (e.preventDefault(), submit())}>
        <FormError>{error}</FormError>
        <Field label={t("teacher.classes.fullName")}>
          <Input autoFocus value={f.fullName} maxLength={120} onChange={(e) => setF({ ...f, fullName: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("teacher.classes.studentCode")} hint={t("common.optional")}>
            <Input value={f.studentCode} maxLength={40} onChange={(e) => setF({ ...f, studentCode: e.target.value })} />
          </Field>
          <Field label={t("common.email")} hint={t("common.optional")}>
            <Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          </Field>
        </div>
        <Checkbox
          checked={f.createAccount}
          onChange={(v) => setF({ ...f, createAccount: v })}
          label={t("teacher.classes.createAccount")}
          description={t("teacher.classes.createAccountHint")}
        />
      </form>
    </Dialog>
  );
}

interface ImportRow {
  line: number;
  fullName: string;
  studentCode: string | null;
  email: string | null;
  errors: string[];
}

export function CsvImportDialog({ open, onClose, classId, onDone }: { open: boolean; onClose: () => void; classId: string; onDone: (creds: Credential[]) => void }) {
  const t = useT();
  const [csv, setCsv] = useState("");
  const [createAccounts, setCreateAccounts] = useState(false);
  const [preview, setPreview] = useState<{ rows: ImportRow[]; validCount: number; invalidCount: number } | null>(null);
  const { busy, error, run } = useAction();
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) {
      setCsv("");
      setPreview(null);
      setCreateAccounts(false);
    }
  }, [open]);

  const check = () => run(async () => setPreview(await api("classes/import", { body: { classId, csv } })));
  const commit = () =>
    run(async () => {
      const r = await api<{ credentials: Credential[] }>("classes/import", { body: { classId, csv, commit: true, createAccounts } });
      onDone(r.credentials);
      onClose();
    });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={t("teacher.classes.importTitle")}
      description={t("teacher.classes.importHint")}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>{t("common.cancel")}</Button>
          {preview && preview.invalidCount === 0 && preview.validCount > 0 ? (
            <Button loading={busy} onClick={commit}>{t("teacher.classes.importCommit", { count: preview.validCount })}</Button>
          ) : (
            <Button loading={busy} disabled={!csv.trim()} onClick={check}>{t("teacher.classes.importCheck")}</Button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        <FormError>{error}</FormError>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" icon={<FileUp className="size-4" />} onClick={() => fileRef.current?.click()}>
            {t("teacher.classes.chooseFile")}
          </Button>
          <span className="text-[12.5px] text-muted">{t("teacher.classes.csvColumns")}</span>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv,text/plain"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) {
                setCsv(await file.text());
                setPreview(null);
              }
              e.target.value = "";
            }}
          />
        </div>
        <Textarea
          rows={6}
          className="font-mono text-[12.5px]"
          placeholder={"ФИО;Код;Email\nИванов Иван;S-001;ivan@example.com"}
          value={csv}
          onChange={(e) => {
            setCsv(e.target.value);
            setPreview(null);
          }}
        />
        <Checkbox checked={createAccounts} onChange={setCreateAccounts} label={t("teacher.classes.createAccount")} description={t("teacher.classes.createAccountHint")} />
        {preview && (
          <div className="space-y-2">
            {preview.invalidCount > 0 ? (
              <Alert tone="error">{t("teacher.classes.importErrors", { count: preview.invalidCount })}</Alert>
            ) : (
              <Alert tone="success">{t("teacher.classes.importReady", { count: preview.validCount })}</Alert>
            )}
            <div className="max-h-64 overflow-auto rounded-md border border-line">
              <Table>
                <THead>
                  <tr>
                    <Th>#</Th>
                    <Th>{t("teacher.classes.fullName")}</Th>
                    <Th>{t("teacher.classes.studentCode")}</Th>
                    <Th>{t("common.email")}</Th>
                    <Th>{t("common.status")}</Th>
                  </tr>
                </THead>
                <tbody>
                  {preview.rows.map((r) => (
                    <Tr key={r.line}>
                      <Td className="text-muted tnum">{r.line}</Td>
                      <Td>{r.fullName || "—"}</Td>
                      <Td mono>{r.studentCode ?? "—"}</Td>
                      <Td className="text-ink-2">{r.email ?? "—"}</Td>
                      <Td>
                        {r.errors.length ? (
                          <span className="text-[12.5px] text-error">{r.errors.map((e) => t(`teacher.classes.csvError.${e}`)).join(", ")}</span>
                        ) : (
                          <Badge tone="success">OK</Badge>
                        )}
                      </Td>
                    </Tr>
                  ))}
                </tbody>
              </Table>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
}

/** Shows one-time student credentials; they cannot be retrieved again. */
export function CredentialsDialog({ creds, onClose }: { creds: Credential[]; onClose: () => void }) {
  const t = useT();
  const text = creds.map((c) => `${c.fullName}\t${c.username}\t${c.temporaryPassword}`).join("\n");
  return (
    <Dialog
      open={creds.length > 0}
      onClose={onClose}
      size="lg"
      title={t("teacher.classes.credentialsTitle")}
      footer={
        <>
          <CopyButton value={text} label={t("teacher.classes.copyAll")} />
          <Button onClick={onClose}>{t("teacher.classes.savedThem")}</Button>
        </>
      }
    >
      <Alert tone="warning" className="mb-4">{t("teacher.classes.credentialsWarning")}</Alert>
      <div className="max-h-80 overflow-auto rounded-md border border-line">
        <Table>
          <THead>
            <tr>
              <Th>{t("teacher.classes.fullName")}</Th>
              <Th>{t("teacher.classes.username")}</Th>
              <Th>{t("teacher.classes.tempPassword")}</Th>
            </tr>
          </THead>
          <tbody>
            {creds.map((c) => (
              <Tr key={c.studentId}>
                <Td>{c.fullName}</Td>
                <Td mono>{c.username}</Td>
                <Td mono>
                  <span className="inline-flex items-center gap-1.5">
                    <KeyRound className="size-3.5 text-muted" />
                    {c.temporaryPassword}
                  </span>
                </Td>
              </Tr>
            ))}
          </tbody>
        </Table>
      </div>
    </Dialog>
  );
}
