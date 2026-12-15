import { getSupabase } from "@/lib/booking/db";
import { INTERVIEW_BUCKET } from "@/app/api/admin/interviews/route";
import {
  buildRuntimeFlowForInterview,
  getInterviewByToken,
  getQuestionsForInterview,
  MAX_PHOTO_SIZE,
  PHOTO_ACCEPT,
  VIDEO_ACCEPT,
} from "@/lib/interview/store";
import { getMemoryRuntimeItems, restoreFlowState } from "@/lib/interview/flow";
import {
  attestationPath,
  MAX_ATTESTATION_SIZE,
  type AttestationKey,
} from "@/lib/interview/attestation";

export const dynamic = "force-dynamic";

/** 整場連續錄製：視頻上限 200 兆字節（≈70KB/s 碼率下 45 分鐘綽綽有餘） */
const MAX_SESSION_VIDEO_SIZE = 200 * 1024 * 1024;
/** 整場 WAV 音頻上限 48 兆字節（16kHz mono 16-bit ≈ 32KB/s，25 分鐘綽綽有餘） */
const MAX_SESSION_AUDIO_SIZE = 48 * 1024 * 1024;
/** 逐題模式單題視頻上限 30 兆字節（90 秒 @500kbps ≈ 5.6 兆字節，留足餘量） */
const MAX_QUESTION_VIDEO_SIZE = 30 * 1024 * 1024;

const RUNTIME_KEY_RE = /^[A-Za-z0-9-]{1,96}$/;

/**
 * POST /api/interview/[token]/upload-url
 * body:
 *  - 整場錄製：{ kind: "session", size, contentType }
 *  - 逐題錄製：{ kind: "question", questionId, attempt?, size, contentType }
 *  - 作品照片：{ kind: "photo", photoKey, size, contentType }  photoKey: dish-1 / dish-2 / dish-3 / work-1 / work-2
 *  - 面試結尾聲明：{ kind: "attestation", attestationKey: "signature" | "selfie", size, contentType }
 * 生成 Supabase 簽名上傳 URL（瀏覽器直傳，繞開 Vercel 4.5 兆字節 限制）。
 * contentType 支持視頻（webm/mp4）、audio/wav（客戶端提取嘅純音頻）及作品照片（jpeg/png）。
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
  if (interview.status === "completed" || interview.status === "processing") {
    return Response.json({ error: "面試已提交" }, { status: 409 });
  }

  let body: {
    kind?: string;
    questionId?: string;
    runtimeKey?: string;
    attempt?: number;
    photoKey?: string;
    attestationKey?: string;
    size?: number;
    contentType?: string;
  };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "請求格式錯誤" }, { status: 400 });
  }
  if (!body.kind || typeof body.size !== "number" || !Number.isFinite(body.size) || body.size <= 0 || !body.contentType) {
    return Response.json({ error: "缺少參數" }, { status: 400 });
  }
  // contentType 可能帶 codecs 後綴（如 video/webm;codecs=vp9,opus），前綴匹配
  const baseType = body.contentType.split(";")[0].trim();
  const isAudio = baseType === "audio/wav";
  const isPhoto = PHOTO_ACCEPT.includes(baseType);
  if (!isAudio && !isPhoto && !VIDEO_ACCEPT.includes(baseType)) {
    return Response.json({ error: "文件格式不支持" }, { status: 400 });
  }

  let path = "";
  if (body.kind === "session") {
    if (isPhoto) return Response.json({ error: "文件格式不支持" }, { status: 400 });
    if (isAudio && body.size > MAX_SESSION_AUDIO_SIZE) {
      return Response.json({ error: "音頻超過 48 兆字節 上限" }, { status: 400 });
    }
    if (!isAudio && body.size > MAX_SESSION_VIDEO_SIZE) {
      return Response.json({ error: "視頻超過 200 兆字節 上限" }, { status: 400 });
    }
    const ext = isAudio ? "wav" : baseType === "video/mp4" ? "mp4" : "webm";
    path = `videos/${interview.id}/session.${ext}`;
  } else if (body.kind === "question") {
    // 逐題模式：僅允許 per-question 面試；視頻 or 純音頻，唔收照片
    if (interview.mode !== "per-question") {
      return Response.json({ error: "此面試模式不支持逐題上傳" }, { status: 400 });
    }
    if (isPhoto || !body.questionId || !body.runtimeKey || !RUNTIME_KEY_RE.test(body.runtimeKey)) {
      return Response.json({ error: "缺少參數" }, { status: 400 });
    }
    const questions = await getQuestionsForInterview(interview);
    const state = restoreFlowState(interview.flow_state);
    const regularItems = buildRuntimeFlowForInterview(interview, questions, state.employerCount);
    const recall = getMemoryRuntimeItems(questions).recall;
    const item = regularItems.find((candidate) => candidate.runtimeKey === body.runtimeKey) ||
      (recall?.runtimeKey === body.runtimeKey ? recall : null);
    if (!item || item.qid !== body.questionId || item.kind === "choice") {
      return Response.json({ error: "題目不屬於此面試或目前雇主數量" }, { status: 400 });
    }
    const attempt = body.attempt === undefined ? item.attempt : body.attempt;
    if (attempt !== item.attempt || !Number.isInteger(attempt)) {
      return Response.json({ error: "無效作答次數" }, { status: 400 });
    }
    if (isAudio && body.size > MAX_SESSION_AUDIO_SIZE) {
      return Response.json({ error: "音頻超過 48 兆字節 上限" }, { status: 400 });
    }
    if (!isAudio && body.size > MAX_QUESTION_VIDEO_SIZE) {
      return Response.json({ error: "視頻超過 30 兆字節 上限" }, { status: 400 });
    }
    const ext = isAudio ? "wav" : baseType === "video/mp4" ? "mp4" : "webm";
    path = `videos/${interview.id}/q/${body.runtimeKey}-a${item.attempt}.${ext}`;
  } else if (body.kind === "photo") {
    // 作品照片：僅允許 per-question 面試；僅收 jpeg/png
    if (interview.mode !== "per-question") {
      return Response.json({ error: "此面試模式不支持照片上傳" }, { status: 400 });
    }
    if (!isPhoto || !body.photoKey || !/^(dish|work|applicant)-[1-3]$/.test(body.photoKey)) {
      return Response.json({ error: "缺少參數" }, { status: 400 });
    }
    if (body.size > MAX_PHOTO_SIZE) {
      return Response.json({ error: "照片超過 10 兆字節 上限" }, { status: 400 });
    }
    const ext = baseType === "image/png" ? "png" : "jpg";
    path = `photos/${interview.id}/${body.photoKey}.${ext}`;
  } else if (body.kind === "attestation") {
    // 面試結尾聲明：手寫簽名 / 實時自拍（jpeg/png）；per-question 與 continuous 模式均適用
    if (!isPhoto || (body.attestationKey !== "signature" && body.attestationKey !== "selfie")) {
      return Response.json({ error: "缺少參數" }, { status: 400 });
    }
    if (body.size > MAX_ATTESTATION_SIZE) {
      return Response.json({ error: "簽名或自拍超過 5 兆字節 上限" }, { status: 400 });
    }
    const ext = baseType === "image/png" ? "png" : "jpg";
    path = attestationPath(interview.id, body.attestationKey as AttestationKey, ext);
  } else {
    return Response.json({ error: "缺少參數" }, { status: 400 });
  }

  // upsert：同一題重答 / 同序號照片重傳時直接覆蓋
  //（默認簽名上傳 URL 對已存在對象報 409 KeyAlreadyExists）
  const { data, error } = await supabase.storage
    .from(INTERVIEW_BUCKET)
    .createSignedUploadUrl(path, { upsert: true });
  if (error || !data) {
    console.error("[interview] 簽名上傳 URL 失敗:", error);
    return Response.json({ error: "上傳初始化失敗" }, { status: 500 });
  }
  return Response.json({ signedUrl: data.signedUrl, path });
}
