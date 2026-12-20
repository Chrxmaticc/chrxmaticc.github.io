import { bad, requireUser, isResponse } from "@/lib/api";

export const dynamic = "force-dynamic";

/** GitHub OAuth sign-in is off. Only fine-grained personal access tokens are accepted. */
export async function GET() {
  const a = await requireUser();
  if (isResponse(a)) return a;
  return bad("GitHub sign-in is off. Add a fine-grained personal access token (github_pat_...) in the GitHub panel.", 410);
}
