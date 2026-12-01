import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { listMedia, registerMedia, importMedia } from "@/lib/hub/media";

export const dynamic = "force-dynamic";
export const maxDuration = 120;
const deny = () => NextResponse.json({ error: "Entre com a senha do estúdio." }, { status: 401 });

export async function GET(request) {
  if (!(await isAdmin())) return deny();
  try { return NextResponse.json({ media: await listMedia({ kind: new URL(request.url).searchParams.get("kind") || undefined }) }); }
  catch (e) { return NextResponse.json({ error: e.message }, { status: 500 }); }
}

// { url, name, kind, size, width, height } depois do envio pelo navegador, ou { import_url, name } para baixar de um link.
export async function POST(request) {
  if (!(await isAdmin())) return deny();
  const b = await request.json().catch(() => ({}));
  try {
    const item = b.import_url ? await importMedia(b.import_url, b.name) : await registerMedia(b);
    return NextResponse.json({ media: item });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 400 });
  }
}
