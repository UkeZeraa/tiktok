import { isOurFile } from "@/lib/storage";
import { getSession } from "@/lib/tiktok";
import { getIgSession } from "@/lib/instagram";
import { getYtSession } from "@/lib/youtube";
import { isAdmin } from "@/lib/admin";

// Qualquer rede conectada libera o uso do armazenamento temporário.
export async function anySession() {
  return (await isAdmin()) || (await getSession()) || (await getIgSession()) || (await getYtSession());
}

// Arquivo guardado por este site (Vercel Blob ou Cloudflare R2).
export function isOurBlob(url) {
  return isOurFile(url);
}
