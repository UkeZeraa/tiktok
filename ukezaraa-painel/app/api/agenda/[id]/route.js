import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { updatePost, deletePost, PostError } from "@/lib/hub/posts";

export const dynamic = "force-dynamic";
const deny = () => NextResponse.json({ error: "Entre com a senha do estúdio." }, { status: 401 });
const fail = (e) => NextResponse.json({ error: e.message }, { status: e instanceof PostError ? 409 : 500 });

// Editar: data/hora, textos, tags ou cancelar/reativar.
export async function PATCH(request, { params }) {
  if (!(await isAdmin())) return deny();
  const { id } = await params;
  try { return NextResponse.json({ post: await updatePost(id, await request.json()) }); } catch (e) { return fail(e); }
}

// Excluir: apaga o post e os arquivos (menos os da Biblioteca).
export async function DELETE(_request, { params }) {
  if (!(await isAdmin())) return deny();
  const { id } = await params;
  try { await deletePost(id); return NextResponse.json({ ok: true }); } catch (e) { return fail(e); }
}
