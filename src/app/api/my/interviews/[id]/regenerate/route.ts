import { getSessionCustomer } from "@/lib/booking/auth";
import { regenerateInterviewOutputs } from "@/lib/interview/regenerate";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
export const preferredRegion = "sin1";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const customer = await getSessionCustomer(request);
  if (!customer) return Response.json({ error: "請先登入" }, { status: 401 });
  const { id } = await params;
  try {
    const result = await regenerateInterviewOutputs(id, customer.id);
    return Response.json({ ok: true, generationErrors: result.generationErrors });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "重新生成失敗" }, { status: 500 });
  }
}
