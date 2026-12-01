import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { isAdmin } from "@/lib/admin";
import { sign, verify, redirectMatches, clientHash, now } from "@/lib/hub/oauth";

export const dynamic = "force-dynamic";

// O dono do Hub (logado com a senha) aprova o Claude: gera o código e devolve para onde voltar.
export async function POST(request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Entre com a senha do estúdio." }, { status: 401 });
  const b = await request.json().catch(() => ({}));
  const client = verify(b.client_id, "client");
  if (!client) return NextResponse.json({ error: "Cliente inválido. Remova e adicione o conector de novo no Claude." }, { status: 400 });
  if (!b.redirect_uri || !redirectMatches(client.ru, b.redirect_uri)) return NextResponse.json({ error: "Endereço de retorno não autorizado." }, { status: 400 });
  if (!b.code_challenge || (b.code_challenge_method && b.code_challenge_method !== "S256")) return NextResponse.json({ error: "PKCE S256 obrigatório." }, { status: 400 });

  const back = new URL(b.redirect_uri);
  if (b.deny) {
    back.searchParams.set("error", "access_denied");
  } else {
    const code = sign({ typ: "code", c: clientHash(b.client_id), ru: b.redirect_uri, cc: b.code_challenge, exp: now() + 300, j: crypto.randomBytes(6).toString("base64url") });
    back.searchParams.set("code", code);
  }
  if (b.state) back.searchParams.set("state", b.state);
  return NextResponse.json({ redirect: back.toString() });
}
