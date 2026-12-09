import { NextResponse } from "next/server";
import { siteAuth, denied, fail } from "@/lib/hub/site-key";
import { commentVotes } from "@/lib/hub/insta-dados";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// GET /api/site/votos?media=ID[&opcoes=AB] · votos "A"/"B" nos comentários, um por @
export async function GET(request) {
  if (!(await siteAuth(request))) return denied();
  const u = new URL(request.url).searchParams;
  const media = u.get("media");
  if (!/^\d+$/.test(media || "")) return NextResponse.json({ error: "Informe media (id do post no Instagram)." }, { status: 400 });
  const opcoes = (u.get("opcoes") || "AB").toUpperCase().replace(/[^A-D]/g, "").split("");
  try { return NextResponse.json(await commentVotes(media, { options: opcoes.length >= 2 ? opcoes : ["A", "B"] })); }
  catch (e) { return fail(e); }
}
