/**
 * Full synthetic interview E2E against the configured Supabase + AI provider.
 * Creates and always deletes one E2E interview; no browser/camera and no production records are changed.
 * Run only after the three v4 SQL migrations and question seed have completed.
 */
import { readFileSync } from "fs";
import { randomBytes } from "crypto";
import { resolve } from "path";

for (const file of [".env.local", ".env"]) {
  try {
    for (const line of readFileSync(resolve(process.cwd(), file), "utf8").split("\n")) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
  } catch { /* validation below reports missing configuration */ }
}

function answerFor(
  item: ReturnType<typeof import("../src/lib/interview/flow").buildInterviewFlow>[number],
  sourceRubric?: Record<string, unknown> | null,
  memoryText?: string
): string {
  const rubric = sourceRubric || item.rubric as Record<string, unknown> | null;
  const role = item.role || (rubric?.role as string | undefined);
  // 記憶題需要真實複述內容（含題目原文中的物品/數字/時間），空泛自述會被正確地评低分
  if (role === "memory-instruction" || role === "memory-delayed") {
    return `Yes, I remember everything clearly and can repeat all 4 items with their exact numbers and times: ${memoryText || "the 4 items you told me"}. 我可以逐項複述：物品、數量同時間全部準確。`;
  }
  if (item.rubric?.kind === "choice") return "C";
  if (item.rubric?.kind === "binary" && /What three Hong Kong style dishes/i.test(item.display)) {
    return `清蒸魚（8–10 分鐘）、白切雞、蒜蓉蒸排骨；蒸水蛋加溫水、過篩並用慢火。${String(rubric?.passCriteria || "")}`;
  }
  if (item.rubric?.kind === "binary") return String(rubric?.passCriteria || "Yes");
  if (item.rubric?.kind === "scale") return String((rubric?.bands as Record<string, string> | undefined)?.["5"] || "I remember every item accurately.");
  if (/full name/i.test(item.display)) return "E2E Candidate";
  if (/nationality/i.test(item.display)) return "Filipino";
  if (/How old are you/i.test(item.display)) return "32";
  if (/parents healthy/i.test(item.display)) return "My parents are healthy.";
  if (/husband's occupation/i.test(item.display)) return "Driver";
  if (/husband's monthly income/i.test(item.display)) return "20,000 pesos";
  if (/children do you have/i.test(item.display)) return "One son, five years old";
  if (/who will take care of your children/i.test(item.display)) return "My mother";
  if (/fully support/i.test(item.display)) return "Yes, fully supported with backup care";
  if (/family emergency/i.test(item.display)) return "Only a serious emergency with backup care available";
  if (/years do you plan/i.test(item.display)) return "Six years";
  if (/percentage will you send home/i.test(item.display)) return "60 percent";
  if (/percentage or amount will you keep/i.test(item.display)) return "40 percent";
  if (/money sent home/i.test(item.display)) return "Tuition and family living costs";
  if (/past employers or work contracts/i.test(item.display)) return "One";
  if (/job located/i.test(item.display)) return "Hong Kong";
  if (/start and end dates/i.test(item.display)) return "January 2022 to January 2024";
  if (/How large was the flat/i.test(item.display)) return "600 square feet";
  if (/family members were there/i.test(item.display)) return "Three family members and one helper";
  if (/exact daily duties/i.test(item.display)) return "Baby care, cooking, cleaning and hand washing";
  if (/reason you left/i.test(item.display)) return "Finished contract";
  if (/sleep and wake up/i.test(item.display)) return "10 PM to 6 AM";
  if (/favorite hobbies/i.test(item.display)) return "Cooking and reading";
  if (/day off/i.test(item.display)) return "Go to church and call my family";
  if (/Do you|Are you|Can you|Have you|Is your CV/i.test(item.display)) return "Yes";
  return "I have relevant experience and I am willing to learn.";
}

async function main() {
  const { getSupabase } = await import("../src/lib/booking/db");
  const { ADVANCED_SECTIONS } = await import("../src/lib/interview/shared-questions");
  const { getQuestionsForInterview } = await import("../src/lib/interview/store");
  const { getMemoryRuntimeItems, getRequiredFlowItems } = await import("../src/lib/interview/flow");
  const { regenerateInterviewOutputs } = await import("../src/lib/interview/regenerate");
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase is not configured");

  const token = randomBytes(16).toString("hex");
  const now = Date.now();
  const baseInterview = {
    token,
    worker_name: "E2E Candidate",
    maid_no: "E2E-001",
    resume_text: "E2E Candidate, Filipino, 32, two years of baby care experience.",
    customer_id: null,
    plan: "advanced" as const,
    sections: ADVANCED_SECTIONS.filter((section) => !section.required).map((section) => section.key),
    mode: "per-question" as const,
    status: "in_progress" as const,
    photos: [],
    flow_state: {},
  };
  const { data: created, error: createError } = await supabase
    .from("interviews")
    .insert(baseInterview)
    .select("id, token, worker_name, maid_no, resume_text, report, status, customer_id, plan, sections, mode, photos, flow_state, created_at")
    .single();
  if (createError || !created) throw new Error(`Create E2E interview failed: ${createError?.message}`);
  const id = created.id as string;
  console.log(`Created temporary E2E interview ${id}`);

  try {
    const questions = await getQuestionsForInterview(created);
    if (questions.length !== 153) throw new Error(`Expected 153 selected questions, received ${questions.length}`);
    const memory = getMemoryRuntimeItems(questions);
    if (!memory.instruction || !memory.recall) throw new Error("Memory instruction/recall pair is missing");
    const flowState = {
      version: 1,
      currentIndex: 0,
      employerCount: 1,
      lang: "en",
      step: "photos",
      memory: {
        instructionRuntimeKey: memory.instruction.runtimeKey,
        recallRuntimeKey: memory.recall.runtimeKey,
        answeredAt: new Date(now - 650_000).toISOString(),
        completedAt: new Date(now).toISOString(),
        delaySeconds: 650,
        timedOut: false,
        status: "completed",
      },
      supplement: {
        status: "completed",
        data: {
          DOB: "1994-01-02",
          nationality: "Filipino",
          personalData: { nationality: "Filipino" },
          family: { father: { age: "60" }, mother: { age: "58" }, children: { maleCount: "1", femaleCount: "0", ages: "5" } },
          employers: [{ index: 0, dayOff: "Sunday", salary: "HK$4,500" }],
          petType: "both",
        },
      },
    };
    const { error: stateError } = await supabase.from("interviews").update({ flow_state: flowState }).eq("id", id);
    if (stateError) throw new Error(`Save flow state failed: ${stateError.message}`);
    created.flow_state = flowState;

    const required = getRequiredFlowItems({ questions, plan: "advanced", employerCount: 1 });
    if (required.length !== 153) throw new Error(`Expected 153 runtime answers, received ${required.length}`);
    const questionById = new Map(questions.map((question) => [question.id, question]));
    const rows = required.map((item) => ({
      interview_id: id,
      question_id: item.qid,
      runtime_key: item.runtimeKey,
      question_text: item.display,
      attempt: 1,
      transcript: answerFor(item, questionById.get(item.qid)?.rubric, memory.instruction?.display),
      passed: null,
    }));
    // 先落庫前 80 題，模擬工人答到一半退出（舊面試 flow_state={} 場景）
    for (let index = 0; index < 80; index += 50) {
      const { error } = await supabase.from("interview_answers").insert(rows.slice(index, Math.min(index + 50, 80)));
      if (error) throw new Error(`Insert partial answers ${index} failed: ${error.message}`);
    }
    // 斷點續答驗證：從 DB 讀回部分作答，按 GET 路由相同邏輯推導續答位置
    const { deriveResumeStateFromAnswers, missingRequiredRuntimeKeys } = await import("../src/lib/interview/flow");
    const { data: partialRows, error: partialError } = await supabase
      .from("interview_answers")
      .select("question_id, runtime_key, attempt")
      .eq("interview_id", id);
    if (partialError) throw new Error(`Read partial answers failed: ${partialError.message}`);
    const derived = deriveResumeStateFromAnswers({ questions, plan: "advanced", answers: partialRows || [] });
    if (!derived || derived.currentIndex !== 80) {
      throw new Error(`Resume derivation mismatch (expected index 80): ${JSON.stringify(derived)}`);
    }
    console.log("Resume OK: empty flow_state + 80 answers in DB → derived resume index 80");
    for (let index = 80; index < rows.length; index += 50) {
      const { error } = await supabase.from("interview_answers").insert(rows.slice(index, index + 50));
      if (error) throw new Error(`Insert answers ${index} failed: ${error.message}`);
    }
    // 閉環校驗：全部必答題已答，提交校驗無缺失
    const missing = missingRequiredRuntimeKeys(required, rows.map((row) => row.runtime_key));
    if (missing.length > 0) throw new Error(`Required answers still missing: ${missing.join(",")}`);
    console.log(`Inserted ${rows.length} synthetic answers; generating report, CV and assessments…`);
    const { generationErrors } = await regenerateInterviewOutputs(id);
    const { data: result, error: resultError } = await supabase
      .from("interviews")
      .select("report, cv, assessments, generation_errors")
      .eq("id", id)
      .single();
    if (resultError) throw new Error(`Read generated outputs failed: ${resultError.message}`);
    const assessments = result.assessments || [];
    console.log("Generation diagnostics:", JSON.stringify({
      generationErrors,
      sections: assessments.map((entry: { section: string; title?: string; tier?: string; note?: string }) => ({
        section: entry.section,
        title: entry.title,
        tier: entry.tier,
        note: entry.note,
      })),
    }));
    const binary = assessments.filter((entry: { section: string }) => ["infant-care", "child-care", "pet-care", "housework-cooking"].includes(entry.section));
    const aptitude = assessments.find((entry: { section: string }) => entry.section === "aptitude");
    const disc = assessments.find((entry: { section: string }) => entry.section === "disc");
    if (binary.length !== 4 || binary.some((entry: { total: number; max: number }) => entry.total !== 12 || entry.max !== 12)) {
      throw new Error(`Binary assessment mismatch: ${JSON.stringify(binary.map((entry: { section: string; total: number; max: number }) => [entry.section, entry.total, entry.max]))}`);
    }
    if (!aptitude || aptitude.modules?.some((module: { total: number; max: number }) => module.total !== 10 || module.max !== 10)) {
      throw new Error(`Aptitude assessment mismatch: ${JSON.stringify(aptitude?.modules)}`);
    }
    if (!disc || disc.counts?.S !== 10) throw new Error(`DISC mismatch: ${JSON.stringify(disc)}`);
    if (!result.cv || result.cv.workDuties?.length !== 6 || result.cv.general12?.length !== 12 || result.cv.health?.length !== 10) {
      throw new Error("Generated CV is incomplete");
    }
    if (generationErrors.length > 0) throw new Error(`Generation errors: ${JSON.stringify(generationErrors)}`);
    console.log(JSON.stringify({ ok: true, answers: rows.length, binaryScores: binary.map((entry: { section: string; total: number }) => [entry.section, entry.total]), aptitude: aptitude.modules, disc: disc.counts, cvComplete: true, generationErrors }, null, 2));
  } finally {
    await supabase.from("interviews").delete().eq("id", id);
    console.log("Temporary E2E interview deleted");
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
