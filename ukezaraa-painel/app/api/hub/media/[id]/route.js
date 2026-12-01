import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { deleteMedia } from "@/lib/hub/media";

export async function DELETE(_r, { params }) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Entre com a senha do estúdio." }, { status: 401 });
  const { id } = await params;
  try { return NextResponse.json({ ok: await deleteMedia(id) }); } catch (e) { return NextResponse.json({ error: e.message }, { status: 500 }); }
}
