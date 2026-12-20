import { ok, bad, guard, body } from "@/lib/api";
import { getAutoApprove, setAutoApprove } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  const g = await guard();
  if (g) return g;
  return ok({ autoApprove: await getAutoApprove() });
}

export async function PATCH(req: Request) {
  const g = await guard();
  if (g) return g;
  const b = await body<{ autoApprove?: { email?: boolean; repo?: boolean } }>(req);
  if (!b.autoApprove || typeof b.autoApprove !== "object") return bad("missing autoApprove");
  const autoApprove = await setAutoApprove({
    email: b.autoApprove.email === undefined ? undefined : Boolean(b.autoApprove.email),
    repo: b.autoApprove.repo === undefined ? undefined : Boolean(b.autoApprove.repo),
  });
  return ok({ autoApprove });
}
