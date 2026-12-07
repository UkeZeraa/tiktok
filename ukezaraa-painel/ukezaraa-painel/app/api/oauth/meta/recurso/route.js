import { NextResponse } from "next/server";
import { site, mcpUrl, CORS } from "@/lib/hub/oauth";

export const dynamic = "force-dynamic";

// Descoberta (RFC 9728): diz ao Claude onde fica o login do Hub.
export function GET() {
  return NextResponse.json({
    resource: mcpUrl(),
    authorization_servers: [site()],
    scopes_supported: ["hub"],
    bearer_methods_supported: ["header"],
    resource_name: "UkeZaraa Hub",
  }, { headers: { "Access-Control-Allow-Origin": "*" } });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
