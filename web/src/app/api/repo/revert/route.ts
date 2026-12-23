import { ok, bad, body, requireUser, isResponse } from "@/lib/api";
import { col, get, update, insert } from "@/lib/store";
import * as ghApi from "@/lib/github";

export const dynamic = "force-dynamic";

/** One-click revert of an auto-approved repo edit: commits the old content back (or deletes a new file). */
export async function POST(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const uid = a.userId;
  const { id } = await body<{ id?: string }>(req);
  if (!id) return bad("missing id");
  const activity = col(uid, "activity");
  const item: any = await get(activity, String(id));
  const m = item?.meta || {};
  if (!item || !m.repo || !m.path || typeof m.before !== "string") return bad("nothing to revert for that edit", 404);
  if (m.reverted) return bad("that edit was already reverted", 409);
  const token = await ghApi.getToken(uid);
  if (!token) return bad("github is not connected");
  const short = String(m.commit || "").slice(0, 7);
  try {
    let r: { commit?: string; url?: string; path?: string };
    if (m.existed && m.before) {
      r = await ghApi.writeFile(String(m.repo), String(m.path), String(m.before), `revert: restore ${m.path} before ${short}`, String(m.branch || ""), token.accessToken, true);
    } else {
      // The edit created the file: reverting means removing it.
      r = await ghApi.deleteFile(String(m.repo), String(m.path), `revert: remove ${m.path} (new file from ${short})`, String(m.branch || ""), token.accessToken);
    }
    await update(activity, String(id), { meta: { ...m, reverted: true, revertCommit: r.commit || "" } });
    await insert(activity, { bot: item.bot, kind: "repo", text: `reverted ${m.path} in ${m.repo}`, meta: { ...r, repo: m.repo, path: m.path, branch: m.branch || "" } });
    return ok({ reverted: true, commit: r.commit, url: r.url, path: m.path });
  } catch (e: any) {
    return bad(String(e?.message || "revert failed"), 500);
  }
}
