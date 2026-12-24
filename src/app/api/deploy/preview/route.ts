import { NextRequest, NextResponse } from "next/server";
import { getDeploymentStatus } from "@/lib/github";
import { requireAdmin } from "@/lib/admin-session";

export async function GET(req: NextRequest) {
  const refused = await requireAdmin(req);
  if (refused) return refused;

  const prNumber = req.nextUrl.searchParams.get("prNumber");

  if (!prNumber) {
    return NextResponse.json(
      { error: "prNumber is required" },
      { status: 400 }
    );
  }

  const status = await getDeploymentStatus(Number(prNumber));
  return NextResponse.json(status);
}
