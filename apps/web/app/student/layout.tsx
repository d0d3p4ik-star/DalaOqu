import { requirePageRole } from "@/lib/server/guard";
import { StudentShell } from "@/components/shell/role-shells";

export default async function StudentLayout({ children }: { children: React.ReactNode }) {
  const { shellUser } = await requirePageRole("STUDENT", "/student");
  return <StudentShell user={shellUser}>{children}</StudentShell>;
}
