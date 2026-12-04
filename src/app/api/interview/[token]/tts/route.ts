import { synthesizeSpeech } from "@/lib/interview/tts";
import { isLocale } from "@/lib/interview/i18n";
import { getMemoryRuntimeItems, restoreFlowState } from "@/lib/interview/flow";
import {
  buildRuntimeFlowForInterview,
  getInterviewByToken,
  getQuestionsForInterview,
} from "@/lib/interview/store";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
export const preferredRegion = "sin1";

/** 動態題目 TTS：服務端按 runtimeKey 生成已替換 [k] 的文本，客戶端不能傳任意朗讀內容。 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  if (!/^[a-f0-9]{32}$/.test(token)) return Response.json({ error: "連結不存在" }, { status: 404 });
  const interview = await getInterviewByToken(token);
  if (!interview) return Response.json({ error: "連結不存在" }, { status: 404 });
  if (interview.mode !== "per-question" || interview.status === "completed" || interview.status === "processing") {
    return Response.json({ error: "目前不能朗讀題目" }, { status: 409 });
  }
  if (Number(request.headers.get("content-length") || 0) > 4096) {
    return Response.json({ error: "請求資料過大" }, { status: 413 });
  }
  let body: { runtimeKey?: unknown; lang?: unknown };
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("object expected");
    body = parsed as { runtimeKey?: unknown; lang?: unknown };
  } catch {
    return Response.json({ error: "請求格式錯誤" }, { status: 400 });
  }
  if (typeof body.runtimeKey !== "string" || body.runtimeKey.length > 96 || !isLocale(body.lang)) {
    return Response.json({ error: "缺少參數" }, { status: 400 });
  }
  const questions = await getQuestionsForInterview(interview);
  const state = restoreFlowState(interview.flow_state);
  const regular = buildRuntimeFlowForInterview(interview, questions, state.employerCount);
  const recall = getMemoryRuntimeItems(questions).recall;
  const item = regular.find((candidate) => candidate.runtimeKey === body.runtimeKey) ||
    (recall?.runtimeKey === body.runtimeKey ? recall : null);
  if (!item) return Response.json({ error: "題目不屬於此面試" }, { status: 400 });
  const text = (item.displayTrans[body.lang] || item.display).trim().slice(0, 4000);
  if (!text) return Response.json({ error: "題目沒有可朗讀文本" }, { status: 400 });

  try {
    const speech = await synthesizeSpeech(text, body.lang);
    if (!speech) return Response.json({ error: "此語言暫不支持語音合成" }, { status: 503 });
    return new Response(new Uint8Array(speech.buffer), {
      headers: {
        "Content-Type": speech.contentType,
        "Content-Length": String(speech.buffer.byteLength),
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("[interview] 動態題目 TTS 失敗:", error);
    return Response.json({ error: "語音合成暫時不可用" }, { status: 503 });
  }
}
