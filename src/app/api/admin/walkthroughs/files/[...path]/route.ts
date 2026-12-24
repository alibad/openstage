import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/admin-session";
import { storedPath } from "@/lib/walkthroughs/manifest";
import { readStored } from "@/lib/walkthroughs/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PASS_ON = ["content-type", "content-length", "content-range", "etag", "last-modified"];

/**
 * One stored file, for a signed-in admin: a film, its captions or narration, or
 * the live tour's player. Every request is checked, not only the page that
 * links here.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
  const refused = await requireAdmin(req);
  if (refused) return refused;

  const path = storedPath((await params).path);
  if (!path) return NextResponse.json({ error: "Not found." }, { status: 404 });

  // Browsers seek in a film by asking for part of it, and Safari will not play
  // one that ignores the request.
  const asked: Record<string, string> = { "accept-encoding": "identity" };
  for (const name of ["range", "if-range", "if-none-match"]) {
    const value = req.headers.get(name);
    if (value) asked[name] = value;
  }

  let found;
  try {
    found = await readStored(path, asked);
  } catch (error) {
    console.error("[walkthroughs] file read failed:", path, (error as Error)?.message);
    return NextResponse.json({ error: "The file could not be read." }, { status: 502 });
  }
  if (!found) return NextResponse.json({ error: "Not found." }, { status: 404 });

  const headers = new Headers({
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex",
    "Accept-Ranges": "bytes",
    // A film's address names its content, so it can be kept. The rest is checked
    // against the store each time. Never kept anywhere but this browser.
    "Cache-Control": req.nextUrl.searchParams.has("v") ? "private, max-age=86400" : "private, no-cache",
  });

  for (const name of PASS_ON) {
    const value = found.headers.get(name);
    if (value) headers.set(name, value);
  }
  const code = found.statusCode === 304 ? 304 : headers.has("content-range") ? 206 : 200;
  return new NextResponse(found.stream as unknown as BodyInit | null, { status: code, headers });
}
