import { NextResponse } from "next/server";
import { z } from "zod";
import { getActiveOrg } from "@/lib/auth";
import { startApplication } from "@/lib/start-application";

const startSchema = z.object({
  grantId: z.string().min(1),
  profileId: z.string().min(1),
  autopilot: z.boolean().optional(),
  focusNotes: z.string().optional(),
});

/** POST /api/applications/start — start one application (the logic lives in lib/start-application). */
export async function POST(req: Request): Promise<NextResponse> {
  try {
    const { user, orgId, role } = await getActiveOrg();
    const parsed = startSchema.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: "Invalid input" }, { status: 400 });
    const result = await startApplication({ organisationId: orgId, userId: String(user.id), role }, parsed.data);
    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    console.error("[APPLICATION_START]", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
