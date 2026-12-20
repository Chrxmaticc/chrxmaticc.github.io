import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** OAuth callback is retired. Send people back to the GitHub panel. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  return NextResponse.redirect(new URL("/app?github=pat_required", url.origin));
}
