import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/admin-session";
import { toWalkthroughs } from "@/lib/walkthroughs/manifest";
import { readManifest, storeId } from "@/lib/walkthroughs/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** What there is to watch, for a signed-in admin. */
export async function GET(req: NextRequest) {
  const refused = await requireAdmin(req);
  if (refused) return refused;
  if (!storeId()) {
    return NextResponse.json({ error: "The walkthrough store is not connected." }, { status: 503 });
  }

  let manifest;
  try {
    manifest = await readManifest();
  } catch (error) {
    console.error("[walkthroughs] manifest read failed:", (error as Error)?.message);
    return NextResponse.json({ error: "The walkthrough store could not be read." }, { status: 502 });
  }

  const res = NextResponse.json({ walkthroughs: manifest && toWalkthroughs(manifest) });
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}
