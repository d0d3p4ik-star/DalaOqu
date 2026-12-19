import { requirePageRole } from "@/lib/server/guard";
import { TeacherShell } from "@/components/shell/role-shells";

export default async function TeacherLayout({ children }: { children: React.ReactNode }) {
  const { shellUser } = await requirePageRole("TEACHER", "/teacher");
  return <TeacherShell user={shellUser}>{children}</TeacherShell>;
}
