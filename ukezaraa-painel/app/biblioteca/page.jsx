"use client";
import { useEffect, useRef, useState } from "react";
import { uploadFile as uploadPresigned } from "@/lib/upload";

const TYPES = "video/mp4,video/quicktime,image/jpeg,image/png,image/webp";
const mb = (n) => (n ? `${(n / 1024 / 1024).toFixed(1)} MB` : "");

// mede largura e altura no navegador antes de guardar
function dims(file) {
  return new Promise((res) => {
    const url = URL.createObjectURL(file);
    if (file.type.startsWith("image/")) {
      const i = new Image(); i.onload = () => { res({ width: i.naturalWidth, height: i.naturalHeight }); URL.revokeObjectURL(url); }; i.onerror = () => res({}); i.src = url;
    } else {
      const v = document.createElement("video"); v.preload = "metadata";
      v.onloadedmetadata = () => { res({ width: v.videoWidth, height: v.videoHeight }); URL.revokeObjectURL(url); }; v.onerror = () => res({}); v.src = url;
    }
  });
}

export default function Biblioteca() {
  const [items, setItems] = useState(null);
  const [filter, setFilter] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState(null);
  const [link, setLink] = useState("");
  const input = useRef(null);

  const load = () => fetch(`/api/hub/media${filter ? `?kind=${filter}` : ""}`).then((r) => r.json()).then((d) => {
    if (d.error) setMsg({ err: true, text: d.error.includes("media") ? "Rode o arquivo supabase/hub.sql no Supabase." : d.error });
    setItems(d.media || []);
  }).catch(() => setItems([]));
  useEffect(() => { load(); }, [filter]);

  async function upload(files) {
    setMsg(null);
    for (const [i, f] of [...files].entries()) {
      try {
        setBusy(`Enviando ${i + 1} de ${files.length}: ${f.name}`);
        const d = await dims(f);
        const safe = f.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const b = await uploadPresigned(`biblioteca/${Date.now()}-${safe}`, f, {
          access: "public", handleUploadUrl: "/api/blob", multipart: f.size > 20 * 1024 * 1024,
          onUploadProgress: (e) => setBusy(`Enviando ${i + 1} de ${files.length}: ${f.name} · ${Math.round(e.percentage)}%`),
        });
        const r = await fetch("/api/hub/media", { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ url: b.url, name: f.name.replace(/\.[a-z0-9]+$/i, ""), kind: f.type.startsWith("video/") ? "video" : "image", size: f.size, ...d }) });
        const j = await r.json(); if (!r.ok) throw new Error(j.error);
      } catch (e) { setMsg({ err: true, text: `${f.name}: ${e.message}` }); }
    }
    setBusy(""); load();
  }

  async function importLink() {
    setBusy("Baixando do link…"); setMsg(null);
    try {
      const r = await fetch("/api/hub/media", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ import_url: link }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error);
      setLink(""); load();
    } catch (e) { setMsg({ err: true, text: e.message }); }
    setBusy("");
  }

  async function remove(m) {
    if (!confirm(`Apagar "${m.name}" da Biblioteca? Posts já agendados com este arquivo vão falhar.`)) return;
    await fetch(`/api/hub/media/${m.id}`, { method: "DELETE" }); load();
  }

  return (
    <div className="studio">
      <header className="studio-head">
        <div>
          <h1>Biblioteca</h1>
          <p className="hint">Vídeos e imagens guardados para usar nos posts, aqui ou pelo Claude. Ficam guardados até você apagar.</p>
        </div>
        <div className="head-actions">
          <a href="/conexoes" className="btn ghost small">Conexões</a>
          <a href="/agenda" className="btn small">Agenda</a>
        </div>
      </header>

      <div className="lib-tools panel">
        <div className={`drop small-drop ${busy ? "off" : ""}`} onClick={() => !busy && input.current?.click()}
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!busy) upload(e.dataTransfer.files); }}>
          <input ref={input} type="file" accept={TYPES} multiple hidden onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
          <div className="drop-empty small"><strong>Arraste arquivos aqui</strong><span>ou clique · vídeos MP4/MOV e imagens JPG/PNG · vários de uma vez</span></div>
        </div>
        <div className="lib-side">
          <label className="field small">Ou guarde a partir de um link (https)</label>
          <div className="copy-row">
            <input className="text slim" placeholder="https://…/imagem.jpg" value={link} onChange={(e) => setLink(e.target.value)} disabled={!!busy} />
            <button className="btn ghost small" disabled={!link || !!busy} onClick={importLink}>Guardar</button>
          </div>
          <div className="seg">
            {[["", "Tudo"], ["video", "Vídeos"], ["image", "Imagens"]].map(([k, l]) => (
              <button key={k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>{l}</button>
            ))}
          </div>
          <p className="hint small">O armazenamento do plano grátis da Vercel tem 1 GB. Apague o que não for usar mais.</p>
        </div>
      </div>

      {busy && <div className="notice info">{busy}</div>}
      {msg && <div className={`notice ${msg.err ? "err" : "ok"}`}>{msg.text}</div>}

      {items === null ? <p className="hint">Carregando…</p> : !items.length ? <p className="hint">Nada guardado ainda.</p> : (
        <div className="lib-grid">
          {items.map((m) => (
            <figure key={m.id} className="lib-item">
              {m.kind === "video" ? <video src={m.url} muted playsInline preload="metadata" controls /> : <img src={m.url} alt={m.name} loading="lazy" />}
              <figcaption>
                <strong title={m.name}>{m.name}</strong>
                <span>{m.kind === "video" ? "Vídeo" : "Imagem"}{m.width ? ` · ${m.width}×${m.height}` : ""}{m.size ? ` · ${mb(m.size)}` : ""}</span>
                <button className="link danger" onClick={() => remove(m)}>Apagar</button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
}
