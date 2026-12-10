"use client";
import { useEffect, useMemo, useState } from "react";

// Dashboard de métricas dos vídeos do Instagram (Insights), lido pelo Hub.
const n = (v) => (v == null ? "—" : Number(v).toLocaleString("pt-BR"));
const sum = (arr, k) => arr.reduce((t, x) => t + (Number(x[k]) || 0), 0);
const avg = (arr, k) => { const v = arr.map((x) => x[k]).filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const dia = (iso) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

const COLS = [
  ["views", "Views"], ["alcance", "Alcance"], ["curtidas", "Curtidas"], ["comentarios", "Coment."],
  ["compartilhamentos", "Compart."], ["salvamentos", "Salvos"], ["media_assistida_s", "Tempo médio"], ["taxa_engajamento", "Engaj."],
];

function Kpi({ label, value, hint }) {
  return (
    <div className="kpi">
      <span>{label}</span>
      <strong>{value}</strong>
      {hint && <em>{hint}</em>}
    </div>
  );
}

// Barras de views por post (do mais antigo ao mais novo), com o alcance como ponto.
function Chart({ itens, onPick, picked }) {
  const data = [...itens].reverse();
  const max = Math.max(1, ...data.map((d) => Math.max(d.views || 0, d.alcance || 0)));
  const W = 900, H = 230, P = 28, bw = (W - P * 2) / Math.max(1, data.length);
  return (
    <svg viewBox={`0 0 ${W} ${H + 26}`} className="m-chart" role="img" aria-label="Views e alcance por post">
      {[0.25, 0.5, 0.75, 1].map((f) => (
        <g key={f}>
          <line x1={P} x2={W - P} y1={H - (H - 20) * f} y2={H - (H - 20) * f} className="m-grid" />
          <text x={4} y={H - (H - 20) * f + 4} className="m-axis">{n(Math.round(max * f))}</text>
        </g>
      ))}
      {data.map((d, i) => {
        const h = ((d.views || 0) / max) * (H - 20);
        const x = P + i * bw + bw * 0.15;
        const ry = H - ((d.alcance || 0) / max) * (H - 20);
        return (
          <g key={d.id} className={`m-bar ${picked === d.id ? "on" : ""}`} onClick={() => onPick(d.id)}>
            <title>{`${d.titulo || "Post"} · ${n(d.views)} views · ${n(d.alcance)} alcance`}</title>
            <rect x={x} y={H - h} width={bw * 0.7} height={Math.max(h, 1)} rx={4} />
            {d.alcance != null && <circle cx={x + bw * 0.35} cy={ry} r={4} className="m-dot" />}
            {(data.length <= 20 || i % 2 === 0) && <text x={x + bw * 0.35} y={H + 18} className="m-axis" textAnchor="middle">{dia(d.publicado_em)}</text>}
          </g>
        );
      })}
    </svg>
  );
}

function Conselho() {
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  const [historia, setHistoria] = useState("");
  useEffect(() => { fetch("/api/hub/conselho", { cache: "no-store" }).then((r) => r.json()).then(setSt).catch(() => setSt({ error: "Não consegui falar com o Hub." })); }, []);
  async function enviar() {
    setBusy(true); setRes(null);
    const r = await fetch("/api/hub/conselho", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ historia: historia.trim() || undefined }) })
      .then((x) => x.json()).catch(() => ({ error: "Não consegui falar com o Hub." }));
    setRes(r); setBusy(false);
  }
  return (
    <div className="panel conselho">
      <div className="m-head">
        <div>
          <h2>Conselho UkeZaraa</h2>
          <p className="hint">Publica no site dos seguidores todos os episódios do Instagram, com as métricas e os votos A/B dos comentários. Enviar de novo atualiza, não duplica. O Hub também atualiza sozinho a cada 2 horas.</p>
        </div>
      </div>
      {st && st.configurado === false && (
        <div className="notice err">Falta configurar na Vercel do Hub: <code>SITE_SYNC_URL</code> (endereço do site) e <code>SITE_SYNC_SECRET</code> (o mesmo valor do <code>HUB_SYNC_SECRET</code> do site).</div>
      )}
      <div className="conselho-row">
        <input className="text" placeholder="Id da história no site (ex.: fome-herdada), opcional" value={historia} onChange={(e) => setHistoria(e.target.value)} />
        <button className="btn" disabled={busy || st?.configurado === false} onClick={enviar}>{busy ? "Enviando… (pode levar 1 a 2 min)" : "Publicar todos os episódios"}</button>
      </div>
      {res?.error && <div className="notice err">{res.error}</div>}
      {res && !res.error && (
        <div className="notice ok">
          {res.enviados} episódios enviados · {res.novos} novos no site · {res.votacoes_criadas} votações criadas
          {res.erros?.length ? ` · ${res.erros.length} com erro` : ""}
          {res.episodios?.find((e) => e.pagina) && <> · <a href={res.episodios.find((e) => e.pagina).pagina.replace(/\/episodios\/.*/, "/episodios")} target="_blank" rel="noreferrer">ver no site</a></>}
        </div>
      )}
      {res?.erros?.length > 0 && <ul className="hint">{res.erros.slice(0, 10).map((e, i) => <li key={i}>{typeof e === "string" ? e : `${e.id || ""} ${e.erro || e.motivo || JSON.stringify(e)}`}</li>)}</ul>}
    </div>
  );
}

export default function Metricas() {
  const [limit, setLimit] = useState(20);
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(true);
  const [sort, setSort] = useState(["publicado_em", -1]);
  const [picked, setPicked] = useState(null);

  async function load(l = limit) {
    setBusy(true);
    const r = await fetch(`/api/site/metricas?limit=${l}`, { cache: "no-store" }).then((x) => x.json()).catch(() => ({ error: "Não consegui falar com o Hub." }));
    setData(r); setBusy(false);
  }
  useEffect(() => { load(limit); }, [limit]);

  const itens = data?.itens || [];
  const sorted = useMemo(() => {
    const [k, dir] = sort;
    return [...itens].sort((a, b) => {
      const x = a[k] ?? -Infinity, y = b[k] ?? -Infinity;
      return (k === "publicado_em" ? new Date(x) - new Date(y) : x - y) * dir;
    });
  }, [itens, sort]);

  const reels = itens.filter((x) => x.tipo === "reel");
  const views = sum(itens, "views"), inter = sum(itens, "interacoes");
  const best = (k) => itens.reduce((b, x) => ((x[k] || 0) > (b?.[k] || 0) ? x : b), null);
  const top = best("views"), topShare = best("compartilhamentos"), topSave = best("salvamentos");
  const sel = itens.find((x) => x.id === picked);
  const permissao = data?.error && /permiss/i.test(data.error);

  return (
    <div className="studio">
      <header className="studio-head">
        <div>
          <h1>Métricas</h1>
          <p className="hint">Insights dos posts do Instagram{data?.perfil ? ` de @${data.perfil.username}` : ""}. Atualiza a cada 10 minutos.</p>
        </div>
        <div className="head-actions">
          <div className="seg m-seg">
            {[10, 20, 50].map((l) => <button key={l} className={limit === l ? "on" : ""} onClick={() => setLimit(l)}>Últimos {l}</button>)}
          </div>
        </div>
      </header>

      <Conselho />

      {busy && !data && <p className="hint">Lendo os insights…</p>}

      {permissao && (
        <div className="panel m-perm">
          <h2>Falta liberar as métricas no app da Meta</h2>
          <p className="hint">O Instagram respondeu: {data.error}</p>
          <ol className="steps-list">
            <li>No <strong>developers.facebook.com</strong>, abra o app <strong>FluxDeck</strong> → <strong>Permissões e recursos</strong>.</li>
            <li>Adicione <strong>instagram_manage_insights</strong> (métricas) e <strong>instagram_manage_comments</strong> (votos nos comentários).</li>
            <li>Inclua as duas na configuração do login do Instagram (a mesma do <code>META_CONFIG_ID</code>).</li>
            <li>No Hub, em <strong>Conexões</strong>, clique em <strong>Adicionar outra conta</strong> no Instagram para reconectar e aceitar as permissões novas.</li>
          </ol>
          <button className="btn small" onClick={() => load()}>Tentar de novo</button>
        </div>
      )}
      {data?.error && !permissao && <div className="notice err">{data.error}</div>}

      {itens.length > 0 && (
        <>
          <div className="kpis">
            <Kpi label="Seguidores" value={n(data.perfil?.seguidores)} hint={`${n(data.perfil?.posts)} posts no perfil`} />
            <Kpi label="Views" value={n(views)} hint={`média ${n(Math.round(views / itens.length))} por post`} />
            <Kpi label="Alcance" value={n(sum(itens, "alcance"))} hint="contas únicas, somadas por post" />
            <Kpi label="Interações" value={n(inter)} hint={`${n(sum(itens, "compartilhamentos"))} compart. · ${n(sum(itens, "salvamentos"))} salvos`} />
            <Kpi label="Engajamento" value={views ? `${(inter / views * 100).toFixed(1).replace(".", ",")}%` : "—"} hint="interações ÷ views" />
            <Kpi label="Tempo médio (Reels)" value={avg(reels, "media_assistida_s") != null ? `${avg(reels, "media_assistida_s").toFixed(1).replace(".", ",")} s` : "—"} hint={`${reels.length} Reels`} />
          </div>

          <div className="panel">
            <div className="m-head">
              <h2>Views por post</h2>
              <span className="hint"><i className="m-key bar" /> views <i className="m-key dot" /> alcance · clique numa barra para ver o post</span>
            </div>
            <Chart itens={itens} onPick={setPicked} picked={picked} />
            {sel && (
              <div className="m-sel">
                {sel.capa && <img src={sel.capa} alt="" />}
                <div>
                  <strong>{sel.titulo || "Post"}</strong>
                  <span className="hint">{new Date(sel.publicado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span>
                  <p>{n(sel.views)} views · {n(sel.alcance)} alcance · {n(sel.curtidas)} curtidas · {n(sel.comentarios)} coment. · {n(sel.compartilhamentos)} compart. · {n(sel.salvamentos)} salvos{sel.media_assistida_s != null ? ` · ${String(sel.media_assistida_s).replace(".", ",")} s assistidos em média` : ""}</p>
                  <a href={sel.link} target="_blank" rel="noreferrer" className="btn ghost small">Abrir no Instagram</a>
                </div>
              </div>
            )}
          </div>

          <div className="m-tops">
            {[["Mais visto", top, "views", "views"], ["Mais compartilhado", topShare, "compartilhamentos", "compart."], ["Mais salvo", topSave, "salvamentos", "salvos"]].map(([t, p, k, u]) => p && (
              <a key={t} className="panel m-top" href={p.link} target="_blank" rel="noreferrer">
                {p.capa && <img src={p.capa} alt="" />}
                <div><span className="hint">{t}</span><strong>{p.titulo || "Post"}</strong><em>{n(p[k])} {u}</em></div>
              </a>
            ))}
          </div>

          <div className="panel m-table-wrap">
            <table className="m-table">
              <thead>
                <tr>
                  <th onClick={() => setSort(["publicado_em", sort[0] === "publicado_em" ? -sort[1] : -1])}>Post</th>
                  {COLS.map(([k, l]) => (
                    <th key={k} className={sort[0] === k ? "on" : ""} onClick={() => setSort([k, sort[0] === k ? -sort[1] : -1])}>{l}{sort[0] === k ? (sort[1] < 0 ? " ↓" : " ↑") : ""}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sorted.map((p) => (
                  <tr key={p.id} className={picked === p.id ? "on" : ""} onClick={() => setPicked(p.id)}>
                    <td className="m-post">{p.capa && <img src={p.capa} alt="" />}<span><strong>{p.titulo || "Post"}</strong><em>{dia(p.publicado_em)} · {p.tipo === "reel" ? "Reel" : "Post"}</em></span></td>
                    {COLS.map(([k]) => (
                      <td key={k}>{k === "media_assistida_s" ? (p[k] != null ? `${String(p[k]).replace(".", ",")} s` : "—") : k === "taxa_engajamento" ? (p[k] != null ? `${String(p[k]).replace(".", ",")}%` : "—") : n(p[k])}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint small">Atualizado em {new Date(data.atualizado_em).toLocaleString("pt-BR")}. TikTok e YouTube entram aqui quando as métricas forem liberadas nessas redes.</p>
        </>
      )}
    </div>
  );
}
