import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { conselhoDecisoes, conselhoReady, syncConselho } from "@/lib/hub/conselho";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// GET: está configurado? + últimas decisões do site. POST: envia os episódios do Instagram para o site.
export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Entre como admin." }, { status: 401 });
  if (!conselhoReady()) return NextResponse.json({ configurado: false, decisoes: [] });
  try { return NextResponse.json({ configurado: true, decisoes: await conselhoDecisoes(20) }); }
  catch (e) { return NextResponse.json({ configurado: true, error: e.message }, { status: 502 }); }
}

export async function POST(request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Entre como admin." }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  try { return NextResponse.json(await syncConselho({ limite: body.limite, historia: body.historia || undefined })); }
  catch (e) { return NextResponse.json({ error: e.message }, { status: /Falta configurar/.test(e.message) ? 400 : 502 }); }
}
