// Armazenamento de arquivos: Cloudflare R2 (10 GB grátis) quando configurado, senão o Vercel Blob (1 GB).
// Para usar o R2, configure na Vercel: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET e R2_PUBLIC_URL.
// Arquivos antigos que ainda estão no Blob continuam funcionando e são apagados no lugar certo.
import { AwsClient } from "aws4fetch";
import { del as blobDel, put as blobPut } from "@vercel/blob";

const env = (k) => (process.env[k] || "").trim();

export function r2Ready() {
  return ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET", "R2_PUBLIC_URL"].every((k) => env(k));
}

export const storageMode = () => (r2Ready() ? "r2" : "blob");

const publicBase = () => env("R2_PUBLIC_URL").replace(/\/$/, "");
// R2_ENDPOINT é opcional (outro serviço compatível com S3, ou testes).
const endpoint = () => `${(env("R2_ENDPOINT") || `https://${env("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com`).replace(/\/$/, "")}/${env("R2_BUCKET")}`;
let client;
function r2() {
  client ||= new AwsClient({ accessKeyId: env("R2_ACCESS_KEY_ID"), secretAccessKey: env("R2_SECRET_ACCESS_KEY"), service: "s3", region: "auto" });
  return client;
}

const encodeKey = (key) => key.split("/").map(encodeURIComponent).join("/");

export function isBlobUrl(url) {
  try { return new URL(url).hostname.endsWith(".blob.vercel-storage.com"); } catch { return false; }
}
export function isR2Url(url) {
  const base = publicBase();
  return Boolean(base) && typeof url === "string" && url.startsWith(`${base}/`);
}
export const isOurFile = (url) => isBlobUrl(url) || isR2Url(url);

// Nome único: pasta/123456-nome.ext (sem espaços nem acentos)
export function makeKey(pathname) {
  const clean = String(pathname || "arquivo").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-zA-Z0-9/._-]/g, "_").replace(/^\/+/, "");
  const i = clean.lastIndexOf(".");
  const rnd = Math.random().toString(36).slice(2, 8);
  return i > clean.lastIndexOf("/") ? `${clean.slice(0, i)}-${rnd}${clean.slice(i)}` : `${clean}-${rnd}`;
}

// Link assinado para o navegador enviar o arquivo direto ao R2 (vale 1 hora).
export async function presignUpload(key) {
  const url = new URL(`${endpoint()}/${encodeKey(key)}`);
  url.searchParams.set("X-Amz-Expires", "3600");
  const signed = await r2().sign(new Request(url, { method: "PUT" }), { aws: { signQuery: true } });
  return { uploadUrl: signed.url, publicUrl: `${publicBase()}/${encodeKey(key)}` };
}

// Guarda um arquivo enviado pelo servidor (ex.: "guardar a partir de link").
export async function putFile(pathname, body, contentType) {
  if (!r2Ready()) {
    const b = await blobPut(pathname, body, { access: "public", contentType, addRandomSuffix: true });
    return b.url;
  }
  const key = makeKey(pathname);
  const r = await r2().fetch(`${endpoint()}/${encodeKey(key)}`, { method: "PUT", body, headers: { "Content-Type": contentType } });
  if (!r.ok) throw new Error(`O R2 recusou o arquivo (${r.status}).`);
  return `${publicBase()}/${encodeKey(key)}`;
}

// Apaga um ou vários arquivos, cada um no seu lugar (R2 ou Blob).
export async function removeFiles(urls) {
  const list = (Array.isArray(urls) ? urls : [urls]).filter(Boolean);
  const blobs = list.filter(isBlobUrl);
  const r2s = list.filter(isR2Url);
  const jobs = [];
  if (blobs.length) jobs.push(blobDel(blobs).catch(() => {}));
  if (r2s.length && r2Ready()) {
    for (const u of r2s) {
      const key = u.slice(publicBase().length + 1);
      jobs.push(r2().fetch(`${endpoint()}/${key}`, { method: "DELETE" }).catch(() => {}));
    }
  }
  await Promise.all(jobs);
}

// Arquivo com nome fixo no R2 (ex.: capas do Instagram copiadas para não expirarem).
// Se já existe, só devolve o link. Sem R2 configurado, devolve null.
export async function putFixedOnce(key, getBody, contentType) {
  if (!r2Ready()) return null;
  const url = `${publicBase()}/${encodeKey(key)}`;
  const head = await r2().fetch(`${endpoint()}/${encodeKey(key)}`, { method: "HEAD" }).catch(() => null);
  if (head?.ok) return url;
  const body = await getBody();
  if (!body) return null;
  const r = await r2().fetch(`${endpoint()}/${encodeKey(key)}`, { method: "PUT", body, headers: { "Content-Type": contentType } });
  if (!r.ok) throw new Error(`O R2 recusou o arquivo (${r.status}).`);
  return url;
}
