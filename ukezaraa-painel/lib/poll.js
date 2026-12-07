// Enquete na legenda do Instagram (caption add-on): Reels, fotos e carrosséis. Stories não aceitam.
// A enquete é a própria legenda (pergunta) + 2 a 4 opções de até 25 caracteres. Não dá para mudar depois de publicar.
import { graph } from "@/lib/instagram";

export const POLL_MAX = 25;

export function cleanPoll(poll) {
  if (!poll) return null;
  const opts = (poll.options || []).map((x) => String(x || "").trim()).filter(Boolean);
  if (!opts.length) return null;
  if (opts.length < 2 || opts.length > 4) throw new Error("A enquete precisa de 2 a 4 opções.");
  const long = opts.find((x) => x.length > POLL_MAX);
  if (long) throw new Error(`Opção da enquete com mais de ${POLL_MAX} caracteres: "${long}".`);
  return { options: opts, extended: Boolean(poll.extended) };
}

// Parâmetros para o contêiner do Instagram.
export function pollParams(poll) {
  const p = cleanPoll(poll);
  if (!p) return {};
  const keys = ["option_a", "option_b", "option_c", "option_d"];
  const obj = Object.fromEntries(p.options.map((t, i) => [keys[i], t]));
  const out = { poll_attachment: JSON.stringify(obj) };
  if (p.extended) out.is_poll_duration_extended = "true";
  return out;
}

export const pollFailed = (json) => /FAILURE|FAILED/i.test(String(json?.caption_add_on_attachment_status || ""));

// Lê o resultado: texto de cada opção e a porcentagem de votos.
export async function readPoll(mediaId, token) {
  const r = await graph(`/${mediaId}/poll_attachment`, { token });
  if (!r.ok) throw new Error(r.json?.error?.message || "Não consegui ler a enquete.");
  const d = r.json?.data?.[0] || r.json || null;
  if (!d || !d.option_a) return null;
  return ["a", "b", "c", "d"]
    .filter((k) => d[`option_${k}`])
    .map((k) => ({ opcao: k.toUpperCase(), texto: d[`option_${k}`], porcentagem: Number(d[`option_${k}_votes_percentage`] ?? 0) }));
}
