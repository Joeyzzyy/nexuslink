import { getSupabase } from "@/lib/booking/db";
import { INTERVIEW_BUCKET } from "@/app/api/admin/interviews/route";
import { transcribeAudio, transcribeVideo } from "@/lib/interview/ai";
import {
  getMemoryRuntimeItems,
  getMemoryTiming,
  restoreFlowState,
  type InterviewFlowState,
} from "@/lib/interview/flow";
import {
  buildRuntimeFlowForInterview,
  getInterviewByToken,
  getQuestionsForInterview,
} from "@/lib/interview/store";

export const dynamic = "force-dynamic";
export const maxDuration = 120;
export const preferredRegion = "sin1";

const MAX_BODY_BYTES = 32 * 1024;

/** 逐題作答：服務端按 token + plan + runtimeKey 重新找到題目，不信任客戶端題文。 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  if (!/^[a-f0-9]{32}$/.test(token)) return Response.json({ error: "連結不存在" }, { status: 404 });
  const supabase = getSupabase();
  if (!supabase) return Response.json({ error: "服務暫時不可用" }, { status: 503 });
  const interview = await getInterviewByToken(token);
  if (!interview) return Response.json({ error: "連結不存在" }, { status: 404 });
  if (interview.status === "completed" || interview.status === "processing") {
    return Response.json({ error: "面試已提交" }, { status: 409 });
  }
  if (interview.mode !== "per-question") {
    return Response.json({ error: "此面試模式不支持逐題作答" }, { status: 400 });
  }

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_BODY_BYTES) return Response.json({ error: "請求資料過大" }, { status: 413 });
  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    return Response.json({ error: "請求資料過大" }, { status: 413 });
  }
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(rawBody);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("object expected");
    body = parsed as Record<string, unknown>;
  } catch {
    return Response.json({ error: "請求格式錯誤" }, { status: 400 });
  }

  const questionId = typeof body.questionId === "string" ? body.questionId : "";
  const runtimeKey = typeof body.runtimeKey === "string" ? body.runtimeKey : "";
  const videoPath = typeof body.videoPath === "string" ? body.videoPath : "";
  const audioPath = typeof body.audioPath === "string" ? body.audioPath : "";
  const choice = typeof body.choice === "string" ? body.choice : "";
  if (!questionId || !runtimeKey || runtimeKey.length > 96) {
    return Response.json({ error: "缺少題目參數" }, { status: 400 });
  }

  const questions = await getQuestionsForInterview(interview);
  const state = restoreFlowState(interview.flow_state);
  const regularItems = buildRuntimeFlowForInterview(interview, questions, state.employerCount);
  const memoryItems = getMemoryRuntimeItems(questions);
  const item = regularItems.find((candidate) => candidate.runtimeKey === runtimeKey) ||
    (memoryItems.recall?.runtimeKey === runtimeKey ? memoryItems.recall : null);
  if (!item || item.qid !== questionId) {
    return Response.json({ error: "題目不屬於此面試或目前雇主數量" }, { status: 400 });
  }
  const attempt = body.attempt === undefined ? item.attempt : body.attempt;
  if (attempt !== item.attempt || !Number.isInteger(attempt)) {
    return Response.json({ error: "無效作答次數" }, { status: 400 });
  }

  if (item.kind === "choice") {
    if (!/^[A-D]$/.test(choice) || !item.rubric?.options?.some((option) => option.key === choice)) {
      return Response.json({ error: "選擇題答案須為有效 A–D 選項" }, { status: 400 });
    }
  } else {
    if (choice || !videoPath) return Response.json({ error: "缺少作答錄製" }, { status: 400 });
  }
  const expectedPathPrefix = `videos/${interview.id}/q/${runtimeKey}-a${item.attempt}.`;
  if (videoPath && (videoPath.length > 300 || !videoPath.startsWith(expectedPathPrefix))) {
    return Response.json({ error: "無效視頻" }, { status: 400 });
  }
  if (audioPath && (audioPath.length > 300 || !audioPath.startsWith(expectedPathPrefix))) {
    return Response.json({ error: "無效音頻" }, { status: 400 });
  }

  // answeredAt 以請求到達服務端為準，不把轉寫等候時間推遲到記憶計時之外。
  const receivedAt = new Date();
  const isInstruction = item.role === "memory-instruction";
  const isRecall = item.role === "memory-delayed";
  let recallTiming: ReturnType<typeof getMemoryTiming> | null = null;
  if (isRecall) {
    if (!memoryItems.instruction || state.memory.recallRuntimeKey !== runtimeKey || !state.memory.answeredAt) {
      return Response.json({ error: "尚未完成立即複述，不能作答延遲回憶" }, { status: 409 });
    }
    recallTiming = getMemoryTiming(state.memory.answeredAt, receivedAt.getTime());
    if (recallTiming.status === "waiting") {
      return Response.json(
        { error: "延遲回憶尚未開始", retryAfterSeconds: recallTiming.remainingSeconds },
        { status: 409 }
      );
    }
  }

  // DISC 直接保存 key；其他題目音頻優先，失敗回落視頻轉寫。
  let transcript = choice || "";
  if (audioPath) {
    const { data: audioData, error: dlErr } = await supabase.storage
      .from(INTERVIEW_BUCKET)
      .download(audioPath);
    if (dlErr || !audioData) {
      console.error("[answer] 音頻下載失敗（回落視頻轉寫）:", dlErr);
    } else {
      try {
        transcript = await transcribeAudio(
          Buffer.from(await audioData.arrayBuffer()),
          audioPath.split("/").pop() || "answer.wav"
        );
      } catch (e) {
        console.error("[answer] 音頻轉寫失敗（回落視頻轉寫）:", e);
      }
    }
  }
  if (!transcript && videoPath) {
    const { data: videoData, error: dlErr } = await supabase.storage
      .from(INTERVIEW_BUCKET)
      .download(videoPath);
    if (dlErr || !videoData) {
      console.error("[answer] 視頻下載失敗:", dlErr);
    } else {
      try {
        transcript = await transcribeVideo(
          Buffer.from(await videoData.arrayBuffer()),
          videoPath.split("/").pop() || "answer.webm",
          videoData.type
        );
      } catch (e) {
        console.error("[answer] 視頻轉寫失敗:", e);
      }
    }
  }

  if (item.kind !== "choice" && !transcript.trim()) {
    return Response.json({ error: "未能識別到有效回答，請重新錄製；系統不會把空白回答當作已完成。" }, { status: 422 });
  }

  // 同一 runtimeKey + attempt 冪等覆蓋；不同合約不再只靠 attempt 區分。
  const { error: deleteError } = await supabase
    .from("interview_answers")
    .delete()
    .eq("interview_id", interview.id)
    .eq("runtime_key", runtimeKey)
    .eq("attempt", item.attempt);
  if (deleteError) {
    console.error("[answer] 舊作答清理失敗:", deleteError);
    return Response.json({ error: "作答保存失敗，請重試" }, { status: 500 });
  }
  const { error: insErr } = await supabase.from("interview_answers").insert({
    interview_id: interview.id,
    question_id: questionId,
    runtime_key: runtimeKey,
    question_text: item.display.slice(0, 500),
    attempt: item.attempt,
    video_path: videoPath || null,
    audio_path: audioPath || null,
    transcript,
    // 主體題只代表已作答，不代表 AI 已核實或通過；評分僅來自 docs 專項 rubric。
    passed: null,
    feedback: null,
  });
  if (insErr) {
    console.error("[answer] 作答落庫失敗:", insErr);
    return Response.json({ error: "作答保存失敗，請重試" }, { status: 500 });
  }

  let nextState: InterviewFlowState = state;
  if (isInstruction && memoryItems.instruction && memoryItems.recall) {
    // 正常重複提交不重置計時；超時後重做整個記憶測試則必須重新計時。
    nextState = state.memory.status === "completed" && !state.memory.timedOut ? state : {
      ...state,
      memory: {
        instructionRuntimeKey: memoryItems.instruction.runtimeKey,
        recallRuntimeKey: memoryItems.recall.runtimeKey,
        // 僅超時後從立即複述重做才重置；一般重交不會延長或縮短原計時。
        answeredAt: state.memory.status === "timeout" || state.memory.timedOut
          ? receivedAt.toISOString()
          : state.memory.answeredAt || receivedAt.toISOString(),
        completedAt: null,
        delaySeconds: null,
        timedOut: false,
        status: "waiting",
      },
    };
  } else if (isRecall && recallTiming) {
    nextState = {
      ...state,
      memory: {
        ...state.memory,
        completedAt: receivedAt.toISOString(),
        delaySeconds: recallTiming.elapsedSeconds,
        timedOut: recallTiming.status === "timeout",
        status: "completed",
      },
    };
  }
  const { error: stateError } = await supabase
    .from("interviews")
    .update(isInstruction || isRecall ? { status: "in_progress", flow_state: nextState } : { status: "in_progress" })
    .eq("id", interview.id)
    .in("status", ["pending", "in_progress"]);
  if (stateError) {
    console.error("[answer] 流程狀態落庫失敗:", stateError);
    if (isInstruction || isRecall) {
      return Response.json({ error: "記憶計時保存失敗，請重試" }, { status: 500 });
    }
  }

  return Response.json({ ok: true, transcript, memory: nextState.memory, flowState: nextState });
}
