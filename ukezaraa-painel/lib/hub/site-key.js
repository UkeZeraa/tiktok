// Chave para o site dos seguidores (Conselho UkeZaraa) ler dados do Hub, servidor com servidor.
// Configure HUB_SITE_KEY (24+ caracteres) igual nos dois projetos da Vercel. Nunca use no navegador.
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";

export async function siteAuth(request) {
  const want = process.env.HUB_SITE_KEY || "";
  const got = request.headers.get("x-hub-key") || "";
  if (want.length >= 24 && got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want))) return true;
  return isAdmin(); // você, logado no Hub, também pode abrir no navegador
}

export const denied = () => NextResponse.json({ error: "Chave do site inválida." }, { status: 401 });
export const fail = (e) => NextResponse.json({ error: e.message }, { status: /permiss/i.test(e.message) ? 403 : 502 });
