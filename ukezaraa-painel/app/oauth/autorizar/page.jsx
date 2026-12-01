import { verify, redirectMatches } from "@/lib/hub/oauth";
import Aprovar from "./Aprovar";

export const dynamic = "force-dynamic";
export const metadata = { title: "Autorizar o Claude · UkeZaraa Hub" };

// Tela de consentimento do OAuth: o Claude pede acesso e você aprova com a senha do estúdio.
export default async function Autorizar({ searchParams }) {
  const q = await searchParams;
  const client = verify(q.client_id, "client");
  let error = "";
  if (q.response_type !== "code") error = "Pedido inválido (response_type).";
  else if (!client) error = "Este pedido não veio de um cliente registrado. Remova e adicione o conector de novo no Claude.";
  else if (!q.redirect_uri || !redirectMatches(client.ru, q.redirect_uri)) error = "Endereço de retorno não autorizado.";
  else if (!q.code_challenge || (q.code_challenge_method && q.code_challenge_method !== "S256")) error = "Pedido sem PKCE S256.";

  let host = "";
  try { host = new URL(q.redirect_uri).host; } catch {}
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);

  return (
    <section className="login">
      <div className="panel login-card oauth-card">
        <img src="/icon.png" alt="" width={64} height={64} />
        <h1>Conectar o Claude ao Hub</h1>
        {error ? (
          <div className="notice err">{error}</div>
        ) : (
          <>
            <p className="hint">
              <strong>{client.n || "Claude"}</strong> quer acessar o UkeZaraa Hub. Depois de aprovar, ele vai poder:
            </p>
            <ul className="oauth-list">
              <li>ver suas contas conectadas, a agenda e a biblioteca</li>
              <li>guardar arquivos na biblioteca a partir de links</li>
              <li>criar, alterar, cancelar e excluir posts agendados</li>
            </ul>
            <p className="hint small">
              Ele volta para: <strong>{host}</strong>
              {local && " (um programa no seu computador, como o Claude Code). Só aprove se foi você que pediu."}
            </p>
            <Aprovar params={{
              client_id: q.client_id, redirect_uri: q.redirect_uri, code_challenge: q.code_challenge,
              code_challenge_method: q.code_challenge_method || "S256", state: q.state || "",
            }} />
          </>
        )}
      </div>
    </section>
  );
}
