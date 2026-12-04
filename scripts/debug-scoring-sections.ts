import { readFileSync } from "fs";
import { resolve } from "path";
for (const file of [".env.local", ".env"]) {
  try {
    for (const line of readFileSync(resolve(process.cwd(), file), "utf8").split("\n")) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
  } catch { /* provider reports configuration */ }
}
const categories = process.argv.slice(2).filter((value) => !value.startsWith("--"));
async function main() {
  const { ASSESSMENT_QUESTIONS } = await import("../src/lib/interview/question-banks-v3");
  const { llmScoreSection } = await import("../src/lib/interview/scoring");
  const selected = categories.length ? categories : ["infant-care", "child-care", "pet-care", "housework-cooking"];
  for (const category of selected) {
    const rows = ASSESSMENT_QUESTIONS.filter((item) => item.section === category);
    try {
      const result = await llmScoreSection(rows.map((item) => ({
        question: item.question,
        promptYue: item.rubric.kind === "binary" ? item.rubric.promptYue : undefined,
        answer: item.rubric.kind === "binary" ? item.rubric.passCriteria : "",
        rubric: item.rubric,
      })));
      console.log(JSON.stringify({ category, scores: result.scores.map((item) => item.score), sectionNote: result.sectionNote }, null, 2));
    } catch (error) {
      console.error(JSON.stringify({ category, error: error instanceof Error ? error.message : String(error) }));
    }
  }
}
main().catch((error) => { console.error(error); process.exit(1); });
