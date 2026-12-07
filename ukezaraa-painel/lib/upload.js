"use client";
// Envio de arquivos pelo navegador: direto ao Cloudflare R2 quando ativo, senão ao Vercel Blob.
// Mesma forma de chamar do uploadPresigned do Blob: uploadFile(caminho, arquivo, { onUploadProgress, multipart }).
import { uploadPresigned } from "@vercel/blob/client";

let mode;
async function getMode() {
  if (!mode) mode = await fetch("/api/storage").then((r) => r.json()).then((d) => d.mode).catch(() => "blob");
  return mode;
}

function putWithProgress(url, file, onProgress) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    x.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.({ loaded: e.loaded, total: e.total, percentage: (e.loaded / e.total) * 100 });
    x.onload = () => (x.status >= 200 && x.status < 300 ? resolve() : reject(new Error(`O envio ao R2 falhou (${x.status}). Confira o CORS do bucket.`)));
    x.onerror = () => reject(new Error("O envio ao R2 falhou. Confira o CORS do bucket."));
    x.send(file);
  });
}

export async function uploadFile(pathname, file, opts = {}) {
  if ((await getMode()) !== "r2") {
    return uploadPresigned(pathname, file, { access: "public", handleUploadUrl: "/api/blob", ...opts });
  }
  const r = await fetch("/api/storage", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ pathname, contentType: file.type, size: file.size }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Não consegui preparar o envio.");
  await putWithProgress(d.uploadUrl, file, opts.onUploadProgress);
  return { url: d.publicUrl, pathname };
}
