/**
 * OpenHubs 面試 AI provider（只在 INTERVIEW_AI_PROVIDER=openhubs 時啟用）。
 * Chat / STT 走 OpenAI 兼容協議；視頻轉寫走 Gemini 兼容協議；TTS 返回原始音頻 bytes。
 */

import {
  AiServiceError,
  classifyHttpError,
  missingKeyError,
  networkError,
  parseError,
} from "./ai-errors";

const DEFAULT_BASE_URL = "https://api.openhubs.com/v1";
const DEFAULT_CHAT_MODEL = "MiniMax-M2.5";
const DEFAULT_STT_MODEL = "qwen-audio-3.0-asr-flash";
const DEFAULT_VIDEO_MODEL = "gemini-3.6-flash";
const DEFAULT_TTS_MODEL = "speech-2.8-hd";
const DEFAULT_TTS_VOICE = "English_expressive_narrator";

type Env = Record<string, string | undefined>;

type ChatMessage = { role: "system" | "user"; content: string };

const DEFAULT_TIMEOUT_MS = 90_000;

/** 防止單個上游請求無限掛住整個題庫種子或面試提交。 */
async function fetchWithTimeout(input: string, init: RequestInit, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

interface ChatCompletionResponse {
  choices?: { message?: { content?: string } }[];
}

interface TranscriptionResponse {
  text?: string;
}

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string }[] } }[];
}

export function isOpenhubsSelected(env: Env = process.env): boolean {
  return env.INTERVIEW_AI_PROVIDER?.trim().toLowerCase() === "openhubs";
}

export function isOpenhubsConfigured(env: Env = process.env): boolean {
  return isOpenhubsSelected(env) && Boolean(env.OPENHUBS_API_KEY);
}

function getKey(): string {
  const key = process.env.OPENHUBS_API_KEY;
  if (!key) throw missingKeyError("OpenHubs");
  return key;
}

function baseUrl(): string {
  return (process.env.OPENHUBS_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, "");
}

function openAiUrl(path: string): string {
  const base = baseUrl();
  return `${base.endsWith("/v1") ? base : `${base}/v1`}${path}`;
}

function geminiUrl(model: string): string {
  const root = baseUrl().replace(/\/v1(?:beta)?$/, "");
  return `${root}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
}

function chatModel(): string {
  return process.env.OPENHUBS_CHAT_MODEL || DEFAULT_CHAT_MODEL;
}

function sttModel(): string {
  return process.env.OPENHUBS_STT_MODEL || DEFAULT_STT_MODEL;
}

function videoModel(): string {
  return process.env.OPENHUBS_VIDEO_MODEL || DEFAULT_VIDEO_MODEL;
}

function ttsModel(): string {
  return process.env.OPENHUBS_TTS_MODEL || DEFAULT_TTS_MODEL;
}

async function parseJsonResponse<T>(res: Response, provider: string, model: string): Promise<T> {
  const body = await res.text();
  if (!res.ok) throw classifyHttpError(provider, res.status, body, model);
  try {
    return JSON.parse(body) as T;
  } catch {
    throw parseError(provider, body, model);
  }
}

function stripJsonFence(text: string): string {
  const noThink = text.replace(/<think>[\s\S]*?(<\/think>|$)/g, "").trim();
  const match = noThink.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : noThink;
}

async function openhubsChat(
  messages: ChatMessage[],
  label: string,
  options: { model?: string; reasoningEffort?: "low" | "medium" | "high" | "xhigh" | "max" } = {}
): Promise<string> {
  const model = options.model || chatModel();
  let res: Response;
  try {
    res = await fetchWithTimeout(openAiUrl("/chat/completions"), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${getKey()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ model, messages, temperature: 0.2, ...(options.reasoningEffort ? { reasoning_effort: options.reasoningEffort } : {}) }),
    });
  } catch (e) {
    throw networkError(label, e, model);
  }
  const data = await parseJsonResponse<ChatCompletionResponse>(res, label, model);
  return data.choices?.[0]?.message?.content || "";
}

/** 文本 → JSON 字串；去掉推理段/代碼圍欄，格式錯誤時做一次修復往返。 */
export async function openhubsChatJson(
  systemPrompt: string,
  userPrompt: string,
  options: { model?: string; reasoningEffort?: "low" | "medium" | "high" | "xhigh" | "max" } = {}
): Promise<string> {
  const content = await openhubsChat(
    [
      { role: "system", content: systemPrompt },
      { role: "user", content: `${userPrompt}\n\n只輸出 JSON。` },
    ],
    "OpenHubs（文本分析）",
    options
  );
  const cleaned = stripJsonFence(content || "{}");
  try {
    JSON.parse(cleaned);
    return cleaned;
  } catch {
    console.warn("[openhubs] JSON 格式異常，嘗試修復往返…");
  }
  const repaired = await openhubsChat(
    [
      {
        role: "user",
        content: `以下係一段格式錯誤嘅 JSON。請修正為合法 JSON，保持內容唔變，只輸出修正後嘅 JSON，唔好加任何解釋。\n\n${cleaned}`,
      },
    ],
    "OpenHubs（JSON 修復）",
    options
  );
  return stripJsonFence(repaired || cleaned);
}

/** OpenAI 兼容 multipart STT。 */
export async function openhubsStt(
  audioBuffer: Buffer,
  filename: string,
  contentType = "audio/wav"
): Promise<string> {
  const model = sttModel();
  const form = new FormData();
  form.append("model", model);
  form.append("file", new Blob([new Uint8Array(audioBuffer)], { type: contentType }), filename);
  form.append("response_format", "json");
  let res: Response;
  try {
    res = await fetchWithTimeout(openAiUrl("/audio/transcriptions"), {
      method: "POST",
      headers: { Authorization: `Bearer ${getKey()}` },
      body: form,
    });
  } catch (e) {
    throw networkError("OpenHubs（語音轉寫）", e, model);
  }
  const data = await parseJsonResponse<TranscriptionResponse>(res, "OpenHubs（語音轉寫）", model);
  return typeof data.text === "string" ? data.text.trim() : "";
}

/** Gemini 兼容視頻轉寫（純音頻 STT 的兜底路線）。 */
export async function openhubsTranscribeVideo(
  videoBuffer: Buffer,
  contentType: string
): Promise<string> {
  if (videoBuffer.length > 20 * 1024 * 1024) {
    throw new Error("視頻超過 Gemini 內聯上限（20MB），請縮短錄製時間");
  }
  const model = videoModel();
  let res: Response;
  try {
    res = await fetchWithTimeout(geminiUrl(model), {
      method: "POST",
      headers: {
        "x-goog-api-key": getKey(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              {
                inline_data: {
                  mime_type: contentType.split(";")[0],
                  data: videoBuffer.toString("base64"),
                },
              },
              {
                text: "請將呢段錄音嘅說話內容逐字轉寫出嚟。語言可能係普通話、粵語或英文。只輸出轉寫文字，唔好加任何解釋或格式。",
              },
            ],
          },
        ],
        generationConfig: { temperature: 0.2 },
      }),
    });
  } catch (e) {
    throw networkError("OpenHubs（視頻轉寫）", e, model);
  }
  const data = await parseJsonResponse<GeminiResponse>(res, "OpenHubs（視頻轉寫）", model);
  return String(data.candidates?.[0]?.content?.parts?.[0]?.text || "").trim();
}

/** OpenAI 兼容 TTS（原始 mp3 bytes）；language 使用 MiniMax 語言名稱。 */
export async function openhubsTts(text: string, language: string, voiceOverride?: string): Promise<Buffer> {
  const model = ttsModel();
  let res: Response;
  try {
    res = await fetchWithTimeout(openAiUrl("/audio/speech"), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${getKey()}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        input: text,
        voice: voiceOverride || process.env.OPENHUBS_TTS_VOICE || DEFAULT_TTS_VOICE,
        language_boost: language,
        output_format: "hex",
        audio_setting: { sample_rate: 32000, bitrate: 128000, format: "mp3", channel: 1 },
      }),
    });
  } catch (e) {
    throw networkError("OpenHubs TTS", e, model);
  }
  if (!res.ok) {
    throw classifyHttpError("OpenHubs TTS", res.status, await res.text(), model);
  }
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("json")) {
    const body = await res.text();
    try {
      const data = JSON.parse(body);
      const statusCode = Number(data.base_resp?.status_code || 0);
      if (statusCode !== 0) {
        throw new Error(String(data.base_resp?.status_msg || `MiniMax status ${statusCode}`));
      }
      const encoded = data.data?.audio;
      if (typeof encoded === "string" && encoded) {
        if (/^[0-9a-f]+$/i.test(encoded) && encoded.length % 2 === 0) {
          return Buffer.from(encoded, "hex");
        }
        if (/^https?:\/\//.test(encoded)) {
          const audioRes = await fetchWithTimeout(encoded, { method: "GET" });
          if (!audioRes.ok) throw new Error(`音頻下載失敗（${audioRes.status}）`);
          return Buffer.from(await audioRes.arrayBuffer());
        }
        return Buffer.from(encoded, "base64");
      }
      const message = String(data.error?.message || data.message || data.base_resp?.status_msg || "上游未返回音頻");
      throw new Error(message);
    } catch (error) {
      throw new AiServiceError({
        message: `OpenHubs TTS 錯誤：${error instanceof Error ? error.message : String(error)}`,
        kind: "UPSTREAM",
        provider: "OpenHubs TTS",
        model,
        detail: body.slice(0, 300),
      });
    }
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length === 0) {
    throw new AiServiceError({
      message: "OpenHubs TTS 錯誤：上游返回空音頻",
      kind: "UPSTREAM",
      provider: "OpenHubs TTS",
      model,
    });
  }
  return buffer;
}
