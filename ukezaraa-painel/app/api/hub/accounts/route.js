import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { dbReady } from "@/lib/db";
import { listHubAccounts } from "@/lib/hub/accounts";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Entre com a senha do estúdio." }, { status: 401 });
  if (!dbReady()) return NextResponse.json({ db: false, accounts: [] });
  try { return NextResponse.json({ db: true, accounts: await listHubAccounts() }); }
  catch (e) { return NextResponse.json({ db: true, accounts: [], error: e.message.includes("hub_accounts") ? "Rode o arquivo supabase/hub.sql no Supabase." : e.message }); }
}
