// Small helpers for route handlers.

import { NextResponse } from "next/server";
import { currentUser, type UserPublic } from "./auth";

export function ok(data: any, init?: number) {
  return NextResponse.json(data, { status: init || 200 });
}
export function bad(msg: string, status = 400) {
  return NextResponse.json({ error: msg }, { status });
}

export interface AuthCtx {
  userId: string;
  user: UserPublic;
}

/** Guard for app routes. Returns a 401 response when there is no signed-in account. */
export async function requireUser(): Promise<AuthCtx | NextResponse> {
  const user = await currentUser();
  if (!user) return bad("sign in to use chromed", 401);
  return { userId: user.id, user };
}

export function isResponse(x: unknown): x is NextResponse {
  return x instanceof NextResponse;
}

export async function body<T = any>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    return {} as T;
  }
}
