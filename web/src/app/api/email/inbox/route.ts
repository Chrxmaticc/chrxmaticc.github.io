import { ok, requireUser, isResponse } from "@/lib/api";
import { recentEmail } from "@/lib/email";

export const dynamic = "force-dynamic";

export async function GET() {
  const a = await requireUser();
  if (isResponse(a)) return a;
  return ok({ emails: await recentEmail(20) });
}
