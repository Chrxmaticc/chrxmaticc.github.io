import { bad, guard } from "@/lib/api";

export const dynamic = "force-dynamic";

/** GitHub OAuth sign-in is off. Only fine-grained personal access tokens are accepted. */
export async function GET() {
  const g = await guard();
  if (g) return g;
  return bad("GitHub sign-in is off. Add a fine-grained personal access token (github_pat_...) in the GitHub panel.", 410);
}
