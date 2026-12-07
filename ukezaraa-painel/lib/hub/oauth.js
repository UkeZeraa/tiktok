// OAuth 2.1 mínimo para o conector do Claude (registro dinâmico + PKCE S256), sem tabela no banco:
// cada client_id, código e token é um JSON assinado com HMAC (chave derivada de TOKEN_KEY).
// Para desconectar o Claude de todos os lugares, troque MCP_REVOKE na Vercel (qualquer texto novo).
import crypto from "node:crypto";

const b64 = (buf) => Buffer.from(buf).toString("base64url");

function key() {
  const k = process.env.TOKEN_KEY;
  if (!k || k.length < 24) throw new Error("Configure TOKEN_KEY na Vercel.");
  return crypto.createHash("sha256").update(`${k}:hub-mcp:${process.env.MCP_REVOKE || "1"}`).digest();
}

export function sign(obj) {
  const body = b64(JSON.stringify(obj));
  return `${body}.${b64(crypto.createHmac("sha256", key()).update(body).digest())}`;
}

export function verify(token, typ) {
  if (!token || typeof token !== "string") return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const want = b64(crypto.createHmac("sha256", key()).update(body).digest());
  const a = Buffer.from(sig), b = Buffer.from(want);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const obj = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (typ && obj.typ !== typ) return null;
    if (obj.exp && obj.exp < Math.floor(Date.now() / 1000)) return null;
    return obj;
  } catch {
    return null;
  }
}

export const now = () => Math.floor(Date.now() / 1000);
export const clientHash = (clientId) => crypto.createHash("sha256").update(String(clientId)).digest("base64url").slice(0, 22);

export function site() {
  return (process.env.SITE_URL || "").replace(/\/$/, "");
}
export const mcpUrl = () => `${site()}/api/mcp`;
export const resourceMetadataUrl = () => `${site()}/.well-known/oauth-protected-resource/api/mcp`;

// Só o Claude pode se registrar: callback do claude.ai e o retorno local do Claude Code.
const HOSTED = ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"];
function isLoopback(u) {
  try {
    const x = new URL(u);
    return x.protocol === "http:" && (x.hostname === "localhost" || x.hostname === "127.0.0.1");
  } catch {
    return false;
  }
}
// Aceita qualquer retorno https do claude.ai / claude.com (o caminho pode mudar) e o loopback do Claude Code.
function isClaude(u) {
  try {
    const x = new URL(u);
    return x.protocol === "https:" && ["claude.ai", "claude.com", "www.claude.ai", "www.claude.com"].includes(x.hostname);
  } catch {
    return false;
  }
}
export function redirectAllowed(u) {
  return HOSTED.includes(u) || isClaude(u) || isLoopback(u);
}

export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Mcp-Session-Id, Mcp-Protocol-Version",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
};

// Compara o redirect pedido com os registrados (loopback ignora a porta).
export function redirectMatches(registered, asked) {
  if (registered.includes(asked)) return true;
  if (!isLoopback(asked)) return false;
  const a = new URL(asked);
  return registered.some((r) => {
    if (!isLoopback(r)) return false;
    const x = new URL(r);
    const host = (h) => (h === "localhost" ? "loop" : h === "127.0.0.1" ? "loop" : h);
    return host(x.hostname) === host(a.hostname) && x.pathname === a.pathname;
  });
}

export function pkceOk(verifier, challenge) {
  if (!verifier || !challenge) return false;
  return b64(crypto.createHash("sha256").update(verifier).digest()) === challenge;
}

export function issueTokens(cid) {
  return issueTokensFor(clientHash(cid));
}

export function issueTokensFor(c) {
  return {
    access_token: sign({ typ: "at", c, exp: now() + 3600 }),
    token_type: "Bearer",
    expires_in: 3600,
    refresh_token: sign({ typ: "rt", c, exp: now() + 90 * 86400, j: b64(crypto.randomBytes(8)) }),
    scope: "hub",
  };
}

// Autoriza a chamada ao /api/mcp: token do OAuth ou o token fixo opcional HUB_MCP_TOKEN.
export function checkBearer(request) {
  const h = request.headers.get("authorization") || "";
  const t = h.replace(/^Bearer\s+/i, "").trim();
  if (!t) return false;
  const fixed = process.env.HUB_MCP_TOKEN;
  if (fixed && fixed.length >= 24 && t.length === fixed.length && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(fixed))) return true;
  return Boolean(verify(t, "at"));
}
