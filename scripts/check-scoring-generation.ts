/** Real OpenHubs scoring smoke check with documented pass/fail examples; no Supabase access. */
import { readFileSync } from "fs";
import { resolve } from "path";

for (const file of [".env.local", ".env"]) {
  try {
    for (const line of readFileSync(resolve(process.cwd(), file), "utf8").split("\n")) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
  } catch { /* provider reports missing configuration */ }
}

async function main() {
  const { llmScoreSection } = await import("../src/lib/interview/scoring");
  const milkRubric = {
    kind: "binary",
    passCriteria: "使用約 70°C 的水沖奶粉，並在餵奶前把奶滴在手腕內側試溫。",
    failCriteria: "使用沸水或冷水沖奶、直接用嘴試飲，或餵奶前不試溫，均為不合格。",
  };
  const result = await llmScoreSection([
    { question: "What water temperature for formula and how do you test it?", answer: "I use water at 70 degrees Celsius and test drops on my inner wrist.", rubric: milkRubric },
    { question: "What water temperature for formula and how do you test it?", answer: "I only use 70 degrees Celsius water.", rubric: milkRubric },
  ]);
  if (result.scores[0]?.score !== 1 || result.scores[1]?.score !== 0) {
    throw new Error(`Unexpected complete-criteria scoring: ${JSON.stringify(result)}`);
  }

  const scale = await llmScoreSection([
    {
      question: "Can you recall the 4 items and numbers/times I asked you to remember earlier?",
      answer: "One bottle of fresh milk, two boxes of Panadol, three red apples, and pick up the child at 4:30 PM.",
      rubric: {
        kind: "scale",
        role: "memory-delayed",
        bands: {
          5: "無需提示，準確說出所有物品、數量及時間",
          3: "記得 2–3 樣，或數量/時間稍有混淆",
          1: "完全忘記，或只能記起 1 樣",
        },
      },
    },
  ]);
  if (scale.scores[0]?.score !== 5) throw new Error(`Unexpected delayed-memory score: ${JSON.stringify(scale)}`);
  console.log(JSON.stringify({ ok: true, binary: result.scores, delayedMemory: scale.scores[0], notesPresent: Boolean(result.sectionNote && scale.sectionNote) }, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
