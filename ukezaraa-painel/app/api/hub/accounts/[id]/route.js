import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { updateHubMeta, deleteHubAccount } from "@/lib/hub/accounts";

const deny = () => NextResponse.json({ error: "Entre com a senha do estúdio." }, { status: 401 });

// Apelido, cor ou "conta padrão".
export async function PATCH(request, { params }) {
  if (!(await isAdmin())) return deny();
  const { id } = await params;
  try { return NextResponse.json({ account: await updateHubMeta(id, await request.json()) }); }
  catch (e) { return NextResponse.json({ error: e.message }, { status: 400 }); }
}

// Remove a conta do Hub (os posts agendados para ela vão falhar até você reconectar).
export async function DELETE(_r, { params }) {
  if (!(await isAdmin())) return deny();
  const { id } = await params;
  try { return NextResponse.json({ ok: await deleteHubAccount(id) }); } catch (e) { return NextResponse.json({ error: e.message }, { status: 500 }); }
}
