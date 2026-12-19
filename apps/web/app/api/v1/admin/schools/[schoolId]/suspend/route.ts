import { route } from "@/lib/server/api";
import { setSchoolStatus } from "@/lib/server/school-status";

export const POST = route<{ schoolId: string }>(({ req, params, ip }) => setSchoolStatus(req, params.schoolId, "SUSPENDED", ip));
