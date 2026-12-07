import { NextResponse } from "next/server";
import { verify, pkceOk, clientHash, issueTokens, issueTokensFor, CORS } from "@/lib/hub/oauth";

export const dynamic = "force-dynamic";
const bad = (error, error_description, status = 400) =>
  NextResponse.json({ error, error_description }, { status, headers: { "Cache-Control": "no-store", ...CORS } });

// Troca do código (com PKCE) e renovação. Aceita application/x-www-form-urlencoded (e JSON).
export async function POST(request) {
  const type = request.headers.get("content-type") || "";
  let p;
  if (type.includes("application/json")) p = await request.json().catch(() => ({}));
  else p = Object.fromEntries(new URLSearchParams(await request.text()));

  if (p.grant_type === "authorization_code") {
    const code = verify(p.code, "code");
    if (!code) return bad("invalid_grant", "Código inválido ou vencido.");
    if (!p.client_id || clientHash(p.client_id) !== code.c) return bad("invalid_grant", "Código de outro cliente.");
    if (p.redirect_uri && p.redirect_uri !== code.ru) return bad("invalid_grant", "redirect_uri diferente.");
    if (!pkceOk(p.code_verifier, code.cc)) return bad("invalid_grant", "PKCE não confere.");
    if (!verify(p.client_id, "client")) return bad("invalid_client", "Cliente inválido.", 401);
    return NextResponse.json(issueTokens(p.client_id), { headers: { "Cache-Control": "no-store", ...CORS } });
  }

  if (p.grant_type === "refresh_token") {
    const rt = verify(p.refresh_token, "rt");
    if (!rt) return bad("invalid_grant", "Acesso vencido. Conecte de novo.");
    if (p.client_id && clientHash(p.client_id) !== rt.c) return bad("invalid_grant", "Token de outro cliente.");
    const t = issueTokensFor(rt.c); // novo par (o refresh muda a cada renovação)
    return NextResponse.json(t, { headers: { "Cache-Control": "no-store", ...CORS } });
  }

  return bad("unsupported_grant_type", "Use authorization_code ou refresh_token.");
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
