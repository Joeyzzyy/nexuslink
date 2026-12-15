import { after } from "next/server";
import { getSupabase } from "@/lib/booking/db";
import { INTERVIEW_BUCKET } from "@/app/api/admin/interviews/route";
import { generateCv, generateReport, segmentAnswers, transcribeAudio, transcribeVideo } from "@/lib/interview/ai";
import { generateCvV2, type TemplateSupplement } from "@/lib/interview/cv-v2";
import { generateAssessments } from "@/lib/interview/scoring";
import { toUserMessage } from "@/lib/interview/ai-errors";
import {
  getInterviewByToken,
  getQuestionsForInterview,
  getRuntimeLoopDefinitions,
} from "@/lib/interview/store";
import { buildSegments } from "@/lib/interview/wav-segment";
import {
  getMemoryRuntimeItems,
  getRequiredFlowItems,
  missingRequiredRuntimeKeys,
  restoreFlowState,
} from "@/lib/interview/flow";
import { buildStoredAttestation, parseAttestationInput } from "@/lib/interview/attestation";

export const dynamic = "force-dynamic";
export const maxDuration = 300; // 後台任務：整場音頻轉寫（可能 10+ 分鐘）+ 切分 + 報告
// Gemini API 封鎖香港區域，函數跑新加坡節點繞開（其他區域無影響）
export const preferredRegion = "sin1";

const MODULE_LABELS: Record<string, string> = {
  M1: "模組一・記憶力",
  M2: "模組二・實用智能",
  M3: "模組三・情緒智能",
  M4: "模組四・逆境應對",
};

/**
 * POST /api/interview/[token]/session
 * 整場錄製（continuous）：body: { videoPath, audioPath?, events? }
 * 逐題模式（per-question）：body: { mode: "per-question", photos? }
 *   —— 每題已即時提交（/answer），此處僅觸發報告/CV 生成
 *
 * 流程：
 * 1. 樂觀鎖認領：interviews.status pending/in_progress → processing（防併發重複跑）
 * 2. 秒回 { ok: true, processing: true } —— 用戶上傳完即刻可以閂頁
 * 3. after() 後台慢慢跑：轉寫/切分（整場模式）→ 寫作答 → 報告 → CV → 標記完成
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const supabase = getSupabase();
  if (!supabase) return Response.json({ error: "服務暫時不可用" }, { status: 503 });
  const interview = await getInterviewByToken(token);
  if (!interview) return Response.json({ error: "連結不存在" }, { status: 404 });
  if (interview.status === "completed") {
    return Response.json({ ok: true, processing: false }); // 冪等：已完成直接畀過
  }

  let body: {
    mode?: string;
    videoPath?: string;
    audioPath?: string;
    events?: { questionId?: string; at?: number }[];
    photos?: { kind?: string; label?: string; path?: string }[];
    attestation?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "請求格式錯誤" }, { status: 400 });
  }
  const perQuestion = body.mode === "per-question";
  if (perQuestion && interview.mode !== "per-question") {
    return Response.json({ error: "此面試模式不支持逐題提交" }, { status: 400 });
  }
  if (!perQuestion && interview.mode === "per-question") {
    return Response.json({ error: "逐題面試必須完成所有必答題後提交" }, { status: 400 });
  }

  const { videoPath, audioPath } = body;
  if (!perQuestion && !videoPath) {
    return Response.json({ error: "缺少參數" }, { status: 400 });
  }
  // 防越權：路徑必須屬於本場面試
  if (videoPath && !videoPath.startsWith(`videos/${interview.id}/`)) {
    return Response.json({ error: "無效視頻" }, { status: 400 });
  }
  if (audioPath && !audioPath.startsWith(`videos/${interview.id}/`)) {
    return Response.json({ error: "無效音頻" }, { status: 400 });
  }
  const photos = (Array.isArray(body.photos) ? body.photos : [])
    .filter(
      (p): p is { kind: string; label: string; path: string } =>
        typeof p?.path === "string" && p.path.startsWith(`photos/${interview.id}/`)
    )
    .map((p) => ({
      kind: typeof p.kind === "string" ? p.kind.slice(0, 16) : "work",
      label: typeof p.label === "string" ? p.label.slice(0, 200) : "",
      path: p.path,
    }));
  const events = (Array.isArray(body.events) ? body.events : [])
    .filter((e) => typeof e.questionId === "string" && typeof e.at === "number")
    .map((e) => ({ questionId: e.questionId as string, at: Math.max(0, Math.round(e.at as number)) }));

  const allQuestions = await getQuestionsForInterview(interview);
  const questions = perQuestion ? [] : allQuestions;

  // 最終提交必須由服務端重算完整題單，不能靠客戶端略過必答題或延遲記憶。
  if (perQuestion) {
    const state = restoreFlowState(interview.flow_state);
    const plan = interview.plan === "advanced" ? "advanced" : "basic";
    const loops = getRuntimeLoopDefinitions(allQuestions);
    if (loops.length > 0 && state.employerCount === null) {
      return Response.json({ error: "請先確認前僱主／合約數量" }, { status: 409 });
    }
    const required = getRequiredFlowItems({
      questions: allQuestions,
      plan,
      employerCount: state.employerCount,
      loopDefinitions: loops,
    });
    const { data: answerRows, error: progressError } = await supabase
      .from("interview_answers")
      .select("question_id, runtime_key")
      .eq("interview_id", interview.id);
    if (progressError) {
      console.error("[interview] 最終作答檢查失敗:", progressError);
      return Response.json({ error: "作答檢查失敗，請重試" }, { status: 500 });
    }
    const answered = new Set(
      (answerRows || []).map((row) => (row.runtime_key as string) || (row.question_id as string)).filter(Boolean)
    );
    const missing = missingRequiredRuntimeKeys(required, answered);
    const memory = getMemoryRuntimeItems(allQuestions);
    if (memory.instruction && memory.recall && state.memory.status !== "completed" &&
        !missing.includes(memory.recall.runtimeKey)) {
      missing.push(memory.recall.runtimeKey);
    }
    if (missing.length > 0) {
      return Response.json(
        { error: `尚有 ${missing.length} 道必答題或延遲記憶未完成`, missingRuntimeKeys: missing.slice(0, 20) },
        { status: 409 }
      );
    }
    if (memory.instruction && memory.recall && state.memory.timedOut) {
      return Response.json({ error: "延遲記憶已超過 15 分鐘時間窗，請重新完成記憶測試" }, { status: 409 });
    }
    if (plan === "advanced" && state.supplement.status !== "completed") {
      return Response.json({ error: "請先完成履歷模板補充資料" }, { status: 409 });
    }
  }

  // 面試結尾合規聲明：任何模式都必須具備手寫簽名、實時自拍及明確勾選聲明，
  // 且兩個檔案需已實際上傳到本場面試的 attestation 目錄。
  const attestationInput = parseAttestationInput(body.attestation, interview.id);
  if (!attestationInput) {
    return Response.json(
      { error: "請先完成手寫簽名、即時自拍並確認自願參與聲明後再提交面試" },
      { status: 400 }
    );
  }
  const { data: attestationFiles, error: attestationListErr } = await supabase.storage
    .from(INTERVIEW_BUCKET)
    .list(`attestation/${interview.id}`, { limit: 20 });
  if (attestationListErr) {
    console.error("[interview] 聲明檔案檢查失敗:", attestationListErr);
    return Response.json({ error: "聲明檔案檢查失敗，請重試" }, { status: 500 });
  }
  const uploadedNames = new Set((attestationFiles || []).map((f) => f.name));
  const signatureName = attestationInput.signaturePath.split("/").pop() || "";
  const selfieName = attestationInput.selfiePath.split("/").pop() || "";
  if (!uploadedNames.has(signatureName) || !uploadedNames.has(selfieName)) {
    return Response.json({ error: "簽名或自拍尚未上傳完成，請重試" }, { status: 409 });
  }
  const attestation = buildStoredAttestation(attestationInput);

  const photosPayload = photos.length > 0 ? photos : null;
  // 整場模式校驗後 videoPath 必存在；after() 閉包內 TS 無法收窄，先落本地常量
  const sessionVideoPath = videoPath ?? "";

  // ---- 認領提交：第一句 update 成功先代表本請求獨佔後台任務 ----
  const { data: claimed, error: claimErr } = await supabase
    .from("interviews")
    .update({ status: "processing", attestation })
    .eq("id", interview.id)
    .in("status", ["pending", "in_progress"])
    .select("id");
  if (claimErr) {
    // DB 層錯誤（如約束未加 processing）要如實報俾前端重試，唔好靜默假裝已受理
    console.error("[interview] 認領提交失敗:", claimErr);
    return Response.json({ error: "提交初始化失敗，請重試" }, { status: 500 });
  }
  if (!claimed || claimed.length === 0) {
    // 已經 processing（前一個提交正在後台跑）或已被併發標記完成：冪等放行，唔重複跑
    return Response.json({ ok: true, processing: true });
  }

  // ---- 後台任務：響應秒返之後繼續跑（同一函數調用的 waitUntil 生命週期） ----
  const interviewId = interview.id;
  after(async () => {
    const supa = getSupabase();
    if (!supa) return;
    const generationErrors: { stage: string; message: string }[] = [];
    const errorText = (reason: unknown) => toUserMessage(reason).slice(0, 500);
    const finishFailed = async (reason: unknown) => {
      console.error("[interview] 後台解析整體失敗（以 fallback 標記完成）:", reason);
      generationErrors.push({ stage: "finalization", message: errorText(reason) });
      await supa
        .from("interviews")
        .update({
          status: "completed",
          report: {
            score: null,
            summary: "整體報告生成失敗，請聯絡管理員重新生成或參考逐題結果。",
            strengths: [],
            concerns: [],
            resumeMatch: "",
            recommendation: "",
            generatedBy: "none",
          },
          completed_at: new Date().toISOString(),
          generation_errors: generationErrors,
        })
        .eq("id", interviewId);
    };

    try {
      // ============ 逐題模式（per-question）：每題已即時轉寫落庫，直接組 qaList 生成報告 ============
      if (perQuestion) {
        const { data: answerRows, error: ansErr } = await supa
          .from("interview_answers")
          .select("question_text, attempt, transcript")
          .eq("interview_id", interviewId)
          .order("created_at", { ascending: true });
        if (ansErr) {
          await finishFailed(ansErr);
          return;
        }
        // 雇主迴圈嘅「僱主#k」前綴由客戶端寫入 question_text
        const qaList = (answerRows || []).map((r) => ({
          question: r.question_text,
          answer: (r.transcript as string) || "（無轉寫）",
        }));

        // 評分表章節：AI 按 rubric 逐題評分（失敗唔阻面試）
        let assessments: unknown[] = [];
        try {
          assessments = await generateAssessments(interviewId);
        } catch (e) {
          console.error("[interview] 評分生成失敗（面試照常完成）:", e);
          generationErrors.push({ stage: "assessments", message: errorText(e) });
        }
        for (const entry of assessments as { tier?: string; title?: string }[]) {
          if (entry.tier === "failed") {
            generationErrors.push({ stage: "assessments", message: `${entry.title || "章節"}評分失敗` });
          }
        }
        const assessSummary = (assessments as {
          title?: string;
          total?: number;
          max?: number;
          tierLabel?: string;
          section?: string;
          label?: string;
          modules?: { key: string; total: number; max: number }[];
        }[])
          .map((a) => {
            if (a.section === "disc") return `性格分析：${a.label}`;
            if (a.section === "aptitude") {
              return `${a.title}：${(a.modules || []).map((m) => `${MODULE_LABELS[m.key] || "其他模組"} ${m.total}/${m.max}`).join("；")}`;
            }
            return `${a.title}：${a.total}/${a.max} 分（${a.tierLabel}）`;
          })
          .join("；");

        let report;
        try {
          report = await generateReport(interview.worker_name, interview.resume_text || "", qaList);
          if (assessSummary) report.summary = `${report.summary}\n\n【評分總覽】${assessSummary}`;
        } catch (e) {
          console.error("[interview] 報告生成失敗（以 fallback 標記完成）:", e);
          generationErrors.push({ stage: "report", message: errorText(e) });
          report = {
            score: null,
            summary: "整體報告生成失敗，請聯絡管理員重新生成或參考逐題結果。",
            strengths: [],
            concerns: [],
            resumeMatch: "",
            recommendation: "",
            generatedBy: "none" as const,
          };
        }
        // 未配置文本 AI 時 generateReport 直接降級（唔拋錯），都要記錄供重新生成
        if (report.generatedBy === "none" && !generationErrors.some((e) => e.stage === "report")) {
          generationErrors.push({ stage: "report", message: "人工智能文本服務未配置，未生成報告" });
        }

        let cv: unknown = null;
        if (interview.plan === "advanced") {
          try {
            const state = restoreFlowState(interview.flow_state);
            cv = await generateCvV2(interview.worker_name, qaList, {
              supplement: (state.supplement.data || {}) as TemplateSupplement,
              maidNo: interview.maid_no || `INT-${interview.id.slice(0, 8).toUpperCase()}`,
              interviewDate: interview.created_at.slice(0, 10),
              photos: photosPayload || interview.photos || [],
            });
          } catch (e) {
            console.error("[interview] CV 生成失敗（面試照常完成）:", e);
            generationErrors.push({ stage: "cv", message: errorText(e) });
          }
        }

        await supa
          .from("interviews")
          .update({
            status: "completed",
            report,
            cv,
            photos: photosPayload || interview.photos || [],
            assessments,
            generation_errors: generationErrors,
            completed_at: new Date().toISOString(),
          })
          .eq("id", interviewId);
        console.log(`[interview] 逐題模式後台解析完成: ${interviewId}（${qaList.length} 題作答，${assessments.length} 項評分）`);
        return;
      }

      // ---- 1) 整段轉寫（失敗唔阻流程：照樣標記完成，報告標註無轉寫） ----
      let transcript = "";
      let warning: string | undefined;
      /** 整場 WAV 原始 buffer（切段用；冇音頻時為 null） */
      let fullWav: Buffer | null = null;

      // 路線 1（優先）：客戶端預抽嘅 WAV → MiniMax asr-1.0 / 硅基流動
      if (audioPath) {
        const { data: audioData, error: audioErr } = await supa.storage
          .from(INTERVIEW_BUCKET)
          .download(audioPath);
        if (audioErr || !audioData) {
          console.error("[interview] 音頻下載失敗（回落視頻轉寫）:", audioErr);
        } else {
          const wavBuffer = Buffer.from(await audioData.arrayBuffer());
          try {
            transcript = await transcribeAudio(
              wavBuffer,
              audioPath.split("/").pop() || "session.wav"
            );
          } catch (e) {
            console.error("[interview] 音頻轉寫失敗（回落視頻轉寫）:", e);
            warning = toUserMessage(e);
          }
          // 轉寫成唔成功都留住 buffer：切段靠時間線，唔依賴轉寫
          if (wavBuffer.length > 44) fullWav = wavBuffer;
        }
      }

      // 路線 2（兜底）：冇音頻或轉寫為空 → 視頻轉寫鏈（硅基流動 → Gemini 直接吃視頻）
      if (!transcript) {
        const { data: videoData, error: dlErr } = await supa.storage
          .from(INTERVIEW_BUCKET)
          .download(sessionVideoPath);
        if (dlErr || !videoData) {
          console.error("[interview] 後台視頻下載失敗:", dlErr);
          await finishFailed(dlErr);
          return;
        }
        const videoBuffer = Buffer.from(await videoData.arrayBuffer());
        try {
          transcript = await transcribeVideo(
            videoBuffer,
            sessionVideoPath.split("/").pop() || "session.webm",
            videoData.type
          );
        } catch (e) {
          console.error("[interview] 轉寫失敗（仍接受作答）:", e);
          warning = toUserMessage(e);
        }
      }

      // ---- 2) LLM 按題切分出逐題回答（無轉寫/切分失敗 → 該題標「（無轉寫）」） ----
      let segmented: Record<string, string> = {};
      if (transcript) {
        try {
          segmented = await segmentAnswers(
            questions.map((q) => ({ id: q.id, question: q.question })),
            transcript,
            events
          );
        } catch (e) {
          console.error("[interview] 逐題切分失敗（全部標無轉寫）:", e);
          if (!warning) warning = toUserMessage(e);
        }
      }

      // ---- 3) 按時間線切出每題音頻段（僱主逐題試聽用；失敗唔阻流程） ----
      // timeline 事件：每次切題都記錄 from/to，轉成「該題停留區間」
      const timeline = events
        .slice()
        .sort((a, b) => a.at - b.at)
        .map((e, i, arr) => ({
          questionId: e.questionId,
          from: e.at,
          to: arr[i + 1] ? arr[i + 1].at : Number.MAX_SAFE_INTEGER,
        }))
        .filter((e) => e.to > e.from);
      const audioSegPaths = new Map<string, { path: string; start: number; end: number }>();
      if (fullWav && timeline.length > 0) {
        try {
          const segments = buildSegments(
            fullWav,
            timeline.map((t) => ({ questionId: t.questionId, from: t.from, to: t.to }))
          );
          for (const [qid, seg] of segments) {
            const segPath = `videos/${interviewId}/segments/${qid}.wav`;
            const { error: upErr } = await supa.storage
              .from(INTERVIEW_BUCKET)
              .upload(segPath, new Uint8Array(seg.buffer), {
                contentType: "audio/wav",
                upsert: true,
              });
            if (upErr) {
              console.error(`[interview] 音頻段上傳失敗 (${qid}):`, upErr);
              continue;
            }
            audioSegPaths.set(qid, { path: segPath, start: seg.startSec, end: seg.endSec });
          }
          console.log(`[interview] 音頻切段完成: ${audioSegPaths.size}/${timeline.length}`);
        } catch (e) {
          console.error("[interview] 音頻切段失敗（不影響轉錄與報告）:", e);
        }
      }

      // ---- 4) 寫入逐題作答（冪等：先清掉可能嘅舊記錄，再重新插入） ----
      await supa.from("interview_answers").delete().eq("interview_id", interviewId);
      if (questions.length > 0) {
        await supa.from("interview_answers").insert(
          questions.map((q) => {
            const seg = audioSegPaths.get(q.id);
            return {
              interview_id: interviewId,
              question_id: q.id,
              runtime_key: q.id,
              question_text: q.question,
              attempt: 1,
              video_path: sessionVideoPath,
              transcript: segmented[q.id] || "",
              passed: true,
              feedback: null,
              // 整場錄製定位信息：音頻段 + 起止秒數（切唔到段時為 null）
              audio_path: seg?.path ?? null,
              video_start: seg?.start ?? null,
              video_end: seg?.end ?? null,
            };
          })
        );
      }

      // ---- 4) 生成整體報告（失敗唔卡住面試：fallback 標記完成） ----
      const qaList = questions.map((q) => ({
        question: q.question,
        answer: segmented[q.id] || "（無轉寫）",
      }));
      let report;
      try {
        report = await generateReport(interview.worker_name, interview.resume_text || "", qaList);
      } catch (e) {
        console.error("[interview] 報告生成失敗（以 fallback 標記完成）:", e);
        if (!warning) warning = toUserMessage(e);
        report = {
          score: null,
          summary: `整體報告生成失敗，請聯絡管理員重新生成或參考逐題結果。\n\n${warning}`,
          strengths: [],
          concerns: [],
          resumeMatch: "",
          recommendation: "",
          generatedBy: "none",
        };
      }

      // ---- 5) Advanced（自製 CV）：按作答生成結構化 CV（失敗唔卡住面試） ----
      let cv: unknown = null;
      if (interview.plan === "advanced") {
        try {
          cv = await generateCv(interview.worker_name, qaList);
        } catch (e) {
          console.error("[interview] CV 生成失敗（面試照常完成）:", e);
        }
      }

      await supa
        .from("interviews")
        .update({ status: "completed", report, cv, completed_at: new Date().toISOString() })
        .eq("id", interviewId);
      console.log(`[interview] 後台解析完成: ${interviewId}`);
    } catch (e) {
      await finishFailed(e);
    }
  });

  // 秒回：前端立刻放行（遮罩解除、進入「已提交」狀態）
  return Response.json({ ok: true, processing: true });
}
