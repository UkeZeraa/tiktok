import { NextResponse } from "next/server";
import { siteAuth, denied, fail } from "@/lib/hub/site-key";
import { videoMetrics } from "@/lib/hub/insta-dados";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET /api/site/metricas?limit=20 · métricas (Insights) dos últimos posts + números do perfil
export async function GET(request) {
  if (!(await siteAuth(request))) return denied();
  try { return NextResponse.json(await videoMetrics({ limit: Number(new URL(request.url).searchParams.get("limit")) || 20 })); }
  catch (e) { return fail(e); }
}
