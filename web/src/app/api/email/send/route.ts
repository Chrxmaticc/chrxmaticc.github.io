import { ok, bad, body, requireUser, isResponse } from "@/lib/api";
import { sendEmail, emailStatus } from "@/lib/email";

export const dynamic = "force-dynamic";

export async function GET() {
  const a = await requireUser();
  if (isResponse(a)) return a;
  return ok(await emailStatus(a.userId));
}

export async function POST(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const b = await body<{ to?: string; subject?: string; text?: string }>(req);
  const to = String(b.to || "").trim();
  const subject = String(b.subject || "").trim();
  const text = String(b.text || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+([,\s]+[^\s@]+@[^\s@]+\.[^\s@]+)*$/.test(to)) return bad("bad email address");
  if (!subject || !text) return bad("subject and body required");
  try {
    const r = await sendEmail(a.userId, { to, subject, text });
    return ok({ ok: true, id: r.id });
  } catch (e: any) {
    return bad(e.message, 500);
  }
}
