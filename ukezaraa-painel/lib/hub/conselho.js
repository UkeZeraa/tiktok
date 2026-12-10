// Envia os episódios publicados no Instagram para o site dos seguidores (Conselho UkeZaraa).
// O site recebe em POST /api/webhooks/hub (contrato no HUB-INTEGRACAO.md do repositório ukezaraa-membros)
// e devolve a votação do site e o peso dela em cada episódio.
// Configure na Vercel do Hub: SITE_SYNC_URL (endereço do site) e SITE_SYNC_SECRET (o mesmo HUB_SYNC_SECRET do site).
import { db, dbReady } from "@/lib/db";
import { commentVotes, listVideos, videoMetrics } from "@/lib/hub/insta-dados";
import { putFixedOnce } from "@/lib/storage";

const env = (k) => (process.env[k] || "").trim();

export function conselhoUrl() {
  const raw = env("SITE_SYNC_URL").replace(/\/+$/, "");
  if (!raw) return "";
  return /\/api\/webhooks\/hub$/.test(raw) ? raw : `${raw}/api/webhooks/hub`;
}
export const conselhoReady = () => Boolean(conselhoUrl()) && env("SITE_SYNC_SECRET").length >= 32;

function missing() {
  const faltam = [];
  if (!conselhoUrl()) faltam.push("SITE_SYNC_URL");
  if (env("SITE_SYNC_SECRET").length < 32) faltam.push("SITE_SYNC_SECRET (32+ caracteres, igual ao HUB_SYNC_SECRET do site)");
  return `Falta configurar na Vercel do Hub: ${faltam.join(" e ")}.`;
}

// Opções A/B escritas na legenda: "A) Descer", "🅰️ Descer", "A = descer", "comenta A pra descer ou B pra fugir".
export function pollFromCaption(caption) {
  const text = String(caption || "").replace(/🅰\uFE0F?/gu, "A) ").replace(/🅱\uFE0F?/gu, "B) ");
  const pick = (letter) => {
    const line = text.match(new RegExp(`(?:^|\\n)\\s*[\\-•*]?\\s*${letter}\\s*[)\\-:=.–]\\s*(.{2,80})`, "i"));
    return line ? line[1].trim() : null;
  };
  let a = pick("A");
  let b = pick("B");
  if (!a || !b) {
    const inline = text.match(/\bA\s*(?:pra|para|=|:|\)|-|–)\s*(.{2,60}?)\s*(?:,|ou|\||\/)\s*B\s*(?:pra|para|=|:|\)|-|–)\s*([^\n.!?]{2,60})/i);
    if (inline) { a = inline[1].trim(); b = inline[2].trim(); }
  }
  if (!a || !b) return null;
  const strip = (s) => s.replace(/[\s.!?,;]+$/, "").slice(0, 80);
  return [strip(a), strip(b)];
}

// Opções da enquete do post da agenda do Hub (quando ele foi agendado aqui com enquete).
async function hubPolls() {
  const out = {};
  if (!dbReady()) return out;
  const { data } = await db().from("posts").select("platforms,results").in("status", ["done", "partial"]).order("scheduled_at", { ascending: false }).limit(300);
  for (const p of data || []) {
    for (const [k, r] of Object.entries(p.results || {})) {
      const poll = p.platforms?.[k]?.poll;
      if (r?.media_id && poll?.options?.length >= 2) out[r.media_id] = poll.options.slice(0, 2);
    }
  }
  return out;
}

async function stableCover(id, url) {
  if (!url) return null;
  try {
    const copy = await putFixedOnce(`conselho/capas/${id}.jpg`, async () => {
      const r = await fetch(url);
      return r.ok ? Buffer.from(await r.arrayBuffer()) : null;
    }, "image/jpeg");
    return copy || url;
  } catch {
    return url;
  }
}

async function allVideos(limit) {
  const out = [];
  let after;
  do {
    const page = await listVideos({ limit: Math.min(50, limit - out.length), after });
    out.push(...page.itens);
    after = page.proximo;
  } while (after && out.length < limit);
  return out;
}

/**
 * Monta e envia os episódios.
 * limite: quantos posts mais recentes (até 200). historia: id da história no site (ex.: "fome-herdada").
 * comVotos: lê os comentários A/B dos posts que têm enquete (mais lento).
 */
export async function syncConselho({ limite = 200, historia = env("SITE_STORY_ID") || null, comVotos = true } = {}) {
  if (!conselhoReady()) throw new Error(missing());
  const limit = Math.max(1, Math.min(200, Number(limite) || 200));
  const [videos, metrics, polls] = await Promise.all([
    allVideos(limit),
    videoMetrics({ limit: Math.min(50, limit) }).catch(() => ({ itens: [] })),
    hubPolls().catch(() => ({})),
  ]);
  const metricById = Object.fromEntries((metrics.itens || []).map((m) => [m.id, m]));
  const agora = new Date().toISOString();

  const payload = [];
  for (const v of videos.filter((x) => x.tipo === "reel" || x.tipo === "video")) {
    const m = metricById[v.id];
    const firstLine = v.legenda.split("\n").find((l) => l.trim()) || "";
    const item = {
      id: v.id,
      rede: "instagram",
      link: v.link,
      titulo: (v.hub?.titulo || firstLine).slice(0, 200) || null,
      legenda: v.legenda.slice(0, 2200) || null,
      capa: await stableCover(v.id, v.capa),
      publicado_em: v.publicado_em,
      metricas: {
        visualizacoes: m?.views ?? undefined,
        curtidas: m?.curtidas ?? v.curtidas ?? undefined,
        comentarios: m?.comentarios ?? v.comentarios ?? undefined,
        compartilhamentos: m?.compartilhamentos ?? undefined,
        salvos: m?.salvamentos ?? undefined,
        alcance: m?.alcance ?? undefined,
        atualizado_em: agora,
      },
    };
    if (historia) item.historia = historia;
    const opts = polls[v.id] || pollFromCaption(v.legenda);
    if (opts && comVotos) {
      const votos = await commentVotes(v.id).catch(() => null);
      item.enquete = {
        pergunta: (v.legenda.split("\n").map((l) => l.trim()).find((l) => l.endsWith("?")) || firstLine).slice(0, 160) || "Qual caminho?",
        opcoes: [
          { chave: "A", texto: opts[0], votos: votos?.totais?.A ?? 0 },
          { chave: "B", texto: opts[1], votos: votos?.totais?.B ?? 0 },
        ],
      };
    }
    payload.push(item);
  }

  // Envia em lotes de 50, do mais antigo para o mais novo (o mais novo com enquete abre a votação).
  payload.reverse();
  const resumo = { enviados: payload.length, novos: 0, votacoes_criadas: 0, erros: [], episodios: [] };
  for (let i = 0; i < payload.length; i += 50) {
    const r = await fetch(conselhoUrl(), {
      method: "POST",
      headers: { Authorization: `Bearer ${env("SITE_SYNC_SECRET")}`, "Content-Type": "application/json" },
      body: JSON.stringify({ videos: payload.slice(i, i + 50) }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.ok === false) throw new Error(`O site respondeu ${r.status}: ${j.erro || "erro"}`);
    resumo.novos += j.novos || 0;
    resumo.votacoes_criadas += j.votacoes_criadas || 0;
    resumo.erros.push(...(j.erros || []));
    for (const v of j.videos || []) {
      resumo.episodios.push({ id: v.id, pagina: v.pagina, votacao: v.votacao ? { status: v.votacao.status, lider: v.votacao.lider, vencedor: v.votacao.vencedor, peso_site: v.votacao.peso_site } : null });
    }
  }
  return resumo;
}

// Decisões das últimas votações do site (peso do site e resultado combinado).
export async function conselhoDecisoes(limite = 20) {
  if (!conselhoReady()) throw new Error(missing());
  const r = await fetch(`${conselhoUrl()}?limite=${Math.min(50, Number(limite) || 20)}`, { headers: { Authorization: `Bearer ${env("SITE_SYNC_SECRET")}` } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`O site respondeu ${r.status}: ${j.erro || "erro"}`);
  return j.decisoes || [];
}
