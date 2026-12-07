// Servidor MCP do UkeZaraa Hub (Streamable HTTP, sem sessão, respostas em JSON).
// Adicione no Claude: Configurações > Conectores > Adicionar conector personalizado > https://SEU-SITE/api/mcp
import { NextResponse } from "next/server";
import { checkBearer, resourceMetadataUrl, CORS } from "@/lib/hub/oauth";
import { dbReady } from "@/lib/db";
import { TOOLS, callTool } from "@/lib/hub/tools";
import { PostError } from "@/lib/hub/posts";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const INSTRUCTIONS =
  "Central de postagens do UkeZaraa (Instagram, TikTok e YouTube, várias contas por rede). " +
  "Fluxo: hub_listar_contas para pegar os ids; hub_listar_biblioteca (ou hub_importar_midia) para os arquivos; hub_agendar_post para marcar. " +
  "Horários sem fuso são de Brasília. Confirme com o usuário antes de excluir posts e pergunte a privacidade do TikTok em vez de escolher.";

function unauthorized() {
  return new NextResponse(JSON.stringify({ error: "unauthorized" }), {
    status: 401,
    headers: {
      "Content-Type": "application/json",
      ...CORS,
      "WWW-Authenticate": `Bearer resource_metadata="${resourceMetadataUrl()}", scope="hub"`,
    },
  });
}

const ok = (id, result) => ({ jsonrpc: "2.0", id, result });
const err = (id, code, message) => ({ jsonrpc: "2.0", id, error: { code, message } });

async function handle(msg) {
  const { id, method, params } = msg || {};
  const isNotification = id === undefined || id === null;
  if (!method) return err(id ?? null, -32600, "Pedido inválido.");
  if (isNotification) return null;

  switch (method) {
    case "initialize": {
      const v = VERSIONS.includes(params?.protocolVersion) ? params.protocolVersion : VERSIONS[1];
      return ok(id, {
        protocolVersion: v,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "ukezaraa-hub", title: "UkeZaraa Hub", version: "1.0.0" },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping":
      return ok(id, {});
    case "tools/list":
      return ok(id, { tools: TOOLS.map(({ name, title, description, inputSchema, annotations }) => ({ name, title, description, inputSchema, annotations })) });
    case "tools/call": {
      if (!dbReady()) return ok(id, { content: [{ type: "text", text: "O banco do Hub não está configurado na Vercel." }], isError: true });
      try {
        const out = await callTool(params?.name, params?.arguments);
        return ok(id, { content: [{ type: "text", text: JSON.stringify(out, null, 1) }], structuredContent: out });
      } catch (e) {
        const known = e instanceof PostError;
        if (!known) console.error("[mcp]", params?.name, e);
        const text = e.message?.includes("hub_accounts") || e.message?.includes("media")
          ? "O banco ainda não tem as tabelas do Hub. Rode supabase/hub.sql no Supabase."
          : e.message || "Erro.";
        return ok(id, { content: [{ type: "text", text }], isError: true });
      }
    }
    case "resources/list":
      return ok(id, { resources: [] });
    case "prompts/list":
      return ok(id, { prompts: [] });
    default:
      return err(id, -32601, `Método não suportado: ${method}`);
  }
}

export async function POST(request) {
  if (!checkBearer(request)) return unauthorized();
  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(err(null, -32700, "JSON inválido."), { status: 400 });
  }
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map(handle))).filter(Boolean);
    return out.length ? NextResponse.json(out, { headers: CORS }) : new NextResponse(null, { status: 202, headers: CORS });
  }
  const res = await handle(body);
  if (!res) return new NextResponse(null, { status: 202, headers: CORS });
  return NextResponse.json(res, { headers: CORS });
}

// Sem fluxo SSE do servidor: este MCP só responde a pedidos.
export async function GET(request) {
  if (!checkBearer(request)) return unauthorized();
  return new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
}

export async function DELETE() {
  return new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}
