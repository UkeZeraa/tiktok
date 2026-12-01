import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/admin";
import { createPost, listPosts, PostError } from "@/lib/hub/posts";

export const dynamic = "force-dynamic";
const deny = () => NextResponse.json({ error: "Entre com a senha do estúdio." }, { status: 401 });

export async function GET(request) {
  if (!(await isAdmin())) return deny();
  const u = new URL(request.url);
  try {
    return NextResponse.json({ posts: await listPosts({ from: u.searchParams.get("from"), to: u.searchParams.get("to") }) });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

export async function POST(request) {
  if (!(await isAdmin())) return deny();
  try {
    return NextResponse.json({ post: await createPost(await request.json(), "painel") });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: e instanceof PostError ? 400 : 500 });
  }
}
