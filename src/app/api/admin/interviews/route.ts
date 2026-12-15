import { randomBytes } from "crypto";
import { getSupabase } from "@/lib/booking/db";
import { adminUnauthorized, isAdminRequest } from "@/lib/booking/admin-auth";
import { getAnswerCountsByInterview } from "@/lib/interview/store";
import { TEST_INTERVIEW_MARKER } from "@/lib/interview/test-mode";

export const dynamic = "force-dynamic";

export const INTERVIEW_BUCKET = "interview-videos";

/** GET 面試列表（含每場作答題數統計） */
export async function GET(request: Request) {
  if (!isAdminRequest(request)) return adminUnauthorized();
  const supabase = getSupabase();
  if (!supabase) return Response.json({ error: "數據庫未配置" }, { status: 503 });
  const { data, error } = await supabase
    .from("interviews")
    .select("id, token, worker_name, status, report, plan, sections, created_at, completed_at")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) return Response.json({ error: "讀取失敗" }, { status: 500 });
  const openIds = (data || [])
    .filter((iv) => iv.status === "pending" || iv.status === "in_progress")
    .map((iv) => iv.id as string);
  const counts = await getAnswerCountsByInterview(openIds);
  const interviews = (data || []).map((iv) => ({ ...iv, answeredCount: counts[iv.id as string] || 0 }));
  return Response.json({ interviews });
}

/**
 * POST 發起面試（multipart/form-data）：
 * workerName + resume（PDF/TXT 文件，可選）+ resumeText（可選，覆蓋提取結果）
 * 返回工人端連結 token。
 */
export async function POST(request: Request) {
  if (!isAdminRequest(request)) return adminUnauthorized();
  const supabase = getSupabase();
  if (!supabase) return Response.json({ error: "數據庫未配置" }, { status: 503 });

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
  // 快速測試面試：只出 2 題基本題，略過履歷要求，但仍保留簽名／自拍／聲明提交校驗
  if (testMode) {
    const token = randomBytes(16).toString("hex");
    const { data, error } = await supabase
      .from("interviews")
      .insert({
        token,
        maid_no: maidNo || null,
        worker_name: workerName,
        resume_text: "測試模式：專用快速測試面試",
        plan: "basic",
        sections: [TEST_INTERVIEW_MARKER],
        mode: "per-question",
      })
      .select("id, token")
      .single();
    if (error || !data) {
      console.error("[interview] 創建測試面試失敗:", error);
      return Response.json({ error: "創建失敗" }, { status: 500 });
    }
    return Response.json({ token: data.token, id: data.id }, { status: 201 });
  }
  let resumeText = String(form.get("resumeText") || "").trim();
  const resumeFile = form.get("resume");
  const hasResumeFile = resumeFile instanceof File && resumeFile.size > 0;
  // 簡歷必填：沒有簡歷，AI 無法做「簡歷 × 回答」匹配分析
  if (!hasResumeFile && !resumeText) {
    return Response.json(
      { error: "請上傳工人履歷（可攜式檔案或純文字檔）或貼上履歷文字，未有履歷不能發起面試" },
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
    .insert({ token, maid_no: maidNo || null, worker_name: workerName, resume_text: resumeText || null, resume_file_path: resumeFilePath })
    .select("id, token")
    .single();
  if (error || !data) {
    console.error("[interview] 創建面試失敗:", error);
    return Response.json({ error: "創建失敗" }, { status: 500 });
  }
  return Response.json({ token: data.token, id: data.id }, { status: 201 });
}
