import { NextResponse } from "next/server";
import { site, CORS } from "@/lib/hub/oauth";

export const dynamic = "force-dynamic";

// Metadados do servidor de autorização (RFC 8414).
export function GET() {
  const s = site();
  return NextResponse.json({
    issuer: s,
    authorization_endpoint: `${s}/oauth/autorizar`,
    token_endpoint: `${s}/api/oauth/token`,
    registration_endpoint: `${s}/api/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["hub"],
  }, { headers: { "Access-Control-Allow-Origin": "*" } });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
