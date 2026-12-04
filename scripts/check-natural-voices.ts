import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { resolve } from "path";
import { spawnSync } from "child_process";

for (const file of [".env.local", ".env"]) {
  try {
    for (const line of readFileSync(resolve(process.cwd(), file), "utf8").split("\n")) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
  } catch { /* provider reports configuration */ }
}

const SAMPLES = {
  en: "What is your full name?",
  zh: "请问你的全名是什么？",
  yue: "請問你嘅全名係咩？",
  id: "Siapa nama lengkap Anda?",
  tl: "Ano ang buo mong pangalan?",
} as const;

async function main() {
  const { synthesizeSpeech } = await import("../src/lib/interview/tts");
  const { INTERVIEW_TTS_VOICES } = await import("../src/lib/interview/tts");
  const outDir = resolve(process.cwd(), "node_modules/.cache/natural-interview-voices");
  mkdirSync(outDir, { recursive: true });
  for (const lang of Object.keys(SAMPLES) as (keyof typeof SAMPLES)[]) {
    const speech = await synthesizeSpeech(SAMPLES[lang], lang);
    if (!speech) throw new Error(`${lang} TTS unavailable`);
    const path = resolve(outDir, `${lang}-${INTERVIEW_TTS_VOICES[lang].replace(/[^A-Za-z0-9]+/g, "-")}.mp3`);
    writeFileSync(path, speech.buffer);
    const probe = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", path], { encoding: "utf8" });
    if (probe.status !== 0) throw new Error(`Invalid audio for ${lang}: ${probe.stderr}`);
    console.log(`${lang}: ${INTERVIEW_TTS_VOICES[lang]} | ${speech.buffer.length} bytes | ${probe.stdout.trim()}s | ${path}`);
  }
}
main().catch((error) => { console.error(error instanceof Error ? error.message : String(error)); process.exit(1); });
