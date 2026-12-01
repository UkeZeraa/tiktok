// Biblioteca de mídia: arquivos guardados no Blob para usar em posts (pelo site ou pelo Claude).
import { put, del } from "@vercel/blob";
import { db } from "@/lib/db";
import { isOurBlob } from "@/lib/auth";

const MAX_IMPORT = 200 * 1024 * 1024;
const KIND = (type) => (type?.startsWith("video/") ? "video" : type?.startsWith("image/") ? "image" : null);

export async function listMedia({ kind, limit = 100 } = {}) {
  let q = db().from("media").select("*").order("created_at", { ascending: false }).limit(limit);
  if (kind) q = q.eq("kind", kind);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return data || [];
}

export async function getMedia(ids) {
  const list = Array.isArray(ids) ? ids : [ids];
  const { data, error } = await db().from("media").select("*").in("id", list);
  if (error) throw new Error(error.message);
  // mantém a ordem pedida
  return list.map((id) => (data || []).find((m) => m.id === id)).filter(Boolean);
}

export async function registerMedia({ url, name, kind, size, width, height, notes }) {
  if (!isOurBlob(url)) throw new Error("Arquivo inválido.");
  if (!["video", "image"].includes(kind)) throw new Error("Tipo inválido.");
  const { data, error } = await db().from("media").insert({
    url, name: name ? String(name).slice(0, 120) : null, kind, size: size || null,
    width: width || null, height: height || null, notes: notes ? String(notes).slice(0, 500) : null,
  }).select("*").single();
  if (error) throw new Error(error.message);
  return data;
}

// Baixa um arquivo público (https) e guarda na Biblioteca.
export async function importMedia(sourceUrl, name) {
  let u;
  try { u = new URL(sourceUrl); } catch { throw new Error("Link inválido."); }
  if (u.protocol !== "https:") throw new Error("Use um link https.");
  if (/^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(u.hostname) || u.hostname.endsWith(".internal")) throw new Error("Link não permitido.");
  const r = await fetch(u, { redirect: "follow" });
  if (!r.ok) throw new Error(`Não consegui baixar o arquivo (${r.status}).`);
  const type = (r.headers.get("content-type") || "").split(";")[0].trim();
  const kind = KIND(type);
  if (!kind) throw new Error(`Esse link não é imagem nem vídeo (${type || "tipo desconhecido"}).`);
  const len = Number(r.headers.get("content-length") || 0);
  if (len > MAX_IMPORT) throw new Error("Arquivo grande demais (máximo 200 MB).");
  const buf = Buffer.from(await r.arrayBuffer());
  if (buf.length > MAX_IMPORT) throw new Error("Arquivo grande demais (máximo 200 MB).");
  const ext = type.split("/")[1]?.replace("quicktime", "mov").replace("jpeg", "jpg") || "bin";
  const safe = String(name || u.pathname.split("/").pop() || "arquivo").replace(/\.[a-z0-9]+$/i, "").replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 60) || "arquivo";
  const blob = await put(`biblioteca/${safe}.${ext}`, buf, { access: "public", contentType: type, addRandomSuffix: true });
  return registerMedia({ url: blob.url, name: name || safe, kind, size: buf.length });
}

export async function deleteMedia(id) {
  const { data, error } = await db().from("media").delete().eq("id", id).select("url").maybeSingle();
  if (error) throw new Error(error.message);
  if (data?.url) await del(data.url).catch(() => {});
  return Boolean(data);
}
