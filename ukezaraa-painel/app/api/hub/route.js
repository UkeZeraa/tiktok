import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { postPolls } from "@/lib/hub/posts";

export const dynamic = "force-dynamic";

// Resultado da enquete da legenda de um post publicado: /api/hub/votacao?post=<id>
export async function GET(request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Entre com a senha do estúdio." }, { status: 401 });
  const id = new URL(request.url).searchParams.get("post");
  if (!id) return NextResponse.json({ error: "Informe o post." }, { status: 400 });
  try { return NextResponse.json({ enquetes: await postPolls(id) }); }
  catch (e) { return NextResponse.json({ error: e.message }, { status: 400 }); }
}
