import { getSessionCustomer } from "@/lib/booking/auth";
import { getSupabase } from "@/lib/booking/db";
import { generateQuestionAssets } from "@/lib/interview/tts";
import { toUserMessage } from "@/lib/interview/ai-errors";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const preferredRegion = "sin1";

/** PUT 更新問題 { question?, focus?, sortOrder?, active? }（僅限本人題目） */
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const customer = await getSessionCustomer(request);
  if (!customer) return Response.json({ error: "請先登入" }, { status: 401 });
  const supabase = getSupabase();
  if (!supabase) return Response.json({ error: "數據庫未配置" }, { status: 503 });

  const { id } = await params;
  let body: { question?: string; focus?: string | null; sortOrder?: number; active?: boolean };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "請求格式錯誤" }, { status: 400 });
  }

  // 公共題庫不可被單一 agency 全局修改；active 覆寫只保存為該 agency 的模板偏好。
  const { data: target } = await supabase
    .from("interview_questions")
    .select("id, customer_id, category")
    .eq("id", id)
    .maybeSingle();
  if (target && !target.customer_id) {
    if (target.category === "basic-info" || String(target.category || "").startsWith("adv-")) {
      return Response.json({ error: "Advanced 主體及基本資料為必做，不能停用" }, { status: 400 });
    }
    if (typeof body.active !== "boolean" || Object.keys(body).some((key) => key !== "active")) {
      return Response.json({ error: "公共題目只能為自己的模板啟用或停用" }, { status: 400 });
    }
    const { error } = await supabase
      .from("interview_question_preferences")
      .upsert(
        { customer_id: customer.id, question_id: id, active: body.active, updated_at: new Date().toISOString() },
        { onConflict: "customer_id,question_id" }
      );
    if (error) return Response.json({ error: "模板偏好保存失敗" }, { status: 500 });
    return Response.json({ ok: true });
  }

  const update: Record<string, unknown> = {};
  if (body.question !== undefined) {
    if (!body.question.trim()) return Response.json({ error: "問題不能為空" }, { status: 400 });
    update.question = body.question.trim();
  }
  if (body.focus !== undefined) update.focus = body.focus?.trim() || null;
  if (body.sortOrder !== undefined) update.sort_order = body.sortOrder;
  if (body.active !== undefined) update.active = body.active;

  const { error, count } = await supabase
    .from("interview_questions")
    .update(update, { count: "exact" })
    .eq("id", id)
    .eq("customer_id", customer.id);
  if (error) return Response.json({ error: "更新失敗" }, { status: 500 });
  if (count === 0) return Response.json({ error: "題目不存在" }, { status: 404 });

  // 問題文字有變更 → 重新生成譯文 + 音頻（失敗唔影響更新，但 warning 要透出俾用戶）
  let warning: string | undefined;
  if (body.question !== undefined) {
    try {
      const assets = await generateQuestionAssets(id, update.question as string);
      if (assets.warnings.length) warning = assets.warnings.join("\n\n");
    } catch (e) {
      console.error("[questions] 翻譯/語音生成失敗（不影響更新）:", e);
      warning = toUserMessage(e);
    }
  }
  return Response.json({ ok: true, ...(warning ? { warning } : {}) });
}

/** DELETE 刪除問題（硬刪除；已作答記錄有問題快照，不受影響） */
export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const customer = await getSessionCustomer(request);
  if (!customer) return Response.json({ error: "請先登入" }, { status: 401 });
  const supabase = getSupabase();
  if (!supabase) return Response.json({ error: "數據庫未配置" }, { status: 503 });

  const { id } = await params;
  const { error, count } = await supabase
    .from("interview_questions")
    .delete({ count: "exact" })
    .eq("id", id)
    .eq("customer_id", customer.id);
  if (error) return Response.json({ error: "刪除失敗" }, { status: 500 });
  if (count === 0) return Response.json({ error: "題目不存在" }, { status: 404 });
  return Response.json({ ok: true });
}
