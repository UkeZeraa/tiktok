// Regras dos posts da agenda, usadas pelo site e pelo conector do Claude.
import { removeFiles as del } from "@/lib/storage";
import { db } from "@/lib/db";
import { isOurBlob } from "@/lib/auth";
import { listHubAccounts, parseTarget, accountName, getHubAccount, getDefaultAccount } from "@/lib/hub/accounts";
import { cleanPoll, readPoll } from "@/lib/hub/poll";

export const KINDS = ["tiktok", "instagram", "youtube", "instagram_story"];

export class PostError extends Error {}

// Confere destinos ("instagram" ou "instagram:<id>") e o tipo de mídia de cada rede.
async function checkTargets(platforms, { hasVideo, media, description }) {
  const accounts = await listHubAccounts();
  const out = {};
  for (const [key, opts] of Object.entries(platforms || {})) {
    const t = parseTarget(key);
    if (!KINDS.includes(t.kind)) throw new PostError(`Destino desconhecido: ${key}.`);
    if (t.accountId) {
      const a = accounts.find((x) => x.id === t.accountId);
      if (!a) throw new PostError(`Conta não encontrada: ${t.accountId}.`);
      if (a.platform !== t.platform) throw new PostError(`A conta ${accountName(a)} não é do ${t.platform}.`);
    } else if (!accounts.some((x) => x.platform === t.platform)) {
      throw new PostError(`Nenhuma conta do ${t.platform} conectada.`);
    }
    if ((t.kind === "tiktok" || t.kind === "youtube") && !hasVideo) throw new PostError(`${t.kind === "tiktok" ? "TikTok" : "YouTube"} só recebe vídeo.`);
    if (t.kind === "instagram_story" && media.length > 1) throw new PostError("Story leva um arquivo só.");
    out[key] = opts && typeof opts === "object" ? { ...opts } : {};
    if (out[key].poll) {
      if (t.kind !== "instagram") throw new PostError("Enquete só existe no feed e nos Reels do Instagram (Stories e outras redes não aceitam).");
      try { out[key].poll = cleanPoll(out[key].poll); } catch (e) { throw new PostError(e.message); }
      if (out[key].poll && !String(description || "").trim()) throw new PostError("Enquete precisa de legenda: a legenda é a pergunta.");
      if (!out[key].poll) delete out[key].poll;
    }
  }
  if (!Object.keys(out).length) throw new PostError("Escolha pelo menos uma conta ou rede.");
  return out;
}

export async function createPost(b, source = "painel") {
  const when = new Date(b.scheduled_at || Date.now());
  if (isNaN(when)) throw new PostError("Data e hora inválidas.");
  const media = (b.media || []).slice(0, 10).map((m) => ({ url: m.url, kind: m.kind === "video" ? "video" : "image" }));
  if (b.video_url && !isOurBlob(b.video_url)) throw new PostError("Vídeo inválido.");
  if (b.cover_url && !isOurBlob(b.cover_url)) throw new PostError("Capa inválida.");
  if (media.some((m) => !isOurBlob(m.url))) throw new PostError("Arquivo da galeria inválido.");
  if (!b.video_url && !media.length) throw new PostError("O post precisa de um vídeo ou de imagens.");
  const platforms = await checkTargets(b.platforms, { hasVideo: Boolean(b.video_url), media, description: b.description });

  const { data, error } = await db().from("posts").insert({
    scheduled_at: when.toISOString(),
    title: String(b.title || "").slice(0, 100),
    description: String(b.description || "").slice(0, 2200),
    tags: (b.tags || []).map((t) => String(t).replace(/^#/, "")).slice(0, 30),
    ai: Boolean(b.ai),
    video_url: b.video_url || null,
    video_name: b.video_name || null,
    cover_url: b.cover_url || null,
    comment: b.comment ? String(b.comment).slice(0, 2000) : null,
    media,
    keep_files: Boolean(b.keep_files),
    source,
    platforms,
  }).select("*").single();
  if (error) throw new PostError(error.message);
  return data;
}

export async function listPosts({ from, to, status, limit = 500 } = {}) {
  let q = db().from("posts").select("*").order("scheduled_at", { ascending: true });
  if (from) q = q.gte("scheduled_at", new Date(from).toISOString());
  if (to) q = q.lte("scheduled_at", new Date(to).toISOString());
  if (status) q = q.eq("status", status);
  const { data, error } = await q.limit(limit);
  if (error) throw new PostError(error.message);
  return data || [];
}

export async function getPost(id) {
  const { data, error } = await db().from("posts").select("*").eq("id", id).maybeSingle();
  if (error) throw new PostError(error.message);
  return data;
}

export async function updatePost(id, b) {
  const patch = { updated_at: new Date().toISOString() };
  if (b.scheduled_at) {
    const d = new Date(b.scheduled_at);
    if (isNaN(d)) throw new PostError("Data inválida.");
    patch.scheduled_at = d.toISOString();
  }
  if (typeof b.title === "string") patch.title = b.title.slice(0, 100);
  if (typeof b.description === "string") patch.description = b.description.slice(0, 2200);
  if (Array.isArray(b.tags)) patch.tags = b.tags.map((t) => String(t).replace(/^#/, "")).slice(0, 30);
  if (typeof b.comment === "string") patch.comment = b.comment.slice(0, 2000) || null;
  if (b.status === "canceled" || b.status === "scheduled") patch.status = b.status;
  const { data, error } = await db().from("posts").update(patch).eq("id", id).neq("status", "running").select("*").maybeSingle();
  if (error) throw new PostError(error.message);
  if (!data) throw new PostError("Este post está sendo publicado agora ou não existe.");
  return data;
}

export async function deletePost(id) {
  const { data, error } = await db().from("posts").delete().eq("id", id).neq("status", "running").select("video_url,cover_url,media,keep_files").maybeSingle();
  if (error) throw new PostError(error.message);
  if (!data) throw new PostError("Este post está sendo publicado agora ou não existe.");
  if (!data.keep_files) await del([data.video_url, data.cover_url, ...(data.media || []).map((m) => m.url)].filter(Boolean)).catch(() => {});
  return true;
}

// Resultado das enquetes de um post já publicado (uma por conta do Instagram).
export async function postPolls(id) {
  const p = await getPost(id);
  if (!p) throw new PostError("Post não encontrado.");
  const out = [];
  for (const k of Object.keys(p.platforms || {})) {
    const t = parseTarget(k);
    if (t.kind !== "instagram" || !p.platforms[k]?.poll) continue;
    const r = p.results?.[k];
    if (r?.state !== "ok" || !r.media_id) { out.push({ conta: k, aviso: "Ainda não publicado: a votação começa quando o post sair." }); continue; }
    const acc = r.account ? await getHubAccount(r.account) : await getDefaultAccount("instagram");
    if (!acc) { out.push({ conta: k, aviso: "Conta removida do Hub." }); continue; }
    try {
      const opcoes = await readPoll(r.media_id, acc.token);
      out.push({ conta: accountName(acc), link: r.link, opcoes, vencedora: opcoes?.length ? [...opcoes].sort((a, b) => b.porcentagem - a.porcentagem)[0] : null });
    } catch (e) {
      out.push({ conta: accountName(acc), aviso: e.message });
    }
  }
  return out;
}
