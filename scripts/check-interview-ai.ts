/**
 * Local OpenHubs smoke check. It never touches Supabase and never prints credentials.
 * Usage: npm exec tsx scripts/check-interview-ai.ts -- --all-langs
 */
import { mkdirSync, readFileSync, writeFileSync } from "fs";
import { resolve } from "path";

for (const file of [".env.local", ".env"]) {
  try {
    const content = readFileSync(resolve(process.cwd(), file), "utf8");
    for (const line of content.split("\n")) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (match && process.env[match[1]] === undefined) {
        process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
      }
    }
  } catch {
    // Missing env files are handled by the provider's normal missing-key error.
  }
}

const SAMPLES = {
  en: "Please remember one bottle of milk, two boxes of Panadol, three red apples, and pickup at four thirty PM.",
  zh: "请记住一盒鲜奶、两盒必理痛、三个红苹果，以及下午四点三十分接小孩。",
  yue: "請記住一盒鮮奶、兩盒必理痛、三個紅蘋果，同埋下晝四點半接小朋友。",
  id: "Ingat satu kotak susu, dua kotak Panadol, tiga apel merah, dan jemput anak pukul empat tiga puluh sore.",
  tl: "Tandaan ang isang karton ng gatas, dalawang kahon ng Panadol, tatlong pulang mansanas, at sunduin ang bata nang alas kwatro treynta.",
} as const;

async function main() {
  if (process.env.INTERVIEW_AI_PROVIDER !== "openhubs") {
    throw new Error("Set INTERVIEW_AI_PROVIDER=openhubs in .env.local for this local-only check.");
  }
  const { openhubsChatJson } = await import("../src/lib/interview/openhub");
  const { synthesizeSpeech } = await import("../src/lib/interview/tts");
  const { transcribeAudio } = await import("../src/lib/interview/ai");
  const outDir = resolve(process.cwd(), "node_modules/.cache/interview-ai-check");
  mkdirSync(outDir, { recursive: true });

  const raw = await openhubsChatJson(
    "You are a strict JSON API.",
    'Return exactly {"ok":true,"purpose":"provider-smoke-check"}.'
  );
  const parsed = JSON.parse(raw);
  if (parsed.ok !== true) throw new Error("Chat JSON smoke check returned an unexpected payload.");
  console.log("✓ Chat JSON: MiniMax-M2.5 via OpenHubs");

  const languages = process.argv.includes("--all-langs")
    ? (Object.keys(SAMPLES) as (keyof typeof SAMPLES)[])
    : (["en"] as const);
  for (const lang of languages) {
    const speech = await synthesizeSpeech(SAMPLES[lang], lang);
    if (!speech) throw new Error(`${lang} TTS is unavailable.`);
    const audio = speech.buffer;
    if (audio.length < 500) throw new Error(`${lang} TTS returned an unexpectedly small file.`);
    const path = resolve(outDir, `${lang}.mp3`);
    writeFileSync(path, audio);
    const reread = readFileSync(path);
    if (!reread.equals(audio)) throw new Error(`${lang} audio reread failed.`);
    console.log(`✓ TTS ${lang}: ${audio.length} bytes (${path})`);

    const transcript = await transcribeAudio(reread, `${lang}.mp3`, speech.contentType);
    if (!transcript.trim()) throw new Error(`${lang} STT returned an empty transcript.`);
    console.log(`  STT ${lang}: ${transcript}`);
  }
  console.log("OpenHubs smoke check completed without accessing Supabase.");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
