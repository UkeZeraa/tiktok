import { NextResponse } from "next/server";
import { list, del } from "@vercel/blob";
import { isAdmin } from "@/lib/admin";
import { db, dbReady } from "@/lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Libera espaço no Vercel Blob: apaga arquivos que nenhum post pendente nem a Biblioteca usam.
// GET mostra o que seria apagado; POST { incluir_falhos } apaga.
async function plan(incluirFalhos) {
  const blobs = [];
  let cursor;
  do {
    const r = await list({ cursor, limit: 1000 });
    blobs.push(...r.blobs);
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);

  const keep = new Set(), falhos = new Set();
  if (dbReady()) {
    const { data: posts } = await db().from("posts").select("status,video_url,cover_url,media,keep_files,updated_at");
    for (const p of posts || []) {
      const urls = [p.video_url, p.cover_url, ...(p.media || []).map((m) => m.url)].filter(Boolean);
      const pendente = p.status === "scheduled" || p.status === "running";
      const falho = p.status === "partial" || p.status === "error";
      for (const u of urls) {
        if (pendente || p.keep_files) keep.add(u);
        else if (falho) falhos.add(u);
      }
    }
    const { data: media } = await db().from("media").select("url");
    for (const m of media || []) keep.add(m.url);
  }
  const apagar = blobs.filter((b) => !keep.has(b.url) && (incluirFalhos || !falhos.has(b.url)));
  const mb = (arr) => Math.round(arr.reduce((n, b) => n + (b.size || 0), 0) / 1048576);
  return {
    total: { arquivos: blobs.length, mb: mb(blobs) },
    em_uso: { arquivos: blobs.filter((b) => keep.has(b.url)).length },
    de_posts_com_erro: { arquivos: blobs.filter((b) => falhos.has(b.url)).length, mb: mb(blobs.filter((b) => falhos.has(b.url))) },
    apagar: { arquivos: apagar.length, mb: mb(apagar) },
    urls: apagar.map((b) => b.url),
  };
}

export async function GET(request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Entre com a senha do estúdio." }, { status: 401 });
  try {
    const { urls, ...resumo } = await plan(new URL(request.url).searchParams.get("incluir_falhos") === "1");
    return NextResponse.json(resumo);
  } catch (e) {
    return NextResponse.json({ error: `Não consegui ler o Blob: ${e.message}` }, { status: 500 });
  }
}

export async function POST(request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Entre com a senha do estúdio." }, { status: 401 });
  const b = await request.json().catch(() => ({}));
  try {
    const p = await plan(Boolean(b.incluir_falhos));
    for (let i = 0; i < p.urls.length; i += 500) await del(p.urls.slice(i, i + 500));
    return NextResponse.json({ ok: true, apagados: p.apagar });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
