<div align="center">

<img src="./assets/ukezaraa-hub.svg" width="100%" alt="UkeZaraa Hub: estúdio de publicação e agendamento para TikTok, Instagram e YouTube" />

<a href="https://tiktok-ten-kappa.vercel.app"><img src="https://img.shields.io/badge/Site-online-39ff88?style=for-the-badge&logo=vercel&logoColor=39ff88&labelColor=0b0518" alt="Site online" /></a>
<img src="https://img.shields.io/badge/Next.js-16-00f0ff?style=for-the-badge&logo=nextdotjs&logoColor=00f0ff&labelColor=0b0518" alt="Next.js 16" />
<img src="https://img.shields.io/badge/React-19-00f0ff?style=for-the-badge&logo=react&logoColor=00f0ff&labelColor=0b0518" alt="React 19" />
<img src="https://img.shields.io/badge/Supabase-Postgres-ff2bd6?style=for-the-badge&logo=supabase&logoColor=ff2bd6&labelColor=0b0518" alt="Supabase" />
<img src="https://img.shields.io/badge/MCP-OAuth-8b5cf6?style=for-the-badge&logo=openid&logoColor=8b5cf6&labelColor=0b0518" alt="MCP com OAuth" />

</div>

## O que é

O **UkeZaraa Hub** é o estúdio que eu criei para publicar o **UkeZaraa**, meu canal de histórias animadas.
Em vez de subir o mesmo episódio três vezes, eu subo uma vez só e o Hub publica no **TikTok**, no **Instagram (Reels, feed, carrossel e Stories)** e no **YouTube (Shorts)**, na hora ou agendado.

E o melhor: ele tem um **servidor MCP com login OAuth**, então dá pra conectar no Claude e pedir em conversa
*"agenda a parte 5 pra sexta às 11h no TikTok e no YouTube"*. A IA lista as contas, pega o vídeo na biblioteca e agenda.

É com ele que eu programo a maratona da série **Fome Herdada** (Renasci como Aranha) no YouTube Shorts.

## Recursos

| | |
|---|---|
| 🎬 **Estúdio** | Vídeo, capa, título, descrição e tags numa tela só, com status ao vivo de cada rede |
| 📅 **Agenda** | Calendário do mês, arrastar e soltar para remarcar, pausar, publicar agora e tentar de novo só nas redes que falharam |
| 📦 **Agendamento em lote** | Planos prontos com vários episódios, horários, legendas e comentário fixado |
| 🖼️ **Biblioteca** | Vídeos e imagens guardados na nuvem para reaproveitar em vários posts |
| 📱 **Stories** | Stories do Instagram a partir de modelos, com prévia antes de publicar |
| 🗳️ **Votações** | Mostra o resultado das enquetes do Instagram e a opção vencedora, pra o público decidir a história |
| 🤖 **Servidor MCP** | 9 ferramentas para a IA listar contas, importar mídia, agendar, editar e excluir posts |
| 🔐 **Segurança** | Estúdio com senha, chaves das contas criptografadas no banco e tokens renovados sozinhos |

## Como funciona

```mermaid
flowchart LR
    A[Estúdio / Agenda] -->|vídeo e capa| B[(Cloudflare R2)]
    A -->|post agendado| C[(Supabase)]
    IA[Claude via MCP + OAuth] -->|hub_agendar_post| C
    D[Despertador a cada 5 min] --> E{Post vencido?}
    C --> E
    E -->|sim| F[Publicadores]
    B --> F
    F --> TT[TikTok]
    F --> IG[Instagram]
    F --> YT[YouTube]
```

## Ferramentas MCP

| Ferramenta | O que faz |
|---|---|
| `hub_listar_contas` | Lista as contas conectadas (TikTok, Instagram, YouTube) |
| `hub_listar_biblioteca` | Lista vídeos e imagens da biblioteca |
| `hub_importar_midia` | Baixa um arquivo de um link e guarda na biblioteca |
| `hub_agendar_post` | Agenda vídeo, imagem, carrossel ou story em uma ou mais contas |
| `hub_ver_agenda` / `hub_ver_post` | Mostra a agenda e os detalhes de um post |
| `hub_alterar_post` / `hub_excluir_post` | Edita ou remove um agendamento |
| `hub_ver_votacao` | Resultado da enquete de um post publicado no Instagram |

## Stack

**Next.js 16** (App Router) · **React 19** · **Supabase** (Postgres) · **Cloudflare R2** e **Vercel Blob** · **Vercel** · TikTok Content Posting API · Instagram Graph API · YouTube Data API · **Model Context Protocol** com OAuth

## Rodar no seu computador

```bash
cd ukezaraa-painel
npm install
cp .env.example .env.local   # preencha as variáveis
npm run dev
```

O passo a passo completo (apps no TikTok, Meta e Google, banco e despertador) está em [`ukezaraa-painel/README.md`](./ukezaraa-painel/README.md).

---

<div align="center">
<sub>Feito pelo <a href="https://github.com/UkeZeraa">Dev UkeZaraa</a> · Kaique Pires · Ascend Digital</sub>
</div>
