// Ponte com o código antigo: agora as contas ficam em hub_accounts (várias por rede).
import { dbReady } from "@/lib/db";
import { isAdmin } from "@/lib/admin";
import {
  saveHubAccount, getDefaultAccount, listHubAccounts, updateHubSecret,
} from "@/lib/hub/accounts";

// Guarda a conta no banco, só quando quem conectou é o administrador (senha do estúdio).
export async function saveAccountIfAdmin(platform, data) {
  if (!dbReady() || !(await isAdmin())) return false;
  try {
    await saveHubAccount(platform, data);
    return true;
  } catch (e) {
    console.error("[accounts] falha ao salvar", platform, e.message);
    return false;
  }
}

// Conta padrão da rede.
export async function getAccount(platform) {
  return getDefaultAccount(platform);
}

export async function updateAccountSecret(accountId, secret) {
  return updateHubSecret(accountId, secret);
}

export async function listAccounts() {
  return listHubAccounts();
}

// Conta padrão para quem entrou com a senha (deixa qualquer aparelho usar as redes).
export async function adminAccount(platform) {
  try {
    if (!dbReady() || !(await isAdmin())) return null;
    return await getDefaultAccount(platform);
  } catch {
    return null;
  }
}

// Sair de uma rede pelo menu antigo só apaga o cookie deste navegador.
// Remover uma conta do Hub é feito em Conexões (botão Remover).
export async function deleteAccountIfAdmin() {
  return false;
}
