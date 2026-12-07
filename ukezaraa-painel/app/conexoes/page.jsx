"use client";
import { useEffect, useState } from "react";

const PLATFORMS = [
  { id: "instagram", name: "Instagram", color: "#c13584", login: "/api/auth/instagram/login",
    add: "Na tela da Meta, marque todas as contas do Instagram que você quer usar. Todas entram de uma vez.",
    note: "Reels, fotos, carrosséis e Stories." },
  { id: "tiktok", name: "TikTok", color: "#ff2d6f", login: "/api/auth/login",
    add: "Para outra conta, saia do TikTok neste navegador antes. No Sandbox, a conta precisa estar na lista de usuários de teste do app.",
    note: "Sandbox: posts saem privados até a auditoria do TikTok." },
  { id: "youtube", name: "YouTube", color: "#ff3b30", login: "/api/auth/youtube/login",
    add: "Escolha a conta do Google (ou o canal de marca) do outro canal na tela do Google.",
    note: "Privado até o projeto do Google passar na auditoria da API." },
];
const COLORS = ["#3fe0ff", "#ff9a1f", "#c13584", "#7cf29a", "#b48cff", "#ff5c7a", "#ffd23a", "#3f7bff"];

async function call(path, method, body) {
  const r = await fetch(path, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Algo deu errado.");
  return d;
}

function Account({ a, brand, onChange, onRemove }) {
  const [nick, setNick] = useState(a.nickname || "");
  const [busy, setBusy] = useState(false);
  const [noPic, setNoPic] = useState(!a.picture);   // fotos do Instagram/TikTok vencem: mostra a inicial
  async function save(patch) {
    setBusy(true);
    try { onChange((await call(`/api/hub/accounts/${a.id}`, "PATCH", patch)).account, patch.is_default); } catch (e) { alert(e.message); }
    setBusy(false);
  }
  return (
    <div className="acc-row" style={{ "--acc": a.color || brand }}>
      {!noPic ? <img src={a.picture} alt="" onError={() => setNoPic(true)} /> : <span className="acc-avatar">{(a.nickname || a.label || "?").replace("@", "")[0]}</span>}
      <div className="acc-info">
        <strong>{a.label}</strong>
        <input className="text slim" placeholder="Apelido (ex.: Flux Deck)" value={nick} maxLength={40} disabled={busy}
          onChange={(e) => setNick(e.target.value)} onBlur={() => nick !== (a.nickname || "") && save({ nickname: nick })} />
        <div className="acc-colors">
          {COLORS.map((c) => (
            <button key={c} className={`swatch ${a.color === c ? "on" : ""}`} style={{ background: c }} aria-label={`Cor ${c}`} disabled={busy} onClick={() => save({ color: c })} />
          ))}
        </div>
      </div>
      <div className="acc-actions">
        {a.is_default ? <span className="badge ok">Padrão</span>
          : <button className="btn ghost small" disabled={busy} onClick={() => save({ is_default: true })}>Tornar padrão</button>}
        <button className="link danger" disabled={busy} onClick={() => onRemove(a)}>Remover</button>
      </div>
    </div>
  );
}

// Onde os arquivos ficam (Cloudflare R2 ou Vercel Blob) e limpeza do Blob.
function Armazenamento() {
  const [mode, setMode] = useState(null);
  const [prev, setPrev] = useState(null);
  const [falhos, setFalhos] = useState(false);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => { fetch("/api/storage").then((r) => r.json()).then((d) => setMode(d.mode)).catch(() => setMode("blob")); }, []);
  async function preview(f = falhos) {
    setBusy("ver"); setMsg("");
    const d = await fetch(`/api/storage/limpeza${f ? "?incluir_falhos=1" : ""}`).then((r) => r.json()).catch(() => ({ error: "Falha ao ler o Blob." }));
    setPrev(d); setBusy("");
  }
  async function clean() {
    if (!confirm(`Apagar ${prev.apagar.arquivos} arquivo(s) do Vercel Blob (${prev.apagar.mb} MB)? Não dá para desfazer.`)) return;
    setBusy("limpar");
    const d = await fetch("/api/storage/limpeza", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ incluir_falhos: falhos }) }).then((r) => r.json()).catch(() => ({ error: "Falha." }));
    setMsg(d.error ? d.error : `Pronto: ${d.apagados.arquivos} arquivo(s) apagados, ${d.apagados.mb} MB liberados.`);
    setBusy(""); preview();
  }
  return (
    <div className="panel conn on" style={{ "--brand": mode === "r2" ? "#f38020" : "#888" }}>
      <div className="conn-top">
        <span className="dot" />
        <h2>Armazenamento</h2>
        <span className={`badge ${mode === "r2" ? "ok" : ""}`}>{mode === "r2" ? "Cloudflare R2" : mode ? "Vercel Blob" : "…"}</span>
      </div>
      <p className="hint">
        {mode === "r2" ? "Arquivos novos vão para o Cloudflare R2 (10 GB grátis). Os antigos que estão no Blob continuam funcionando."
          : "Arquivos vão para o Vercel Blob (1 GB no plano grátis). Configure o Cloudflare R2 na Vercel para ter 10 GB."}
      </p>
      <label className="field small">Liberar espaço no Vercel Blob</label>
      <label className="check"><input type="checkbox" checked={falhos} onChange={(e) => { setFalhos(e.target.checked); setPrev(null); }} /> Incluir arquivos de posts com erro (não dá mais para "Tentar de novo" neles)</label>
      {prev?.error && <div className="notice err">{prev.error}</div>}
      {prev && !prev.error && (
        <p className="hint">
          No Blob: {prev.total.arquivos} arquivos ({prev.total.mb} MB). Em uso por posts agendados e Biblioteca: {prev.em_uso.arquivos}.
          {!falhos && prev.de_posts_com_erro.arquivos > 0 && ` De posts com erro: ${prev.de_posts_com_erro.arquivos} (${prev.de_posts_com_erro.mb} MB).`}
          {" "}<strong>Dá para apagar: {prev.apagar.arquivos} ({prev.apagar.mb} MB).</strong>
        </p>
      )}
      {msg && <div className="notice info">{msg}</div>}
      <div className="conn-actions">
        <button className="btn ghost small" disabled={!!busy} onClick={() => preview()}>{busy === "ver" ? "Contando…" : "Ver o que dá para apagar"}</button>
        {prev?.apagar?.arquivos > 0 && <button className="btn small" disabled={!!busy} onClick={clean}>{busy === "limpar" ? "Apagando…" : "Liberar espaço"}</button>}
      </div>
    </div>
  );
}

export default function Conexoes() {
  const [data, setData] = useState(null);
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState("");

  const load = () => fetch("/api/hub/accounts").then((r) => r.json()).then(setData).catch(() => setData({ db: false, accounts: [] }));
  useEffect(() => { load(); setOrigin(window.location.origin); }, []);

  const accounts = data?.accounts || [];
  function changed(acc, madeDefault) {
    setData({
      ...data,
      accounts: accounts.map((x) => (x.id === acc.id ? acc : madeDefault && x.platform === acc.platform ? { ...x, is_default: false } : x)),
    });
  }
  async function remove(a) {
    if (!confirm(`Remover ${a.nickname || a.label} do Hub? Os posts agendados para essa conta vão falhar até você conectar de novo.`)) return;
    try { await call(`/api/hub/accounts/${a.id}`, "DELETE"); load(); } catch (e) { alert(e.message); }
  }
  const mcp = `${origin}/api/mcp`;

  return (
    <div className="studio">
      <header className="studio-head">
        <div>
          <h1>Conexões</h1>
          <p className="hint">Conecte quantas contas quiser de cada rede. Elas valem em qualquer aparelho em que você entrar com a senha.</p>
        </div>
        <div className="head-actions">
          <a href="/biblioteca" className="btn ghost small">Biblioteca</a>
          <a href="/studio" className="btn small">Ir para o estúdio</a>
        </div>
      </header>

      {data && !data.db && <div className="notice info">Configure o banco (SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY) na Vercel para guardar as contas.</div>}
      {data?.error && <div className="notice err">{data.error}</div>}

      <div className="conn-grid">
        {PLATFORMS.map((p) => {
          const list = accounts.filter((a) => a.platform === p.id);
          return (
            <div key={p.id} className={`panel conn ${list.length ? "on" : ""}`} style={{ "--brand": p.color }}>
              <div className="conn-top">
                <span className="dot" />
                <h2>{p.name}</h2>
                <span className={`badge ${list.length ? "ok" : ""}`}>{data ? `${list.length} ${list.length === 1 ? "conta" : "contas"}` : "…"}</span>
              </div>
              {list.map((a) => <Account key={a.id} a={a} brand={p.color} onChange={changed} onRemove={remove} />)}
              {data && !list.length && <p className="hint">Nenhuma conta conectada.</p>}
              <p className="hint">{p.note}</p>
              <div className="conn-actions">
                <a className="btn small" href={p.login}>{list.length ? "Adicionar outra conta" : "Conectar"}</a>
              </div>
              {list.length > 0 && <p className="hint small">{p.add}</p>}
            </div>
          );
        })}

        <Armazenamento />

        <div className="panel conn on mcp-card" style={{ "--brand": "#d97757" }}>
          <div className="conn-top">
            <span className="dot" />
            <h2>Conector do Claude</h2>
            <span className="badge">MCP</span>
          </div>
          <p className="hint">Deixa o Claude ver suas contas, a biblioteca e a agenda, e criar e agendar posts por você.</p>
          <label className="field small">Endereço do conector</label>
          <div className="copy-row">
            <input className="text slim" readOnly value={mcp} onFocus={(e) => e.target.select()} />
            <button className="btn ghost small" onClick={() => { navigator.clipboard.writeText(mcp); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
              {copied ? "Copiado" : "Copiar"}
            </button>
          </div>
          <ol className="steps-list">
            <li>No Claude, abra <strong>Configurações → Conectores</strong> e clique em <strong>Adicionar conector personalizado</strong>.</li>
            <li>Dê o nome <strong>UkeZaraa Hub</strong>, cole o endereço acima e clique em <strong>Adicionar</strong>.</li>
            <li>Clique em <strong>Conectar</strong>: abre esta central pedindo a senha. Autorize.</li>
            <li>Pronto. Peça, por exemplo: “agenda o vídeo da Parte 16 da biblioteca no @ukezaraa amanhã às 11h”.</li>
          </ol>
          <p className="hint small">Para desconectar o Claude de todos os lugares, troque o valor de <code>MCP_REVOKE</code> na Vercel e faça um novo deploy.</p>
        </div>
      </div>
    </div>
  );
}
