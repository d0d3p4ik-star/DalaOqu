import { requirePageRole } from "@/lib/server/guard";
import { AdminShell } from "@/components/shell/role-shells";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { shellUser } = await requirePageRole("SUPER_ADMIN", "/admin");
  return <AdminShell user={shellUser}>{children}</AdminShell>;
}
