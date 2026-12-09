import { NextResponse } from "next/server";
import { siteAuth, denied, fail } from "@/lib/hub/site-key";
import { listVideos } from "@/lib/hub/insta-dados";

export const dynamic = "force-dynamic";

// GET /api/site/videos?limit=30&after=CURSOR · posts do Instagram (mais recentes primeiro)
export async function GET(request) {
  if (!(await siteAuth(request))) return denied();
  const u = new URL(request.url).searchParams;
  try { return NextResponse.json(await listVideos({ limit: Number(u.get("limit")) || 30, after: u.get("after") || undefined })); }
  catch (e) { return fail(e); }
}
