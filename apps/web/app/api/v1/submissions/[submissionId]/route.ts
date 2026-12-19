import { route } from "@/lib/server/api";
import { readSubmission } from "@/lib/server/domain/submission-access";

/** GET /api/v1/submissions/:submissionId — own submission (student view) or full detail (owning teacher). */
export const GET = route<{ submissionId: string }>(async ({ params }) => readSubmission(params.submissionId));
