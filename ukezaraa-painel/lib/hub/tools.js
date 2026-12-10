// Ferramentas do Hub. As mesmas definições servem ao conector MCP do Claude e, depois, ao chat do site.
import { listHubAccounts, accountName, parseTarget } from "@/lib/hub/accounts";
import { listMedia, getMedia, importMedia } from "@/lib/hub/media";
import { createPost, listPosts, getPost, updatePost, deletePost, postPolls, PostError } from "@/lib/hub/posts";
import { commentVotes, videoMetrics, listVideos } from "@/lib/hub/insta-dados";
import { syncConselho } from "@/lib/hub/conselho";

const TZ = "America/Sao_Paulo";
const NET = { tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube", instagram_story: "Story do Instagram" };

// Hora sem fuso é entendida como horário de Brasília.
export function parseWhen(v) {
  if (!v || String(v).toLowerCase() === "agora") return new Date();
  let s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) s += "T12:00";
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(s)) s += "-03:00";
  const d = new Date(s);
  if (isNaN(d)) throw new PostError(`Data inválida: ${v}. Use o formato 2026-12-05T11:00.`);
  return d;
}

const local = (iso) => new Date(iso).toLocaleString("pt-BR", { timeZone: TZ, dateStyle: "short", timeStyle: "short" });

function summarize(p, accounts) {
  return {
    id: p.id,
    quando: local(p.scheduled_at),
    quando_iso: p.scheduled_at,
    status: p.status,
    titulo: p.title || null,
    legenda: p.description ? p.description.slice(0, 300) : null,
    formato: p.media?.length > 1 ? "carrossel" : p.media?.length ? (Object.keys(p.platforms).some((k) => k.startsWith("instagram_story")) ? "story" : "imagem") : "vídeo",
    origem: p.source,
    destinos: Object.keys(p.platforms || {}).map((k) => {
      const t = parseTarget(k);
      const a = t.accountId ? accounts.find((x) => x.id === t.accountId) : accounts.find((x) => x.platform === t.platform && x.is_default);
      const r = p.results?.[k];
      return { rede: NET[t.kind], conta: a ? accountName(a) : "padrão", resultado: r ? `${r.state}: ${r.msg}` : "pendente", link: r?.link || undefined };
    }),
  };
}

export const TOOLS = [
  {
    name: "hub_listar_contas",
    title: "Listar contas conectadas",
    description: "Lista as contas conectadas no UkeZaraa Hub (Instagram, TikTok, YouTube), com o id de cada uma. Use os ids em hub_agendar_post.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run() {
      const a = await listHubAccounts();
      return { contas: a.map((x) => ({ id: x.id, rede: NET[x.platform], nome: x.label, apelido: x.nickname || null, padrao: x.is_default })) };
    },
  },
  {
    name: "hub_listar_biblioteca",
    title: "Ver a biblioteca de mídia",
    description: "Lista os vídeos e imagens guardados na Biblioteca do Hub (mais recentes primeiro). Use os ids em hub_agendar_post.",
    inputSchema: {
      type: "object",
      properties: {
        tipo: { type: "string", enum: ["video", "image"], description: "Filtrar por vídeo ou imagem." },
        limite: { type: "integer", minimum: 1, maximum: 100, description: "Quantos itens (padrão 30)." },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    async run({ tipo, limite }) {
      const m = await listMedia({ kind: tipo, limit: limite || 30 });
      return { itens: m.map((x) => ({ id: x.id, nome: x.name, tipo: x.kind, url: x.url, notas: x.notes || undefined, criado: local(x.created_at) })) };
    },
  },
  {
    name: "hub_importar_midia",
    title: "Guardar arquivo de um link",
    description: "Baixa uma imagem ou vídeo de um link público https e guarda na Biblioteca do Hub. Devolve o id para usar em hub_agendar_post.",
    inputSchema: {
      type: "object",
      properties: {
        url: { type: "string", description: "Link direto (https) para o arquivo de imagem ou vídeo." },
        nome: { type: "string", description: "Nome para identificar o arquivo na Biblioteca." },
      },
      required: ["url"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    async run({ url, nome }) {
      const m = await importMedia(url, nome);
      return { id: m.id, nome: m.name, tipo: m.kind, url: m.url };
    },
  },
  {
    name: "hub_agendar_post",
    title: "Agendar post",
    description:
      "Agenda um post em uma ou mais contas, usando arquivos da Biblioteca. Formatos: 'video' (Reels no Instagram, vídeo no TikTok e YouTube), 'imagem' (foto única no feed do Instagram), 'carrossel' (2 a 10 itens no feed do Instagram) e 'story' (Story do Instagram). " +
      "Horários sem fuso são de Brasília. 'agora' publica na próxima passada do despertador (até 5 minutos). Para TikTok, pergunte ao usuário a privacidade antes (tiktok_privacidade) e não escolha por ele.",
    inputSchema: {
      type: "object",
      properties: {
        contas: { type: "array", items: { type: "string" }, minItems: 1, description: "Ids das contas (de hub_listar_contas)." },
        formato: { type: "string", enum: ["video", "imagem", "carrossel", "story"] },
        midia_ids: { type: "array", items: { type: "string" }, minItems: 1, maxItems: 10, description: "Ids da Biblioteca, na ordem. Vídeo e story: 1 item. Carrossel: 2 a 10." },
        quando: { type: "string", description: "Data e hora, ex.: 2026-12-05T11:00 (Brasília), ou 'agora'." },
        titulo: { type: "string", description: "Título (obrigatório no YouTube, até 100 caracteres)." },
        legenda: { type: "string", description: "Legenda/descrição, sem as hashtags." },
        hashtags: { type: "array", items: { type: "string" }, description: "Hashtags sem o #." },
        comentario: { type: "string", description: "Comentário do próprio perfil publicado logo depois (fixar pelo app)." },
        conteudo_ia: { type: "boolean", description: "Marcar como conteúdo feito com IA (padrão: true)." },
        capa_id: { type: "string", description: "Imagem da Biblioteca para capa do Reels e do YouTube (opcional)." },
        youtube_privacidade: { type: "string", enum: ["public", "unlisted", "private"] },
        youtube_short: { type: "boolean", description: "Adicionar #Shorts ao título (padrão: true)." },
        tiktok_privacidade: { type: "string", enum: ["PUBLIC_TO_EVERYONE", "MUTUAL_FOLLOW_FRIENDS", "FOLLOWER_OF_CREATOR", "SELF_ONLY"] },
        instagram_no_feed: { type: "boolean", description: "Reels também no feed (padrão: true)." },
        enquete_opcoes: { type: "array", items: { type: "string", maxLength: 25 }, minItems: 2, maxItems: 4, description: "Enquete na legenda do Instagram (Reels, imagem ou carrossel; Stories não aceitam). 2 a 4 opções de até 25 caracteres. A legenda vira a pergunta. Não dá para mudar depois." },
        enquete_sem_prazo: { type: "boolean", description: "Enquete fica aberta sem prazo (o padrão do Instagram é 3 dias)." },
      },
      required: ["contas", "formato", "midia_ids", "quando"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: true },
    async run(a) {
      const accounts = await listHubAccounts();
      const chosen = a.contas.map((id) => {
        const acc = accounts.find((x) => x.id === id);
        if (!acc) throw new PostError(`Conta não encontrada: ${id}. Use hub_listar_contas.`);
        return acc;
      });
      const items = await getMedia(a.midia_ids);
      if (items.length !== a.midia_ids.length) throw new PostError("Algum arquivo não está na Biblioteca. Use hub_listar_biblioteca.");
      const f = a.formato;
      if ((f === "video" || f === "story" || f === "imagem") && items.length !== 1) throw new PostError(`O formato ${f} usa exatamente 1 arquivo.`);
      if (f === "carrossel" && items.length < 2) throw new PostError("Carrossel precisa de 2 a 10 arquivos.");
      if (f === "video" && items[0].kind !== "video") throw new PostError("O formato video precisa de um vídeo.");
      if (f === "imagem" && items[0].kind !== "image") throw new PostError("O formato imagem precisa de uma imagem.");

      const platforms = {};
      for (const acc of chosen) {
        if (f !== "video" && acc.platform !== "instagram") throw new PostError(`${NET[acc.platform]} não recebe ${f}. Use só contas do Instagram.`);
        if (f === "story") platforms[`instagram_story:${acc.id}`] = { kind: items[0].kind };
        else if (acc.platform === "instagram") platforms[`instagram:${acc.id}`] = {
          share_to_feed: a.instagram_no_feed !== false,
          ...(a.enquete_opcoes?.length ? { poll: { options: a.enquete_opcoes, extended: Boolean(a.enquete_sem_prazo) } } : {}),
        };
        else if (acc.platform === "youtube") platforms[`youtube:${acc.id}`] = { privacy: a.youtube_privacidade || "public", short: a.youtube_short !== false };
        else if (acc.platform === "tiktok") {
          if (!a.tiktok_privacidade) throw new PostError("Pergunte ao usuário quem pode ver no TikTok e envie tiktok_privacidade.");
          platforms[`tiktok:${acc.id}`] = { privacy_level: a.tiktok_privacidade, allow_comment: true, allow_duet: false, allow_stitch: false, your_brand: false, branded: false };
        }
      }
      if (f === "video" && chosen.some((x) => x.platform === "youtube") && !a.titulo) throw new PostError("O YouTube precisa de título.");
      if (a.enquete_opcoes?.length && f === "story") throw new PostError("Stories não aceitam enquete pela API. Use video, imagem ou carrossel.");
      if (a.enquete_opcoes?.length && !chosen.some((x) => x.platform === "instagram")) throw new PostError("Enquete só funciona em contas do Instagram.");

      let cover = null;
      if (a.capa_id) {
        const [c] = await getMedia([a.capa_id]);
        if (!c || c.kind !== "image") throw new PostError("A capa precisa ser uma imagem da Biblioteca.");
        cover = c.url;
      }
      const when = parseWhen(a.quando);
      const post = await createPost({
        scheduled_at: when.toISOString(),
        title: a.titulo || `${{ video: "Vídeo", imagem: "Imagem", carrossel: "Carrossel", story: "Story" }[f]}${a.legenda ? ` · ${a.legenda.slice(0, 50)}` : ""}`,
        description: a.legenda || "",
        tags: a.hashtags || [],
        comment: a.comentario || null,
        ai: a.conteudo_ia !== false,
        video_url: f === "video" ? items[0].url : null,
        video_name: f === "video" ? items[0].name : null,
        media: f === "video" ? [] : items.map((m) => ({ url: m.url, kind: m.kind })),
        cover_url: cover,
        keep_files: true,
        platforms,
      }, "claude");
      return { ok: true, aviso: when <= new Date() ? "Sai em até 5 minutos." : undefined, post: summarize(post, accounts) };
    },
  },
  {
    name: "hub_ver_agenda",
    title: "Ver a agenda",
    description: "Lista os posts da agenda num período (padrão: de agora até 14 dias). Horários em Brasília.",
    inputSchema: {
      type: "object",
      properties: {
        de: { type: "string", description: "Início, ex.: 2026-12-01 ou 2026-12-01T00:00." },
        ate: { type: "string", description: "Fim, ex.: 2026-12-15." },
        status: { type: "string", enum: ["scheduled", "running", "done", "partial", "error", "canceled"] },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    async run({ de, ate, status }) {
      const from = de ? parseWhen(de) : new Date();
      const to = ate ? parseWhen(/T/.test(ate) ? ate : `${ate}T23:59`) : new Date(Date.now() + 14 * 86400000);
      const [posts, accounts] = await Promise.all([listPosts({ from, to, status, limit: 200 }), listHubAccounts()]);
      return { periodo: `${local(from)} a ${local(to)}`, total: posts.length, posts: posts.map((p) => summarize(p, accounts)) };
    },
  },
  {
    name: "hub_ver_post",
    title: "Ver um post",
    description: "Mostra os detalhes e o resultado de cada destino de um post da agenda.",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run({ id }) {
      const [p, accounts] = await Promise.all([getPost(id), listHubAccounts()]);
      if (!p) throw new PostError("Post não encontrado.");
      return { ...summarize(p, accounts), legenda: p.description, hashtags: p.tags, comentario: p.comment };
    },
  },
  {
    name: "hub_ver_votacao",
    title: "Ver resultado da enquete",
    description: "Mostra a porcentagem de votos de cada opção da enquete na legenda de um post do Instagram já publicado, e a opção que está ganhando.",
    inputSchema: { type: "object", properties: { id: { type: "string", description: "Id do post da agenda." } }, required: ["id"], additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run({ id }) {
      return { enquetes: await postPolls(id) };
    },
  },
  {
    name: "hub_votos_comentarios",
    title: "Contar votos nos comentários",
    description: "Conta os votos 'A' ou 'B' nos comentários de um post do Instagram (um voto por @, vale o último). Informe o id do post da agenda (id) ou o id da mídia no Instagram (media_id). Sem nenhum dos dois, usa o post mais recente do perfil.",
    inputSchema: {
      type: "object",
      properties: { id: { type: "string" }, media_id: { type: "string" }, opcoes: { type: "string", description: "Letras válidas, padrão AB." } },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: true },
    async run({ id, media_id, opcoes }) {
      let media = media_id;
      if (!media && id) {
        const p = await getPost(id);
        media = Object.values(p?.results || {}).find((r) => r?.media_id && r.state === "ok")?.media_id;
        if (!media) throw new PostError("Esse post ainda não foi publicado no Instagram.");
      }
      if (!media) media = (await listVideos({ limit: 1 })).itens[0]?.id;
      const r = await commentVotes(media, { options: (opcoes || "AB").toUpperCase().split("") });
      return { media_id: r.media_id, totais: r.totais, total_votantes: r.votos.length, comentarios_lidos: r.comentarios_lidos };
    },
  },
  {
    name: "hub_metricas",
    title: "Métricas dos vídeos",
    description: "Métricas do Instagram (Insights) dos últimos posts: views, alcance, curtidas, comentários, compartilhamentos, salvamentos, interações, tempo médio assistido dos Reels e taxa de engajamento, mais seguidores do perfil.",
    inputSchema: { type: "object", properties: { limite: { type: "integer", minimum: 1, maximum: 50 } }, additionalProperties: false },
    annotations: { readOnlyHint: true },
    async run({ limite }) {
      return videoMetrics({ limit: limite || 12 });
    },
  },
  {
    name: "hub_enviar_conselho",
    title: "Publicar episódios no Conselho",
    description: "Envia os vídeos publicados no Instagram (com métricas e votos A/B dos comentários) para o site dos seguidores, o Conselho UkeZaraa. Mandar de novo atualiza, não duplica. Devolve a página de cada episódio e a votação do site (peso, líder, vencedor).",
    inputSchema: {
      type: "object",
      properties: {
        limite: { type: "integer", minimum: 1, maximum: 200, description: "Quantos posts mais recentes. Padrão: todos (até 200)." },
        historia: { type: "string", description: "Id da história no site (ex.: fome-herdada). Padrão: SITE_STORY_ID." },
      },
      additionalProperties: false,
    },
    async run({ limite, historia }) {
      return syncConselho({ limite: limite || 200, historia: historia || undefined });
    },
  },
  {
    name: "hub_alterar_post",
    title: "Alterar post agendado",
    description: "Muda data/hora, textos ou hashtags de um post, ou cancela/reativa. Não funciona enquanto o post está sendo publicado.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        quando: { type: "string", description: "Nova data e hora (Brasília)." },
        titulo: { type: "string" },
        legenda: { type: "string" },
        hashtags: { type: "array", items: { type: "string" } },
        comentario: { type: "string" },
        cancelar: { type: "boolean", description: "true para cancelar." },
        reativar: { type: "boolean", description: "true para voltar a agendado." },
      },
      required: ["id"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run(a) {
      const patch = {};
      if (a.quando) patch.scheduled_at = parseWhen(a.quando).toISOString();
      if (typeof a.titulo === "string") patch.title = a.titulo;
      if (typeof a.legenda === "string") patch.description = a.legenda;
      if (Array.isArray(a.hashtags)) patch.tags = a.hashtags;
      if (typeof a.comentario === "string") patch.comment = a.comentario;
      if (a.cancelar) patch.status = "canceled";
      if (a.reativar) patch.status = "scheduled";
      const [p, accounts] = await Promise.all([updatePost(a.id, patch), listHubAccounts()]);
      return { ok: true, post: summarize(p, accounts) };
    },
  },
  {
    name: "hub_excluir_post",
    title: "Excluir post",
    description: "Apaga um post da agenda. Confirme com o usuário antes. Arquivos da Biblioteca continuam guardados.",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: true },
    async run({ id }) {
      await deletePost(id);
      return { ok: true };
    },
  },
];

export async function callTool(name, args) {
  const t = TOOLS.find((x) => x.name === name);
  if (!t) throw new PostError(`Ferramenta desconhecida: ${name}`);
  return t.run(args || {});
}
