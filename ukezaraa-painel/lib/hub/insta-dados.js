// Dados do Instagram para o site dos seguidores (Conselho UkeZaraa) e para o Claude:
// vídeos publicados, votos por comentário ("A" ou "B", um por @), códigos de vínculo de @ e métricas (Insights).
// Comentários pedem a permissão instagram_manage_comments; métricas pedem instagram_manage_insights.
import { graph } from "@/lib/instagram";
import { getDefaultAccount, getHubAccount } from "@/lib/hub/accounts";
import { db, dbReady } from "@/lib/db";

const cache = new Map();
async function cached(key, ttlMs, fn) {
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  const value = await fn();
  cache.set(key, { value, until: Date.now() + ttlMs });
  return value;
}

async function account(accountId) {
  const a = accountId ? await getHubAccount(accountId) : await getDefaultAccount("instagram");
  if (!a || a.platform !== "instagram") throw new Error("Nenhuma conta do Instagram conectada no Hub.");
  return a;
}

async function g(path, token, params = {}) {
  const r = await graph(path, { token, params });
  if (!r.ok) {
    const msg = r.json?.error?.message || "Erro do Instagram.";
    const e = new Error(/permission|permiss/i.test(msg) ? `Falta permissão no app da Meta: ${msg}` : msg);
    e.code = r.json?.error?.code;
    throw e;
  }
  return r.json;
}

// ---------------------------------------------------------------- vídeos
const MEDIA_FIELDS = "id,caption,media_type,media_product_type,permalink,thumbnail_url,media_url,timestamp,like_count,comments_count";

export async function listVideos({ limit = 30, after, accountId } = {}) {
  const a = await account(accountId);
  return cached(`videos:${a.id}:${limit}:${after || ""}`, 60_000, async () => {
    const j = await g(`/${a.ig_id}/media`, a.token, { fields: MEDIA_FIELDS, limit: String(Math.min(limit, 50)), ...(after ? { after } : {}) });
    // Liga cada mídia ao post da agenda do Hub (título, parte, enquete), quando existir.
    const hubPosts = {};
    if (dbReady()) {
      const { data } = await db().from("posts").select("id,title,description,platforms,results,scheduled_at").in("status", ["done", "partial"]).order("scheduled_at", { ascending: false }).limit(300);
      for (const p of data || []) for (const r of Object.values(p.results || {})) if (r?.media_id) hubPosts[r.media_id] = p;
    }
    const items = (j.data || []).map((m) => {
      const p = hubPosts[m.id];
      return {
        id: m.id,
        tipo: m.media_product_type === "REELS" ? "reel" : m.media_type === "CAROUSEL_ALBUM" ? "carrossel" : m.media_type === "VIDEO" ? "video" : "imagem",
        legenda: m.caption || "",
        link: m.permalink,
        capa: m.thumbnail_url || m.media_url || null,
        video: m.media_type === "VIDEO" ? m.media_url || null : null,
        publicado_em: m.timestamp,
        curtidas: m.like_count ?? null,
        comentarios: m.comments_count ?? null,
        hub: p ? { post_id: p.id, titulo: p.title || null } : null,
      };
    });
    return { conta: a.username || a.label, itens: items, proximo: j.paging?.cursors?.after && j.paging?.next ? j.paging.cursors.after : null };
  });
}

// ---------------------------------------------------------------- comentários
async function allComments(mediaId, token, max = 2000) {
  const out = [];
  let after;
  do {
    const j = await g(`/${mediaId}/comments`, token, { fields: "id,text,username,timestamp", limit: "50", ...(after ? { after } : {}) });
    out.push(...(j.data || []));
    after = j.paging?.next ? j.paging?.cursors?.after : null;
  } while (after && out.length < max);
  return out;
}

// "A", "a", "Opção A", "letra B!", "B 🔥" contam; "Ah que legal" não.
export function parseChoice(text, options = ["A", "B"]) {
  const t = String(text || "").trim().normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();
  const m = t.match(/^(?:OPCAO|OPC|LETRA|VOTO|VOU DE|ESCOLHO)?\s*[:\-]?\s*([A-Z])(?![A-Z0-9])/);
  if (!m) return null;
  return options.includes(m[1]) ? m[1] : null;
}

// Votos por comentário: um por @ (vale o último comentário com A/B).
export async function commentVotes(mediaId, { accountId, options = ["A", "B"] } = {}) {
  const a = await account(accountId);
  return cached(`votos:${mediaId}:${options.join("")}`, 60_000, async () => {
    const list = await allComments(mediaId, a.token);
    const byUser = new Map();
    for (const c of list) {
      const choice = parseChoice(c.text, options);
      if (!choice || !c.username) continue;
      const prev = byUser.get(c.username);
      if (!prev || new Date(c.timestamp) > new Date(prev.em)) byUser.set(c.username, { username: c.username, escolha: choice, em: c.timestamp });
    }
    const votos = [...byUser.values()].sort((x, y) => new Date(x.em) - new Date(y.em));
    const totais = Object.fromEntries(options.map((o) => [o, votos.filter((v) => v.escolha === o).length]));
    return { media_id: mediaId, comentarios_lidos: list.length, votos, totais };
  });
}

// Procura quem comentou um código de vínculo (ex.: "UKZ-4F7K") nos últimos posts.
export async function findCode(code, { accountId, posts = 8 } = {}) {
  const clean = String(code || "").trim().toUpperCase();
  if (!/^[A-Z0-9-]{4,20}$/.test(clean)) throw new Error("Código inválido.");
  const a = await account(accountId);
  const media = await g(`/${a.ig_id}/media`, a.token, { fields: "id,timestamp", limit: String(posts) });
  const found = new Map();
  for (const m of media.data || []) {
    for (const c of await allComments(m.id, a.token, 1000)) {
      if (String(c.text || "").toUpperCase().includes(clean) && c.username) found.set(c.username, { username: c.username, media_id: m.id, em: c.timestamp });
    }
  }
  return { codigo: clean, encontrado_por: [...found.values()] };
}

// ---------------------------------------------------------------- métricas (Insights)
const REEL_METRICS = ["views", "reach", "likes", "comments", "shares", "saved", "total_interactions", "ig_reels_avg_watch_time", "ig_reels_video_view_total_time"];
const FEED_METRICS = ["views", "reach", "likes", "comments", "shares", "saved", "total_interactions"];

async function mediaInsights(m, token) {
  const wanted = m.media_product_type === "REELS" ? REEL_METRICS : FEED_METRICS;
  const read = async (metrics) => {
    const j = await g(`/${m.id}/insights`, token, { metric: metrics.join(",") });
    return Object.fromEntries((j.data || []).map((d) => [d.name, d.values?.[0]?.value ?? d.total_value?.value ?? null]));
  };
  try {
    return await read(wanted);
  } catch (e) {
    if (/permiss/i.test(e.message)) throw e;
    // alguma métrica não vale para este tipo de mídia: lê uma por uma
    const out = {};
    for (const k of wanted) { try { Object.assign(out, await read([k])); } catch {} }
    return out;
  }
}

export async function videoMetrics({ limit = 20, accountId } = {}) {
  const a = await account(accountId);
  return cached(`metricas:${a.id}:${limit}`, 10 * 60_000, async () => {
    const [perfil, media] = await Promise.all([
      g(`/${a.ig_id}`, a.token, { fields: "username,followers_count,follows_count,media_count" }),
      g(`/${a.ig_id}/media`, a.token, { fields: "id,caption,media_type,media_product_type,permalink,thumbnail_url,timestamp,like_count,comments_count", limit: String(Math.min(limit, 50)) }),
    ]);
    const itens = [];
    for (const m of media.data || []) {
      const ins = await mediaInsights(m, a.token);
      const views = ins.views ?? null;
      const media_assistida = ins.ig_reels_avg_watch_time != null ? Math.round(ins.ig_reels_avg_watch_time / 100) / 10 : null; // ms -> s
      itens.push({
        id: m.id, link: m.permalink, capa: m.thumbnail_url || null, publicado_em: m.timestamp,
        titulo: (m.caption || "").split("\n")[0].slice(0, 90),
        tipo: m.media_product_type === "REELS" ? "reel" : "post",
        views, alcance: ins.reach ?? null, curtidas: ins.likes ?? m.like_count ?? null, comentarios: ins.comments ?? m.comments_count ?? null,
        compartilhamentos: ins.shares ?? null, salvamentos: ins.saved ?? null, interacoes: ins.total_interactions ?? null,
        media_assistida_s: media_assistida,
        taxa_engajamento: views ? Math.round(((ins.total_interactions ?? 0) / views) * 1000) / 10 : null,
      });
    }
    return {
      perfil: { username: perfil.username, seguidores: perfil.followers_count, seguindo: perfil.follows_count, posts: perfil.media_count },
      atualizado_em: new Date().toISOString(),
      itens,
    };
  });
}
