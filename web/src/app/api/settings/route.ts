import { ok, bad, body, requireUser, isResponse } from "@/lib/api";
import {
  getAppearance,
  getAutoApprove,
  getProfile,
  setAppearance,
  setAutoApprove,
  setProfile,
  type Appearance,
  type Profile,
} from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const [autoApprove, profile, appearance] = await Promise.all([
    getAutoApprove(a.userId),
    getProfile(a.userId),
    getAppearance(a.userId),
  ]);
  return ok({ autoApprove, profile, appearance });
}

export async function PATCH(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const b = await body<{
    autoApprove?: { email?: boolean; repo?: boolean };
    profile?: Partial<Profile>;
    appearance?: Partial<Appearance>;
  }>(req);
  const hasAuto = Boolean(b.autoApprove && typeof b.autoApprove === "object");
  const hasProfile = Boolean(b.profile && typeof b.profile === "object");
  const hasAppearance = Boolean(b.appearance && typeof b.appearance === "object");
  if (!hasAuto && !hasProfile && !hasAppearance) return bad("nothing to save");

  if (hasAuto) {
    await setAutoApprove(a.userId, {
      email: b.autoApprove!.email === undefined ? undefined : Boolean(b.autoApprove!.email),
      repo: b.autoApprove!.repo === undefined ? undefined : Boolean(b.autoApprove!.repo),
    });
  }
  if (hasProfile) {
    await setProfile(a.userId, {
      callUser: b.profile!.callUser === undefined ? undefined : String(b.profile!.callUser),
      aiName: b.profile!.aiName === undefined ? undefined : String(b.profile!.aiName),
    });
  }
  if (hasAppearance) {
    await setAppearance(a.userId, {
      theme: b.appearance!.theme === undefined ? undefined : b.appearance!.theme,
      layout: b.appearance!.layout === undefined ? undefined : b.appearance!.layout,
    });
  }

  const [autoApprove, profile, appearance] = await Promise.all([
    getAutoApprove(a.userId),
    getProfile(a.userId),
    getAppearance(a.userId),
  ]);
  return ok({ autoApprove, profile, appearance });
}
