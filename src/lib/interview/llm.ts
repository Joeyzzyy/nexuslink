/**
 * 面試文本 AI 統一入口。
 * 顯式 INTERVIEW_AI_PROVIDER=openhubs 時只用 OpenHubs；否則保持 MiniMax > Gemini。
 * 報告、CV、答案切分、翻譯與評分都應經此入口，避免各流程 provider 行為不一致。
 */

import { classifyHttpError, missingKeyError, networkError, parseError } from "./ai-errors";
import { minimaxChatJson } from "./minimax";
import { isOpenhubsSelected, openhubsChatJson } from "./openhub";

type Env = Record<string, string | undefined>;

export type InterviewLlmProvider = "openhubs" | "minimax" | "gemini" | "none";

export interface LlmCallOptions {
  model?: string;
  reasoningEffort?: "low" | "medium" | "high" | "xhigh" | "max";
}

export function getInterviewLlmProvider(env: Env = process.env): InterviewLlmProvider {
  if (isOpenhubsSelected(env)) return "openhubs";
  if (env.MINIMAX_API_KEY) return "minimax";
  if (env.GEMINI_API_KEY) return "gemini";
  return "none";
}

export function hasInterviewLlm(): boolean {
  if (isOpenhubsSelected()) return Boolean(process.env.OPENHUBS_API_KEY);
  return getInterviewLlmProvider() !== "none";
}

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string }[] } }[];
}

function stripJsonFence(text: string): string {
  const noThink = text.replace(/<think>[\s\S]*?(<\/think>|$)/g, "").trim();
  const match = noThink.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return match ? match[1].trim() : noThink;
}

async function geminiChatJson(systemPrompt: string, userPrompt: string, modelOverride?: string): Promise<string> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw missingKeyError("Gemini");
  const model = modelOverride || process.env.GEMINI_MODEL || "gemini-3.6-flash";
  const base = (
    process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com/v1beta/models"
  ).replace(/\/+$/, "");
  let res: Response;
  try {
    res = await fetch(`${base}/${model}:generateContent?key=${key}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [{ text: `${systemPrompt}\n\n${userPrompt}\n\n只輸出 JSON。` }],
          },
        ],
        generationConfig: { temperature: 0.2, responseMimeType: "application/json" },
      }),
    });
  } catch (e) {
    throw networkError("Gemini（文本分析）", e, model);
  }
  const body = await res.text();
  if (!res.ok) throw classifyHttpError("Gemini（文本分析）", res.status, body, model);
  let data: GeminiResponse;
  try {
    data = JSON.parse(body) as GeminiResponse;
  } catch {
    throw parseError("Gemini（文本分析）", body, model);
  }
  return stripJsonFence(data.candidates?.[0]?.content?.parts?.[0]?.text || "{}");
}

/** 統一 chat JSON 字串接口；不對 OpenHubs 失敗做隱式跨 provider 回落。 */
export async function llmJson(systemPrompt: string, userPrompt: string, options: LlmCallOptions = {}): Promise<string> {
  const provider = getInterviewLlmProvider();
  if (provider === "openhubs") return openhubsChatJson(systemPrompt, userPrompt, options);
  if (provider === "minimax") return minimaxChatJson(systemPrompt, userPrompt, options);
  if (provider === "gemini") return geminiChatJson(systemPrompt, userPrompt, options.model);
  throw missingKeyError("MiniMax / Gemini（文本分析）");
}
