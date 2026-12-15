import { getSupabase } from "@/lib/booking/db";
import { INTERVIEW_BUCKET } from "@/app/api/admin/interviews/route";
import {
  buildInterviewFlow,
  deriveResumeStateFromAnswers,
  isValidEmployerCount,
  restoreFlowState,
  sanitizeWorkerQuestion,
  type FlowLanguage,
  type FlowStep,
} from "@/lib/interview/flow";
import {
  getAnswerProgress,
  getInterviewByToken,
  getQuestionsForInterview,
  getRuntimeLoopDefinitions,
} from "@/lib/interview/store";

export const dynamic = "force-dynamic";

const TOKEN_RE = /^[a-f0-9]{32}$/;
const MAX_PATCH_BYTES = 16 * 1024;
const LANGS: FlowLanguage[] = ["en", "id", "tl", "zh", "yue"];
const STEPS: FlowStep[] = ["perq", "employerCount", "memoryWait", "supplement", "photos", "attestation"];

async function findInterview(token: string) {
  if (!TOKEN_RE.test(token)) return null;
  return getInterviewByToken(token);
}

/** GET /api/interview/[token] — 面試信息 + 脫敏題目 + runtimeKey 進度 + 可恢復流程狀態。 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const interview = await findInterview(token);
  if (!interview) return Response.json({ error: "連結不存在或已失效" }, { status: 404 });
  const supabase = getSupabase();
  if (!supabase) return Response.json({ error: "服務暫時不可用" }, { status: 503 });

  const questions = await getQuestionsForInterview(interview);
  const progress = await getAnswerProgress(interview.id);

  // 斷點續答：無保存進度（舊 v3 面試 flow_state={}）但已有作答時，按作答記錄推導續答位置。
  let flowState = restoreFlowState(interview.flow_state);
  const hasSavedProgress = Boolean(
    interview.flow_state &&
    typeof interview.flow_state === "object" &&
    !Array.isArray(interview.flow_state) &&
    Object.keys(interview.flow_state).length > 0
  );
  if (!hasSavedProgress && (interview.mode || "continuous") === "per-question") {
    const { data: answerRows } = await supabase
      .from("interview_answers")
      .select("question_id, runtime_key, attempt")
      .eq("interview_id", interview.id);
    const derived = deriveResumeStateFromAnswers({
      questions,
      plan: interview.plan === "advanced" ? "advanced" : "basic",
      answers: answerRows || [],
      loopDefinitions: getRuntimeLoopDefinitions(questions),
      base: flowState,
    });
    if (derived) flowState = derived;
  }

  // 批量生成 TTS 音頻簽名 URL（1 小時）；動態雇主題另有 token TTS route。
  const allPaths = [
    ...questions.flatMap((q) => Object.values(q.audio || {})),
    ...(interview.photos || []).map((p) => p.path),
  ].filter(Boolean);
  const urlMap = new Map<string, string>();
  if (allPaths.length > 0) {
    const { data: signed } = await supabase.storage
      .from(INTERVIEW_BUCKET)
      .createSignedUrls(allPaths, 3600);
    for (const s of signed || []) {
      if (s.path && s.signedUrl) urlMap.set(s.path, s.signedUrl);
    }
  }

  return Response.json(
    {
      workerName: interview.worker_name,
      maidNo: interview.maid_no || null,
      status: interview.status,
      mode: interview.mode || "continuous",
      plan: interview.plan || "basic",
      photos: (interview.photos || []).map((p) => ({ ...p, url: urlMap.get(p.path) || null })),
      questions: questions.map((q) => {
        const audioUrls: Record<string, string> = {};
        for (const [lang, path] of Object.entries(q.audio || {})) {
          const url = urlMap.get(path);
          if (url) audioUrls[lang] = url;
        }
        return { ...sanitizeWorkerQuestion(q), audio: audioUrls };
      }),
      progress,
      flowState,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

/**
 * PATCH /api/interview/[token]
 * 僅保存可恢復進度；memory answeredAt/delaySeconds 只能由 answer 服務端寫入。
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const interview = await findInterview(token);
  if (!interview) return Response.json({ error: "連結不存在或已失效" }, { status: 404 });
  if (interview.status === "completed" || interview.status === "processing") {
    return Response.json({ error: "面試已提交，不能修改進度" }, { status: 409 });
  }
  const supabase = getSupabase();
  if (!supabase) return Response.json({ error: "服務暫時不可用" }, { status: 503 });

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_PATCH_BYTES) {
    return Response.json({ error: "進度資料過大" }, { status: 413 });
  }
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_PATCH_BYTES) {
    return Response.json({ error: "進度資料過大" }, { status: 413 });
  }
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("object expected");
    body = parsed as Record<string, unknown>;
  } catch {
    return Response.json({ error: "請求格式錯誤" }, { status: 400 });
  }
  const allowed = new Set(["currentIndex", "employerCount", "lang", "step", "supplement", "photos"]);
  if (Object.keys(body).some((key) => !allowed.has(key)) || Object.keys(body).length === 0) {
    return Response.json({ error: "包含不允許的進度欄位" }, { status: 400 });
  }

  const plan = interview.plan === "advanced" ? "advanced" : "basic";
  const previous = restoreFlowState(interview.flow_state);
  const employerCount = body.employerCount === undefined ? previous.employerCount : body.employerCount;
  if (employerCount !== null && !isValidEmployerCount(plan, employerCount)) {
    return Response.json({ error: `此計劃前僱主數量須為 0–${plan === "advanced" ? 4 : 10}` }, { status: 400 });
  }
  if (body.currentIndex !== undefined &&
      (typeof body.currentIndex !== "number" || !Number.isInteger(body.currentIndex) || body.currentIndex < 0)) {
    return Response.json({ error: "無效題目位置" }, { status: 400 });
  }
  if (body.lang !== undefined && !LANGS.includes(body.lang as FlowLanguage)) {
    return Response.json({ error: "無效語言" }, { status: 400 });
  }
  if (body.step !== undefined && !STEPS.includes(body.step as FlowStep)) {
    return Response.json({ error: "無效流程階段" }, { status: 400 });
  }
  if ((body.step === "photos" || body.step === "supplement") && plan !== "advanced") {
    return Response.json({ error: "此計劃不支持該流程階段" }, { status: 400 });
  }

  const questions = await getQuestionsForInterview(interview);
  const flowLength = buildInterviewFlow({
    questions,
    plan,
    employerCount,
    loopDefinitions: getRuntimeLoopDefinitions(questions),
  }).length;
  if (typeof body.currentIndex === "number" && body.currentIndex > flowLength) {
    return Response.json({ error: "題目位置超出範圍" }, { status: 400 });
  }

  let supplement = previous.supplement;
  if (body.supplement !== undefined) {
    if (!body.supplement || typeof body.supplement !== "object" || Array.isArray(body.supplement)) {
      return Response.json({ error: "無效補充資料狀態" }, { status: 400 });
    }
    const value = body.supplement as Record<string, unknown>;
    if (!["pending", "in_progress", "completed"].includes(String(value.status))) {
      return Response.json({ error: "無效補充資料狀態" }, { status: 400 });
    }
    if (value.data !== undefined && value.data !== null &&
        (typeof value.data !== "object" || Array.isArray(value.data))) {
      return Response.json({ error: "補充資料須為物件" }, { status: 400 });
    }
    supplement = {
      status: value.status as typeof supplement.status,
      data: value.data === undefined ? supplement.data : value.data as Record<string, unknown> | null,
    };
  }

  let photos = interview.photos || [];
  if (body.photos !== undefined) {
    if (!Array.isArray(body.photos) || body.photos.length > 6) {
      return Response.json({ error: "無效照片資料" }, { status: 400 });
    }
    const validated: typeof photos = [];
    for (const value of body.photos) {
      const item = value && typeof value === "object" ? value as Record<string, unknown> : {};
      const path = typeof item.path === "string" ? item.path : "";
      const kind = typeof item.kind === "string" ? item.kind : "";
      if (!path.startsWith(`photos/${interview.id}/`) || !["applicant", "dish", "work"].includes(kind)) {
        return Response.json({ error: "無效照片資料" }, { status: 400 });
      }
      validated.push({
        kind,
        path,
        label: typeof item.label === "string" ? item.label.slice(0, 200) : "",
      });
    }
    photos = validated;
  }

  const next = restoreFlowState({
    ...previous,
    currentIndex: body.currentIndex === undefined ? previous.currentIndex : body.currentIndex,
    employerCount,
    lang: body.lang === undefined ? previous.lang : body.lang,
    step: body.step === undefined ? previous.step : body.step,
    supplement,
    memory: previous.memory, // 明確保留服務端記憶時間線
  });
  const { data, error } = await supabase
    .from("interviews")
    .update({ flow_state: next, status: "in_progress", photos })
    .eq("id", interview.id)
    .in("status", ["pending", "in_progress"])
    .select("status")
    .maybeSingle();
  if (error) {
    console.error("[interview] 進度保存失敗:", error);
    return Response.json({ error: "進度保存失敗，請重試" }, { status: 500 });
  }
  if (!data) return Response.json({ error: "面試已提交，不能修改進度" }, { status: 409 });
  return Response.json({ ok: true, status: data.status, flowState: next });
}
