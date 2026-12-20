// App settings stored in the shared settings collection.

import { getSetting, setSetting } from "./store";

export interface AutoApprove {
  /** Send email at once without an approval step. */
  email: boolean;
  /** Commit files and open issues at once without an approval step. */
  repo: boolean;
}

export const DEFAULT_AUTO_APPROVE: AutoApprove = { email: false, repo: false };

export async function getAutoApprove(): Promise<AutoApprove> {
  const v = await getSetting<Partial<AutoApprove> | null>("autoApprove", null);
  return { email: Boolean(v?.email), repo: Boolean(v?.repo) };
}

export async function setAutoApprove(patch: Partial<AutoApprove>): Promise<AutoApprove> {
  const cur = await getAutoApprove();
  const next: AutoApprove = {
    email: patch.email === undefined ? cur.email : Boolean(patch.email),
    repo: patch.repo === undefined ? cur.repo : Boolean(patch.repo),
  };
  await setSetting("autoApprove", next);
  return next;
}
