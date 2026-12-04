import { getSupabase } from "@/lib/booking/db";
import { generateReport } from "./ai";
import { generateCvV2, type TemplateSupplement } from "./cv-v2";
import { restoreFlowState } from "./flow";
import { generateAssessments } from "./scoring";

function errorText(reason: unknown): string {
  return (reason instanceof Error ? reason.message : String(reason)).slice(0, 500);
}

/** Regenerate all post-interview outputs without changing the original answers or completion date. */
export async function regenerateInterviewOutputs(interviewId: string, customerId?: string) {
  const supabase = getSupabase();
  if (!supabase) throw new Error("數據庫未配置");
  let query = supabase.from("interviews").select("*").eq("id", interviewId);
  if (customerId) query = query.eq("customer_id", customerId);
  const { data: interview, error } = await query.maybeSingle();
  if (error || !interview) throw new Error("面試不存在");
  if (interview.mode !== "per-question") throw new Error("舊整場面試請重新提交原流程");

  const { data: answers, error: answersError } = await supabase
    .from("interview_answers")
    .select("question_text, transcript")
    .eq("interview_id", interviewId)
    .order("created_at", { ascending: true });
  if (answersError) throw answersError;
  const qaList = (answers || []).map((row) => ({
    question: row.question_text as string,
    answer: String(row.transcript || "（無轉寫）"),
  }));
  const generationErrors: { stage: string; message: string }[] = [];

  let assessments: Awaited<ReturnType<typeof generateAssessments>> = [];
  try {
    assessments = await generateAssessments(interviewId);
    for (const entry of assessments) {
      if ("tier" in entry && entry.tier === "failed") {
        generationErrors.push({ stage: "assessments", message: `${entry.title}評分失敗` });
      }
    }
  } catch (reason) {
    generationErrors.push({ stage: "assessments", message: errorText(reason) });
  }

  let report;
  try {
    report = await generateReport(interview.worker_name, interview.resume_text || "", qaList);
    if (report.generatedBy === "none") generationErrors.push({ stage: "report", message: report.summary });
    const summary = assessments.map((entry) => {
      if ("counts" in entry) return `DISC 性格：${entry.label}`;
      if (entry.section === "aptitude") {
        return `${entry.title}：${(entry.modules || []).map((m) => `${m.key} ${m.total}/${m.max}`).join("；")}`;
      }
      return `${entry.title}：${entry.total}/${entry.max} 分（${entry.tierLabel}）`;
    }).filter(Boolean).join("；");
    if (summary) report.summary = `${report.summary}\n\n【評分總覽】${summary}`;
  } catch (reason) {
    generationErrors.push({ stage: "report", message: errorText(reason) });
    report = {
      score: null,
      summary: "整體報告生成失敗，請重試。",
      strengths: [],
      concerns: [],
      resumeMatch: "",
      recommendation: "",
      generatedBy: "none" as const,
    };
  }

  let cv = null;
  if (interview.plan === "advanced") {
    try {
      const state = restoreFlowState(interview.flow_state);
      cv = await generateCvV2(interview.worker_name, qaList, {
        supplement: (state.supplement.data || {}) as TemplateSupplement,
        maidNo: interview.maid_no || `INT-${interview.id.slice(0, 8).toUpperCase()}`,
        interviewDate: String(interview.created_at).slice(0, 10),
        photos: interview.photos || [],
      });
    } catch (reason) {
      generationErrors.push({ stage: "cv", message: errorText(reason) });
    }
  }

  const { error: updateError } = await supabase
    .from("interviews")
    .update({ report, cv, assessments, generation_errors: generationErrors })
    .eq("id", interviewId);
  if (updateError) throw updateError;
  return { generationErrors };
}
