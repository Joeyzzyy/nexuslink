import { randomBytes } from "crypto";
import { getSessionCustomer } from "@/lib/booking/auth";
import { getSupabase } from "@/lib/booking/db";
import {
  ADVANCED_SELECTABLE_SECTION_KEY_SET,
  ADVANCED_SELECTION_VERSION,
  BASIC_RESUME_SECTION_KEY,
} from "@/lib/interview/shared-questions";
import { TEST_INTERVIEW_MARKER } from "@/lib/interview/test-mode";
import { getActiveSubscription } from "@/lib/interview/plans";
import { getAnswerCountsByInterview } from "@/lib/interview/store";

export const dynamic = "force-dynamic";

export const INTERVIEW_BUCKET = "interview-videos";

/** GET 當前用戶的面試列表 */
export async function GET(request: Request) {
  const customer = await getSessionCustomer(request);
  if (!customer) return Response.json({ error: "請先登入" }, { status: 401 });
  const supabase = getSupabase();
  if (!supabase) return Response.json({ error: "數據庫未配置" }, { status: 503 });

  const { data, error } = await supabase
    .from("interviews")
    .select("id, token, worker_name, status, report, plan, sections, cv, created_at, completed_at")
    .eq("customer_id", customer.id)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) return Response.json({ error: "讀取失敗" }, { status: 500 });
  // 進行中/待開始的面試附作答題數，供列表顯示續答進度
  const openIds = (data || [])
    .filter((iv) => iv.status === "pending" || iv.status === "in_progress")
    .map((iv) => iv.id as string);
  const counts = await getAnswerCountsByInterview(openIds);
  const interviews = (data || []).map((iv) => ({ ...iv, answeredCount: counts[iv.id as string] || 0 }));
  return Response.json({ interviews });
}

/**
 * POST 發起面試（multipart/form-data，歸屬當前用戶）：
 * workerName + plan（basic|advanced，缺省 basic）+ sections（advanced 章節 key，逗號分隔，可選）
 * + resume（PDF/TXT 文件，可選）+ resumeText（可選，覆蓋提取結果）
 * 返回工人端連結 token。
 *
 * 付費門檻：需有效訂閱（Basic $199/月 / Advanced $399/月）；
 * advanced 計劃需要 advanced 訂閱，且簡歷非必填（自製 CV 唔使簡歷）。
 */
export async function POST(request: Request) {
  const customer = await getSessionCustomer(request);
  if (!customer) return Response.json({ error: "請先登入" }, { status: 401 });
  const supabase = getSupabase();
  if (!supabase) return Response.json({ error: "數據庫未配置" }, { status: 503 });

  // ---- 訂閱校驗（AI 面試為付費功能） ----
  const subscription = await getActiveSubscription(customer.id);
  if (!subscription) {
    return Response.json(
      { error: "人工智能面試為付費功能，請先訂閱基本計劃（每月港幣 199 元）或進階計劃（每月港幣 399 元）", code: "SUBSCRIPTION_REQUIRED" },
      { status: 402 }
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "請求格式錯誤" }, { status: 400 });
  }

  const maidNo = String(form.get("maidNo") || "").trim().slice(0, 80);
  const testMode = String(form.get("testMode") || "") === "1";
  const workerName = String(form.get("workerName") || "").trim() || (testMode ? "流程測試" : "");
  if (!workerName) {
    return Response.json({ error: "請填寫工人姓名" }, { status: 400 });
  }

  // 計劃類型：advanced 需 advanced 訂閱；快速測試一律走 Basic 兩題流程
  const plan = !testMode && form.get("plan") === "advanced" ? "advanced" : "basic";
  if (plan === "advanced" && subscription.plan !== "advanced") {
    return Response.json(
      { error: "自製履歷面試需要進階計劃（每月港幣 399 元），請升級訂閱", code: "PLAN_UPGRADE_REQUIRED" },
      { status: 403 }
    );
  }

  // Advanced 23 個分類全部可選，另可加選「基本核實履歷」；版本標記用來區分「全部不選」與舊面試空數組。
  let sections: string[] | null = null;
  if (testMode) {
    sections = [TEST_INTERVIEW_MARKER];
  } else if (plan === "advanced") {
    const raw = String(form.get("sections") || "");
    const picked = [...new Set(
      raw
        .split(",")
        .map((s) => s.trim())
        .filter((s) => ADVANCED_SELECTABLE_SECTION_KEY_SET.has(s) || s === BASIC_RESUME_SECTION_KEY)
    )];
    sections = [ADVANCED_SELECTION_VERSION, ...picked];
  }

  let resumeText = String(form.get("resumeText") || "").trim();
  const resumeFile = form.get("resume");
  const hasResumeFile = resumeFile instanceof File && resumeFile.size > 0;
  // 簡歷必填：basic（核實 CV）冇簡歷無法做匹配分析；advanced（自製 CV）由問答生成 CV，簡歷可選
  if (!testMode && plan === "basic" && !hasResumeFile && !resumeText) {
    return Response.json(
      { error: "請上傳工人履歷（可攜式檔案或純文字檔）或貼上履歷文字，未有履歷不能發起核實履歷面試" },
      { status: 400 }
    );
  }
  let resumeFilePath: string | null = null;

  // 上傳簡歷原件 + 提取文字（PDF/TXT）
  if (hasResumeFile) {
    if (resumeFile.size > 4 * 1024 * 1024) {
      return Response.json({ error: "履歷檔案不能超過 4 兆字節" }, { status: 400 });
    }
    const ext = resumeFile.name.split(".").pop()?.toLowerCase() || "bin";
    resumeFilePath = `resumes/${Date.now()}-${randomBytes(4).toString("hex")}.${ext}`;
    const buf = Buffer.from(await resumeFile.arrayBuffer());
    const { error: upErr } = await supabase.storage
      .from(INTERVIEW_BUCKET)
      .upload(resumeFilePath, buf, { contentType: resumeFile.type });
    if (upErr) {
      console.error("[interview] 簡歷上傳失敗:", upErr);
      return Response.json({ error: "簡歷上傳失敗" }, { status: 500 });
    }

    if (!resumeText) {
      if (ext === "txt") {
        resumeText = buf.toString("utf-8").slice(0, 20000);
      } else if (ext === "pdf") {
        try {
          const { extractText } = await import("unpdf");
          const { text } = await extractText(new Uint8Array(buf), { mergePages: true });
          resumeText = String(text).slice(0, 20000);
        } catch (e) {
          console.error("[interview] PDF 提取失敗:", e);
        }
      }
    }
  }

  const token = randomBytes(16).toString("hex");
  const { data, error } = await supabase
    .from("interviews")
    .insert({
      token,
      maid_no: maidNo || null,
      worker_name: workerName,
      resume_text: resumeText || (testMode ? "測試模式：專用快速測試面試" : null),
      resume_file_path: resumeFilePath,
      customer_id: customer.id,
      plan,
      sections,
      // Basic 與 Advanced 統一走實時逐題模式（2026-10 v3）
      mode: "per-question",
    })
    .select("id, token")
    .single();
  if (error || !data) {
    console.error("[interview] 創建面試失敗:", error);
    return Response.json({ error: "創建失敗" }, { status: 500 });
  }
  return Response.json({ token: data.token, id: data.id }, { status: 201 });
}
