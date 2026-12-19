export function auditLabel(t: (k: string) => string, action: string): string {
  const key = `admin.auditActions.${action.replace(/\./g, "_")}`;
  const v = t(key);
  return v === key ? action : v;
}
