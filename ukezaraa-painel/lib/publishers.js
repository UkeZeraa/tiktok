// Publicação feita pelo servidor (sem navegador), usada pelos agendamentos.
import { getDefaultAccount, getHubAccount, updateHubSecret, accountName } from "@/lib/hub/accounts";
import { pollParams, pollFailed } from "@/lib/hub/poll";
import { GRAPH } from "@/lib/instagram";
import { postYouTubeComment } from "@/lib/youtube";

const MB = 1024 * 1024;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function head(url) {
  const h = await fetch(url, { method: "HEAD" });
  const size = Number(h.headers.get("content-length") || 0);
  if (!h.ok || !size) throw new Error("O vídeo agendado não foi encontrado no armazenamento.");
  return { size, type: h.headers.get("content-type") || "video/mp4" };
}

export function buildCaption(post) {
  const tags = (post.tags || []).map((t) => `#${t}`).join(" ");
  return [String(post.description || "").trim(), tags].filter(Boolean).join("\n\n").slice(0, 2200);
}

/* ---------------- TikTok ---------------- */

// Conta escolhida no post (ou a padrão da rede).
export async function resolveAccount(platform, accountId) {
  const acc = accountId ? await getHubAccount(accountId) : await getDefaultAccount(platform);
  if (!acc) throw new Error(`${platform === "youtube" ? "YouTube" : platform === "tiktok" ? "TikTok" : "Instagram"}: conta não encontrada. Conecte em Conexões.`);
  if (acc.platform !== platform) throw new Error("A conta escolhida é de outra rede.");
  return acc;
}

export async function tiktokToken(account) {
  const acc = account || (await resolveAccount("tiktok"));
  if (acc.expires_at && acc.expires_at - Date.now() > 5 * 60 * 1000) return acc.access_token;
  if (!acc.refresh_token) throw new Error("O acesso ao TikTok expirou. Reconecte em Conexões.");
  const r = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_key: process.env.TIKTOK_CLIENT_KEY,
      client_secret: process.env.TIKTOK_CLIENT_SECRET,
      grant_type: "refresh_token",
      refresh_token: acc.refresh_token,
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (!d.access_token) throw new Error("Não consegui renovar o acesso ao TikTok. Reconecte em Conexões.");
  const { id, platform, external_id, label, nickname, color, picture, is_default, created_at, updated_at, ...secret } = acc;
  await updateHubSecret(id, {
    ...secret,
    access_token: d.access_token,
    refresh_token: d.refresh_token || acc.refresh_token,
    expires_at: Date.now() + (d.expires_in || 86400) * 1000,
  });
  return d.access_token;
}

async function tt(path, token, body) {
  const r = await fetch(`https://open.tiktokapis.com/v2${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8" },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || (j.error && j.error.code !== "ok")) throw new Error(j.error?.message || `Erro do TikTok (${r.status}).`);
  return j.data;
}

export async function publishTikTok(post, o = {}, acc) {
  if (!post.video_url) throw new Error("O TikTok aqui só publica vídeo.");
  const token = await tiktokToken(acc);
  const creator = await tt("/post/publish/creator_info/query/", token, {});
  if (!creator.privacy_level_options?.includes(o.privacy_level)) {
    throw new Error("A privacidade escolhida não está disponível agora para esta conta do TikTok.");
  }
  const { size, type } = await head(post.video_url);
  const chunk = size <= 64 * MB ? size : 10 * MB;
  const total = size <= 64 * MB ? 1 : Math.floor(size / chunk);

  const post_info = {
    title: buildCaption(post),
    privacy_level: o.privacy_level,
    disable_comment: !o.allow_comment,
    disable_duet: !o.allow_duet,
    disable_stitch: !o.allow_stitch,
    brand_content_toggle: Boolean(o.branded),
    brand_organic_toggle: Boolean(o.your_brand),
  };
  if (o.cover_ms > 0) post_info.video_cover_timestamp_ms = Math.round(o.cover_ms);
  if (post.ai) post_info.is_aigc = true;

  const init = await tt("/post/publish/video/init/", token, {
    post_info,
    source_info: { source: "FILE_UPLOAD", video_size: size, chunk_size: chunk, total_chunk_count: total },
  });

  for (let i = 0; i < total; i++) {
    const start = i * chunk;
    const end = i === total - 1 ? size - 1 : start + chunk - 1;
    const bytes = Buffer.from(await (await fetch(post.video_url, { headers: { Range: `bytes=${start}-${end}` } })).arrayBuffer());
    const up = await fetch(init.upload_url, {
      method: "PUT",
      headers: { "Content-Type": type, "Content-Length": String(bytes.length), "Content-Range": `bytes ${start}-${end}/${size}` },
      body: bytes,
    });
    if (!up.ok) throw new Error(`Falha ao enviar a parte ${i + 1} de ${total} ao TikTok.`);
  }

  for (let i = 0; i < 30; i++) {
    await sleep(5000);
    const st = await tt("/post/publish/status/fetch/", token, { publish_id: init.publish_id });
    if (st.status === "PUBLISH_COMPLETE") return { state: "ok", msg: "Publicado" };
    if (st.status === "FAILED") throw new Error(`O TikTok recusou: ${st.fail_reason || "motivo não informado"}`);
  }
  return { state: "warn", msg: "Enviado. O TikTok ainda está processando." };
}

/* ---------------- Instagram ---------------- */

async function graph(path, token, params = {}, method = "GET") {
  const url = new URL(`${GRAPH}${path}`);
  const body = new URLSearchParams({ ...params, access_token: token });
  const r = method === "GET"
    ? await fetch(`${url}?${body}`)
    : await fetch(url, { method, body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error?.message || `Erro do Instagram (${r.status}).`);
  return j;
}

// Espera o Instagram terminar de processar um container.
async function waitContainer(id, token, label = "o post") {
  for (let i = 0; i < 50; i++) {
    await sleep(i === 0 ? 2000 : 4000);
    const st = await graph(`/${id}`, token, { fields: "status_code,status" });
    if (st.status_code === "FINISHED") return;
    if (st.status_code === "ERROR" || st.status_code === "EXPIRED") throw new Error(`O Instagram recusou ${label}: ${st.status || st.status_code}`);
  }
  throw new Error(`O Instagram demorou demais para processar ${label}.`);
}

async function finishInstagram(post, acc, creationId, o = {}, container = {}) {
  const pub = await graph(`/${acc.ig_id}/media_publish`, acc.token, { creation_id: creationId }, "POST");
  const m = await graph(`/${pub.id}`, acc.token, { fields: "permalink" }).catch(() => ({}));
  const notes = [];
  if (o.poll) notes.push(pollFailed(container) || pollFailed(pub) ? "A enquete não foi criada pelo Instagram" : "Enquete na legenda ativa");
  if (post.comment) {
    try { await graph(`/${pub.id}/comments`, acc.token, { message: post.comment }, "POST"); notes.push("Comentário publicado: fixe pelo app."); }
    catch (e) { notes.push(`Comentário não publicado: ${e.message}`); }
  }
  return { state: "ok", msg: [`Publicado em ${accountName(acc)}`, ...notes].join(". "), link: m.permalink, media_id: pub.id };
}

// Foto única ou carrossel (até 10 itens, imagens e vídeos misturados).
async function publishInstagramImages(post, acc, o = {}) {
  const items = post.media.slice(0, 10);
  const caption = buildCaption(post);
  const poll = o.poll ? pollParams(o.poll) : {};
  if (o.poll && !post.description?.trim()) throw new Error("Enquete precisa de legenda: a legenda é a pergunta.");
  if (items.length === 1) {
    const it = items[0];
    const params = { ...(it.kind === "video" ? { media_type: "REELS", video_url: it.url, caption } : { image_url: it.url, caption }), ...poll };
    if (post.ai) params.is_ai_generated = "true";
    const c = await graph(`/${acc.ig_id}/media`, acc.token, params, "POST");
    await waitContainer(c.id, acc.token);
    return finishInstagram(post, acc, c.id, o, c);
  }
  const children = [];
  for (const [i, it] of items.entries()) {
    const params = { is_carousel_item: "true", ...(it.kind === "video" ? { media_type: "VIDEO", video_url: it.url } : { image_url: it.url }) };
    const c = await graph(`/${acc.ig_id}/media`, acc.token, params, "POST");
    if (it.kind === "video") await waitContainer(c.id, acc.token, `o vídeo ${i + 1} do carrossel`);
    children.push(c.id);
  }
  const params = { media_type: "CAROUSEL", children: children.join(","), caption, ...poll };
  if (post.ai) params.is_ai_generated = "true";
  const car = await graph(`/${acc.ig_id}/media`, acc.token, params, "POST");
  await waitContainer(car.id, acc.token, "o carrossel");
  return finishInstagram(post, acc, car.id, o, car);
}

export async function publishInstagram(post, o = {}, acc) {
  if (post.media?.length) return publishInstagramImages(post, acc, o);
  if (o.poll && !post.description?.trim()) throw new Error("Enquete precisa de legenda: a legenda é a pergunta.");
  const params = {
    media_type: "REELS",
    video_url: post.video_url,
    caption: buildCaption(post),
    share_to_feed: o.share_to_feed === false ? "false" : "true",
    ...(o.poll ? pollParams(o.poll) : {}),
  };
  if (post.ai) params.is_ai_generated = "true";
  if (post.cover_url) params.cover_url = post.cover_url;

  const c = await graph(`/${acc.ig_id}/media`, acc.token, params, "POST");
  await waitContainer(c.id, acc.token);
  return finishInstagram(post, acc, c.id, o, c);
}

/* ---------------- YouTube ---------------- */

async function youtubeToken(acc) {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      refresh_token: acc.refresh_token,
      grant_type: "refresh_token",
    }),
  });
  const d = await r.json().catch(() => ({}));
  if (!d.access_token) throw new Error("O acesso ao YouTube expirou. Reconecte em Conexões.");
  return d.access_token;
}

export async function publishYouTube(post, o = {}, acc) {
  if (!post.video_url) throw new Error("O YouTube só publica vídeo.");
  const token = await youtubeToken(acc);
  const { size, type } = await head(post.video_url);
  let title = String(post.title || "").trim() || "Novo episódio";
  if (o.short && !/#shorts/i.test(title)) title = `${title} #Shorts`;

  const init = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Length": String(size),
      "X-Upload-Content-Type": type,
    },
    body: JSON.stringify({
      snippet: { title: title.slice(0, 100), description: buildCaption(post).slice(0, 5000), tags: (post.tags || []).slice(0, 30), categoryId: "24" },
      status: {
        privacyStatus: ["public", "unlisted", "private"].includes(o.privacy) ? o.privacy : "public",
        selfDeclaredMadeForKids: false,
        containsSyntheticMedia: Boolean(post.ai),
      },
    }),
  });
  const session = init.headers.get("location");
  if (!init.ok || !session) {
    const e = await init.json().catch(() => ({}));
    throw new Error(e.error?.message || `O YouTube recusou o envio (${init.status}).`);
  }
  const video = await fetch(post.video_url);
  const up = await fetch(session, { method: "PUT", headers: { "Content-Type": type, "Content-Length": String(size) }, body: video.body, duplex: "half" });
  const d = await up.json().catch(() => ({}));
  if (!up.ok || !d.id) throw new Error(d.error?.message || `Falha no envio ao YouTube (${up.status}).`);

  const notes = [];
  if (d.status?.privacyStatus === "private" && o.privacy !== "private") notes.push("Saiu privado: falta a auditoria da API do Google.");
  if (post.cover_url) {
    try {
      const img = await fetch(post.cover_url);
      const bytes = Buffer.from(await img.arrayBuffer());
      const t = await fetch(`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${d.id}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": img.headers.get("content-type") || "image/jpeg" },
        body: bytes,
      });
      if (!t.ok) notes.push("Capa não aplicada (o canal precisa estar verificado).");
    } catch {
      notes.push("Capa não aplicada.");
    }
  }
  let commented = "";
  if (post.comment) {
    try { await postYouTubeComment(token, d.id, post.comment); commented = " Comentário publicado: fixe pelo app."; }
    catch (e) { notes.push(`Comentário não publicado (${e.message}).`); }
  }
  return { state: notes.length ? "warn" : "ok", msg: (notes.join(" ") || `Publicado em ${accountName(acc)}.`) + commented, link: `https://youtu.be/${d.id}` };
}

/* ---------------- Story do Instagram ---------------- */

export async function publishInstagramStory(post, o = {}, acc) {
  const src = post.video_url || post.media?.[0]?.url;
  const kind = o.kind || post.media?.[0]?.kind || "image";
  if (!src) throw new Error("Story sem arquivo.");
  const params = { media_type: "STORIES" };
  if (kind === "video") params.video_url = src; else params.image_url = src;
  const c = await graph(`/${acc.ig_id}/media`, acc.token, params, "POST");
  for (let i = 0; i < 40; i++) {
    await sleep(i === 0 ? 2000 : 4000);
    const st = await graph(`/${c.id}`, acc.token, { fields: "status_code,status" });
    if (st.status_code === "FINISHED") {
      const pub = await graph(`/${acc.ig_id}/media_publish`, acc.token, { creation_id: c.id }, "POST");
      return { state: "ok", msg: `Story publicado em ${accountName(acc)} (fica 24 h no ar)`, media_id: pub.id };
    }
    if (st.status_code === "ERROR" || st.status_code === "EXPIRED") throw new Error(`O Instagram recusou o Story: ${st.status || st.status_code}`);
  }
  throw new Error("O Instagram demorou demais para processar o Story.");
}

export const PUBLISHERS = { tiktok: publishTikTok, instagram: publishInstagram, youtube: publishYouTube, instagram_story: publishInstagramStory };
