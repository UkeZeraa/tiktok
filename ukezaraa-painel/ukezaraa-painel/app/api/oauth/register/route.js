import { NextResponse } from "next/server";
import { sign, redirectAllowed, now, CORS } from "@/lib/hub/oauth";

export const dynamic = "force-dynamic";

// Registro dinâmico de cliente (RFC 7591). Só aceita os endereços de retorno do Claude.
export async function POST(request) {
  const b = await request.json().catch(() => null);
  const uris = Array.isArray(b?.redirect_uris) ? b.redirect_uris.map(String) : [];
  if (!uris.length || !uris.every(redirectAllowed)) {
    console.warn("[oauth/register] recusado", JSON.stringify(uris));
    return NextResponse.json({ error: "invalid_redirect_uri", error_description: "Este Hub só aceita o Claude como cliente." }, { status: 400 });
  }
  const name = String(b.client_name || "Claude").slice(0, 60);
  const client_id = sign({ typ: "client", ru: uris, n: name, iat: now() });
  return NextResponse.json({
    client_id,
    client_id_issued_at: now(),
    client_name: name,
    redirect_uris: uris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  }, { status: 201, headers: CORS });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
