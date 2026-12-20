import { ok, bad, body, requireUser, isResponse } from "@/lib/api";
import { getAutoApprove, setAutoApprove } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  const a = await requireUser();
  if (isResponse(a)) return a;
  return ok({ autoApprove: await getAutoApprove(a.userId) });
}

export async function PATCH(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const b = await body<{ autoApprove?: { email?: boolean; repo?: boolean } }>(req);
  if (!b.autoApprove || typeof b.autoApprove !== "object") return bad("missing autoApprove");
  const autoApprove = await setAutoApprove(a.userId, {
    email: b.autoApprove.email === undefined ? undefined : Boolean(b.autoApprove.email),
    repo: b.autoApprove.repo === undefined ? undefined : Boolean(b.autoApprove.repo),
  });
  return ok({ autoApprove });
}
