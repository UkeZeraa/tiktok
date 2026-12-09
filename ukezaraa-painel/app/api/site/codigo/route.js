import { NextResponse } from "next/server";
import { siteAuth, denied, fail } from "@/lib/hub/site-key";
import { findCode } from "@/lib/hub/insta-dados";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET /api/site/codigo?code=UKZ-4F7K · quem comentou o código de vínculo nos últimos posts
export async function GET(request) {
  if (!(await siteAuth(request))) return denied();
  try { return NextResponse.json(await findCode(new URL(request.url).searchParams.get("code"))); }
  catch (e) { return fail(e); }
}
