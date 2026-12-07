import { NextResponse } from "next/server";
import { anySession } from "@/lib/auth";
import { storageMode, makeKey, presignUpload } from "@/lib/storage";

export const dynamic = "force-dynamic";
const TYPES = ["video/mp4", "video/quicktime", "image/jpeg", "image/png", "image/webp"];
const MAX = 1024 * 1024 * 1024;

// GET: qual armazenamento está ativo ("r2" ou "blob").
export async function GET() {
  return NextResponse.json({ mode: storageMode() });
}

// POST { pathname, contentType, size }: link assinado para enviar direto ao R2.
export async function POST(request) {
  if (!(await anySession())) return NextResponse.json({ error: "Entre com a senha do estúdio antes de enviar arquivos." }, { status: 401 });
  if (storageMode() !== "r2") return NextResponse.json({ error: "R2 não configurado." }, { status: 400 });
  const b = await request.json().catch(() => ({}));
  if (!TYPES.includes(b.contentType)) return NextResponse.json({ error: "Tipo de arquivo não aceito (use MP4, MOV, JPG, PNG ou WEBP)." }, { status: 400 });
  if (Number(b.size) > MAX) return NextResponse.json({ error: "Arquivo maior que 1 GB." }, { status: 400 });
  try {
    return NextResponse.json(await presignUpload(makeKey(b.pathname)));
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
