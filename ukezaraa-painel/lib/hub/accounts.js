// Contas do Hub: várias por rede. Substitui a tabela antiga "accounts" (uma por rede).
import { db, dbReady } from "@/lib/db";
import { encrypt, decrypt } from "@/lib/secure";

export const PLATFORMS = ["tiktok", "instagram", "youtube"];
const PALETTE = ["#3fe0ff", "#ff9a1f", "#c13584", "#7cf29a", "#b48cff", "#ff5c7a", "#ffd23a"];
const PUBLIC = "id,platform,external_id,label,nickname,color,picture,is_default,created_at,updated_at";

// id externo de cada rede (o que diferencia duas contas da mesma rede)
export function externalId(platform, s) {
  if (platform === "tiktok") return s.open_id;
  if (platform === "instagram") return s.ig_id;
  if (platform === "youtube") return s.channel_id;
  return null;
}

let migrated = false;
// Copia as contas da tabela antiga, uma vez (as chaves continuam criptografadas com a mesma TOKEN_KEY).
async function migrateLegacy() {
  if (migrated) return;
  migrated = true;
  const { count, error } = await db().from("hub_accounts").select("id", { count: "exact", head: true });
  if (error || count > 0) return;
  const { data: old } = await db().from("accounts").select("*");
  for (const a of old || []) {
    try {
      const s = decrypt(a.secret);
      const ext = externalId(a.platform, s);
      if (!ext) continue;
      await db().from("hub_accounts").upsert({
        platform: a.platform, external_id: String(ext), label: a.label, picture: a.picture,
        secret: a.secret, is_default: true, color: PALETTE[PLATFORMS.indexOf(a.platform)],
      }, { onConflict: "platform,external_id" });
    } catch {}
  }
}

export async function listHubAccounts() {
  if (!dbReady()) return [];
  await migrateLegacy();
  const { data, error } = await db().from("hub_accounts").select(PUBLIC).order("platform").order("created_at");
  if (error) throw new Error(error.message);
  return data || [];
}

function unpack(row) {
  if (!row) return null;
  const { secret, ...pub } = row;
  return { ...pub, ...decrypt(secret) };
}

export async function getHubAccount(id) {
  await migrateLegacy();
  const { data, error } = await db().from("hub_accounts").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return unpack(data);
}

// Conta padrão da rede (usada quando um post não diz qual conta).
export async function getDefaultAccount(platform) {
  await migrateLegacy();
  const { data, error } = await db().from("hub_accounts").select("*").eq("platform", platform)
    .order("is_default", { ascending: false }).order("created_at").limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  return unpack(data);
}

export async function saveHubAccount(platform, { label, picture, ...secret }) {
  const ext = externalId(platform, secret);
  if (!ext) throw new Error("Conta sem identificador.");
  await migrateLegacy();
  const { data: existing } = await db().from("hub_accounts").select("id").eq("platform", platform).eq("external_id", String(ext)).maybeSingle();
  if (existing) {
    const { error } = await db().from("hub_accounts").update({
      label: label || null, picture: picture || null, secret: encrypt(secret), updated_at: new Date().toISOString(),
    }).eq("id", existing.id);
    if (error) throw new Error(error.message);
    return existing.id;
  }
  const { count } = await db().from("hub_accounts").select("id", { count: "exact", head: true });
  const { count: same } = await db().from("hub_accounts").select("id", { count: "exact", head: true }).eq("platform", platform);
  const { data, error } = await db().from("hub_accounts").insert({
    platform, external_id: String(ext), label: label || null, picture: picture || null,
    secret: encrypt(secret), is_default: !same, color: PALETTE[(count || 0) % PALETTE.length],
  }).select("id").single();
  if (error) throw new Error(error.message);
  return data.id;
}

export async function updateHubSecret(id, secret) {
  const { error } = await db().from("hub_accounts").update({ secret: encrypt(secret), updated_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function updateHubMeta(id, { nickname, color, is_default }) {
  const patch = { updated_at: new Date().toISOString() };
  if (typeof nickname === "string") patch.nickname = nickname.trim().slice(0, 40) || null;
  if (typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color)) patch.color = color;
  if (is_default === true) {
    const { data: acc } = await db().from("hub_accounts").select("platform").eq("id", id).maybeSingle();
    if (!acc) throw new Error("Conta não encontrada.");
    await db().from("hub_accounts").update({ is_default: false }).eq("platform", acc.platform);
    patch.is_default = true;
  }
  const { data, error } = await db().from("hub_accounts").update(patch).eq("id", id).select(PUBLIC).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

export async function deleteHubAccount(id) {
  const { data, error } = await db().from("hub_accounts").delete().eq("id", id).select("platform,is_default").maybeSingle();
  if (error) throw new Error(error.message);
  if (data?.is_default) {   // passa o "padrão" para a próxima conta da mesma rede
    const { data: next } = await db().from("hub_accounts").select("id").eq("platform", data.platform).order("created_at").limit(1).maybeSingle();
    if (next) await db().from("hub_accounts").update({ is_default: true }).eq("id", next.id);
  }
  return Boolean(data);
}

export function accountName(a) {
  return a?.nickname || a?.label || a?.platform || "conta";
}

// Chave de destino dentro de post.platforms: "instagram" (conta padrão) ou "instagram:<id da conta>".
export function parseTarget(key) {
  const [kind, accountId] = String(key).split(":");
  return { kind, accountId: accountId || null, platform: kind === "instagram_story" ? "instagram" : kind };
}
