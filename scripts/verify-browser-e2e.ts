/**
 * Real Chromium interview UI E2E with fake camera + spoken TTS microphone input.
 * Creates and removes one temporary interview and its storage files. Run `npm run dev -- -p 3010` first.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { resolve } from "path";
import { randomBytes } from "crypto";
import { spawnSync } from "child_process";
import { chromium, type Page } from "@playwright/test";

for (const file of [".env.local", ".env"]) {
  try {
    for (const line of readFileSync(resolve(process.cwd(), file), "utf8").split("\n")) {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (match && process.env[match[1]] === undefined) process.env[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
  } catch { /* validation below reports missing configuration */ }
}

const BASE_URL = "http://localhost:3010";
const OUT_DIR = resolve(process.cwd(), "node_modules/.cache/browser-interview-e2e");
const BUCKET = "interview-videos";
mkdirSync(OUT_DIR, { recursive: true });

async function waitForServer() {
  for (let attempt = 0; attempt < 90; attempt += 1) {
    try {
      const res = await fetch(BASE_URL);
      if (res.status < 500) return;
    } catch { /* server is starting */ }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error("Next.js server is not ready on port 3010");
}

async function makeMicrophoneWav() {
  const mp3 = resolve(OUT_DIR, "spoken-answer.mp3");
  const wav = resolve(OUT_DIR, "microphone.wav");
  if (!existsSync(wav)) {
    const { synthesizeSpeech } = await import("../src/lib/interview/tts");
    const speech = await synthesizeSpeech(
      "One. Hong Kong. One bottle of fresh milk, two boxes of Panadol, three red apples, and pick up the child at four thirty PM. I will upload my photos.",
      "en"
    );
    if (!speech) throw new Error("Unable to generate spoken answer");
    writeFileSync(mp3, speech.buffer);
    const converted = spawnSync("ffmpeg", [
      "-y", "-stream_loop", "20", "-i", mp3,
      "-t", "300", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wav,
    ], { encoding: "utf8" });
    if (converted.status !== 0) throw new Error(`ffmpeg failed: ${converted.stderr}`);
  }
  return wav;
}

function answerFor(item: { display: string; rubric: unknown }) {
  const rubric = item.rubric as Record<string, unknown> | null;
  if (item.rubric && (item.rubric as { kind?: string }).kind === "choice") return "C";
  if (item.rubric && (item.rubric as { kind?: string }).kind === "scale") {
    return String((rubric?.bands as Record<string, string> | undefined)?.["5"] || "I remember all items accurately.");
  }
  if (/full name/i.test(item.display)) return "Browser E2E Candidate";
  if (/nationality/i.test(item.display)) return "Filipino";
  if (/How old are you/i.test(item.display)) return "32";
  if (/past employers or work contracts/i.test(item.display)) return "One";
  if (/job located/i.test(item.display)) return "Hong Kong";
  if (/start and end dates/i.test(item.display)) return "January 2022 to January 2024";
  if (/How large was the flat/i.test(item.display)) return "600 square feet";
  if (/family members were there/i.test(item.display)) return "Three family members and one helper";
  if (/exact daily duties/i.test(item.display)) return "Baby care, cooking and cleaning";
  if (/reason you left/i.test(item.display)) return "Finished contract";
  if (/parents healthy/i.test(item.display)) return "My parents are healthy";
  if (/children do you have/i.test(item.display)) return "One son, five years old";
  if (/who will take care of your children/i.test(item.display)) return "My mother";
  if (/fully support/i.test(item.display)) return "Yes, with backup care";
  if (/family emergency/i.test(item.display)) return "Only serious emergencies with backup care";
  if (/years do you plan/i.test(item.display)) return "Six years";
  if (/percentage will you send home/i.test(item.display)) return "60 percent";
  if (/percentage or amount will you keep/i.test(item.display)) return "40 percent";
  if (/money sent home/i.test(item.display)) return "Tuition and living costs";
  if (/sleep and wake up/i.test(item.display)) return "10 PM to 6 AM";
  if (/favorite hobbies/i.test(item.display)) return "Cooking and reading";
  if (/day off/i.test(item.display)) return "Go to church and call my family";
  if (/Do you|Are you|Can you|Have you|Is your CV/i.test(item.display)) return "Yes";
  return "I have relevant experience and I am willing to learn.";
}

async function openAndStart(page: Page, token: string) {
  await page.goto(`${BASE_URL}/interview/${token}`, { waitUntil: "domcontentloaded" });
  try {
    await page.getByRole("button", { name: "Agree & Start" }).waitFor({ timeout: 60_000 });
  } catch (error) {
    console.error("Interview page did not reach consent:", await page.locator("body").innerText().catch(() => "<no body>"));
    await page.screenshot({ path: resolve(OUT_DIR, "consent-failure.png"), fullPage: true });
    throw error;
  }
  await page.getByRole("button", { name: "Agree & Start" }).click();
  const start = page.getByRole("button", { name: "Start Interview" });
  await start.waitFor({ timeout: 60_000 });
  await start.click();
}

async function recordCurrent(page: Page, label: string) {
  console.log(`Recording ${label}…`);
  const start = page.getByRole("button", { name: "Start Answering" });
  await start.waitFor({ timeout: 60_000 });
  await start.click();
  const stop = page.getByRole("button", { name: "Stop & Submit Answer" });
  await stop.waitFor({ timeout: 15_000 });
  await page.waitForTimeout(8_000);
  const responsePromise = page.waitForResponse(
    (response) => response.url().includes("/api/interview/") && response.url().endsWith("/answer") && response.request().method() === "POST",
    { timeout: 90_000 }
  );
  await stop.click();
  const response = await responsePromise;
  const body = await response.text();
  if (response.status() !== 200) throw new Error(`${label} answer failed (${response.status()}): ${body}`);
  const parsed = JSON.parse(body);
  if (!parsed.transcript?.trim()) throw new Error(`${label} produced an empty transcript`);
  console.log(`✓ ${label}: recorded, uploaded and transcribed`);
  await page.waitForTimeout(500);
}

async function main() {
  await waitForServer();
  const microphoneWav = await makeMicrophoneWav();
  const { getSupabase } = await import("../src/lib/booking/db");
  const { buildInterviewFlow, createInitialFlowState, createLoopDefinitions, getRequiredFlowItems } = await import("../src/lib/interview/flow");
  const { LOOP_SECTIONS } = await import("../src/lib/interview/question-banks-v3");
  const { getQuestionsForInterview } = await import("../src/lib/interview/store");
  const supabase = getSupabase();
  if (!supabase) throw new Error("Supabase is not configured");

  const token = randomBytes(16).toString("hex");
  const { data: created, error: createError } = await supabase
    .from("interviews")
    .insert({
      token,
      worker_name: "Browser E2E Candidate",
      maid_no: "BROWSER-E2E-001",
      resume_text: "Browser E2E Candidate, Filipino, 32, experienced in baby care.",
      customer_id: null,
      plan: "advanced",
      sections: ["aptitude"],
      mode: "per-question",
      status: "pending",
      photos: [],
      flow_state: createInitialFlowState("en"),
    })
    .select("id, token, worker_name, maid_no, resume_text, report, status, customer_id, plan, sections, mode, photos, flow_state, created_at")
    .single();
  if (createError || !created) throw new Error(`Create browser interview failed: ${createError?.message}`);
  const interviewId = created.id as string;
  let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;
  console.log(`Created temporary browser interview ${interviewId}`);

  try {
    const questions = await getQuestionsForInterview(created);
    const regular = buildInterviewFlow({
      questions,
      plan: "advanced",
      employerCount: 1,
      loopDefinitions: createLoopDefinitions(questions, LOOP_SECTIONS),
    });
    const countIndex = regular.findIndex((item) => item.display === LOOP_SECTIONS["adv-employer"].countText);
    const employerItem = regular.find((item) => item.category === "adv-employer" && item.employerIndex === 1);
    const instructionIndex = regular.findIndex((item) => item.role === "memory-instruction");
    const q70Index = regular.findIndex((item) => item.category === "adv-portfolio");
    if (countIndex < 0 || !employerItem || instructionIndex < 0 || q70Index < 0) throw new Error("Required browser steps are missing");
    const initial = createInitialFlowState("en");
    initial.currentIndex = countIndex;
    initial.step = "perq";
    const { error: initialError } = await supabase.from("interviews").update({ flow_state: initial }).eq("id", interviewId);
    if (initialError) throw new Error(`Save initial flow failed: ${initialError.message}`);

    const chromePath = [
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/opt/homebrew/bin/chromium",
    ].find((path) => existsSync(path));
    browser = await chromium.launch({
      executablePath: chromePath,
      headless: true,
      args: [
        "--use-fake-device-for-media-stream",
        "--use-fake-ui-for-media-stream",
        `--use-file-for-fake-audio-capture=${microphoneWav}`,
        "--autoplay-policy=no-user-gesture-required",
        "--disable-background-timer-throttling",
        "--disable-backgrounding-occluded-windows",
        "--disable-renderer-backgrounding",
      ],
    });
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      permissions: ["camera", "microphone"],
    });
    const page = await context.newPage();
    page.on("pageerror", (error) => console.error("Browser page error:", error.message));
    page.on("requestfailed", (request) => console.error("Browser request failed:", request.url(), request.failure()?.errorText));
    page.on("response", (response) => {
      if (response.url().includes("/api/interview/") && response.status() >= 400) {
        console.error("Interview API response:", response.status(), response.url());
      }
    });

    // Real Q28 recording and dynamic Employer #1 loop.
    await openAndStart(page, token);
    await recordCurrent(page, "Q28 employer count");
    await page.getByRole("button", { name: "1", exact: true }).waitFor({ timeout: 30_000 });
    await page.screenshot({ path: resolve(OUT_DIR, "employer-count.png"), fullPage: true });
    await page.getByRole("button", { name: "1", exact: true }).click();
    await page.getByText("Employer #1", { exact: false }).first().waitFor({ timeout: 30_000 });
    await recordCurrent(page, "Employer #1 first loop question");
    await page.screenshot({ path: resolve(OUT_DIR, "employer-loop.png"), fullPage: true });

    // Fill all non-UI answers, leaving memory and Q70 for real browser recording.
    const required = getRequiredFlowItems({
      questions,
      plan: "advanced",
      employerCount: 1,
      loopDefinitions: createLoopDefinitions(questions, LOOP_SECTIONS),
    });
    if (required.length !== 87) throw new Error(`Expected 87 required items, got ${required.length}`);
    const skip = new Set([
      regular[countIndex].runtimeKey,
      employerItem.runtimeKey,
      regular[instructionIndex].runtimeKey,
      regular[q70Index].runtimeKey,
      "memory-delayed",
    ]);
    const questionById = new Map(questions.map((question) => [question.id, question]));
    const rows = required.filter((item) => {
      if (skip.has(item.runtimeKey)) return false;
      if (item.role === "memory-delayed") return false;
      return true;
    }).map((item) => ({
      interview_id: interviewId,
      question_id: item.qid,
      runtime_key: item.runtimeKey,
      question_text: item.display,
      attempt: 1,
      transcript: answerFor({ ...item, rubric: questionById.get(item.qid)?.rubric }),
      passed: null,
    }));
    for (let index = 0; index < rows.length; index += 50) {
      const { error } = await supabase.from("interview_answers").insert(rows.slice(index, index + 50));
      if (error) throw new Error(`Insert remaining answers failed: ${error.message}`);
    }

    // Real delayed-memory instruction.
    let flowState = initial;
    flowState.employerCount = 1;
    flowState.currentIndex = instructionIndex;
    flowState.step = "perq";
    const { error: instructionStateError } = await supabase.from("interviews").update({ flow_state: flowState }).eq("id", interviewId);
    if (instructionStateError) throw new Error(`Save instruction state failed: ${instructionStateError.message}`);
    await openAndStart(page, token);
    await recordCurrent(page, "Memory immediate repetition");

    // Put server timestamp at 10 minutes ago; recall must appear automatically.
    const { data: afterInstruction, error: readInstructionError } = await supabase
      .from("interviews").select("flow_state").eq("id", interviewId).single();
    if (readInstructionError) throw new Error(`Read memory state failed: ${readInstructionError.message}`);
    flowState = afterInstruction.flow_state;
    flowState.memory.answeredAt = new Date(Date.now() - 610_000).toISOString();
    flowState.currentIndex = instructionIndex + 1;
    flowState.step = "perq";
    const { error: recallStateError } = await supabase.from("interviews").update({ flow_state: flowState }).eq("id", interviewId);
    if (recallStateError) throw new Error(`Save recall state failed: ${recallStateError.message}`);
    await openAndStart(page, token);
    await page.getByText("Can you recall the 4 items", { exact: false }).waitFor({ timeout: 60_000 });
    await page.screenshot({ path: resolve(OUT_DIR, "delayed-recall.png"), fullPage: true });
    await recordCurrent(page, "Delayed memory recall at 10 minutes");

    // Real Q70, supplement form and applicant photo upload.
    const { data: afterRecall, error: readRecallError } = await supabase
      .from("interviews").select("flow_state").eq("id", interviewId).single();
    if (readRecallError) throw new Error(`Read completed memory state failed: ${readRecallError.message}`);
    flowState = afterRecall.flow_state;
    flowState.currentIndex = q70Index;
    flowState.step = "perq";
    flowState.supplement = { status: "pending", data: null };
    const { error: q70StateError } = await supabase.from("interviews").update({ flow_state: flowState }).eq("id", interviewId);
    if (q70StateError) throw new Error(`Save Q70 state failed: ${q70StateError.message}`);
    await openAndStart(page, token);
    await recordCurrent(page, "Q70 portfolio instruction");

    await page.getByText("CV template supplements").waitFor({ timeout: 60_000 });
    await page.getByLabel("出生日期 / Date of birth").fill("1994-01-02");
    await page.getByLabel("父親年齡 / Father's age").fill("60");
    await page.screenshot({ path: resolve(OUT_DIR, "supplement.png"), fullPage: true });
    const supplementSavePromise = page.waitForResponse(
      (response) => response.url().endsWith(`/api/interview/${token}`) && response.request().method() === "PATCH" && Boolean(response.request().postData()?.includes('"supplement"')),
      { timeout: 60_000 }
    );
    await page.getByRole("button", { name: "Save and continue" }).click();
    const supplementSaveResponse = await supplementSavePromise;
    if (supplementSaveResponse.status() !== 200) {
      throw new Error(`Supplement save failed: ${await supplementSaveResponse.text()}`);
    }
    // completeSupplement also persists the next per-question step; wait for that write to finish.
    await page.getByRole("button", { name: "Start Answering" }).waitFor({ timeout: 60_000 });
    await page.waitForTimeout(1500);
    // Other optional-module answers were inserted above; resume directly at the final photo step.
    const { data: afterSupplement, error: afterSupplementError } = await supabase
      .from("interviews").select("flow_state").eq("id", interviewId).single();
    if (afterSupplementError) throw new Error(`Read supplement state failed: ${afterSupplementError.message}`);
    flowState = afterSupplement.flow_state;
    flowState.currentIndex = regular.length;
    flowState.step = "photos";
    const { error: photoStateError } = await supabase.from("interviews").update({ flow_state: flowState }).eq("id", interviewId);
    if (photoStateError) throw new Error(`Save photo state failed: ${photoStateError.message}`);
    await openAndStart(page, token);

    const png = resolve(OUT_DIR, "applicant.png");
    writeFileSync(png, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64"));
    try {
      await page.locator('input[type="file"]').first().waitFor({ state: "attached", timeout: 60_000 });
    } catch (error) {
      console.error("Photo step was not reached:", await page.locator("body").innerText().catch(() => "<no body>"));
      await page.screenshot({ path: resolve(OUT_DIR, "photos-failure.png"), fullPage: true });
      throw error;
    }
    const photoSavePromise = page.waitForResponse(
      (response) => response.url().endsWith(`/api/interview/${token}`) && response.request().method() === "PATCH" && Boolean(response.request().postData()?.includes('"photos":[')),
      { timeout: 60_000 }
    );
    await page.locator('input[type="file"]').first().setInputFiles(png);
    const photoSaveResponse = await photoSavePromise;
    console.log("Photo metadata request:", photoSaveResponse.request().postData());
    if (photoSaveResponse.status() !== 200) {
      throw new Error(`Photo metadata save failed (${photoSaveResponse.status()}): ${await photoSaveResponse.text()}`);
    }
    console.log("Photo metadata response:", await photoSaveResponse.text());
    await page.screenshot({ path: resolve(OUT_DIR, "photo-uploaded.png"), fullPage: true });
    await page.getByRole("button", { name: "Submit & Finish" }).waitFor({ timeout: 60_000 });
    const sessionResponsePromise = page.waitForResponse(
      (response) => response.url().endsWith(`/api/interview/${token}/session`) && response.request().method() === "POST",
      { timeout: 60_000 }
    );
    await page.getByRole("button", { name: "Submit & Finish" }).click();
    const sessionResponse = await sessionResponsePromise;
    if (sessionResponse.status() !== 200) {
      throw new Error(`Final session failed (${sessionResponse.status()}): ${await sessionResponse.text()}`);
    }
    await page.getByText("Interview Submitted").waitFor({ timeout: 60_000 });
    await page.screenshot({ path: resolve(OUT_DIR, "submitted.png"), fullPage: true });

    let result: {
      status: string;
      generation_errors?: { stage?: string; message?: string }[];
      cv?: { workDuties?: unknown[]; general12?: unknown[]; health?: unknown[] } | null;
      assessments?: unknown;
      photos?: { kind: string; path?: string }[];
    } | null = null;
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const { data } = await supabase
        .from("interviews")
        .select("status, generation_errors, cv, assessments, photos")
        .eq("id", interviewId)
        .single();
      if (data?.status === "completed") { result = data; break; }
      await page.waitForTimeout(3000);
    }
    if (!result) throw new Error("Background report/CV/assessment generation timed out");
    if (result.generation_errors?.length) throw new Error(`Generation errors: ${JSON.stringify(result.generation_errors)}`);
    if (!result.cv || result.cv.workDuties?.length !== 6 || result.cv.general12?.length !== 12 || result.cv.health?.length !== 10) {
      throw new Error("Browser-generated CV is incomplete");
    }
    console.log("Saved photos:", JSON.stringify(result.photos));
    if (!result.photos?.some((photo: { kind: string }) => photo.kind === "applicant")) {
      throw new Error("Applicant photo was not saved");
    }
    const targetKeys = [regular[countIndex].runtimeKey, employerItem.runtimeKey, regular[instructionIndex].runtimeKey, regular[q70Index].runtimeKey];
    const { data: recordedAnswers } = await supabase
      .from("interview_answers")
      .select("runtime_key, video_path, audio_path, transcript")
      .eq("interview_id", interviewId)
      .or(`runtime_key.in.(${[...targetKeys, required.find((item) => item.role === "memory-delayed")!.runtimeKey].join(",")})`);
    if ((recordedAnswers || []).length !== 5 || (recordedAnswers || []).some((answer) => !answer.video_path || !answer.audio_path || !answer.transcript?.trim())) {
      throw new Error(`Real recording evidence is incomplete: ${JSON.stringify(recordedAnswers)}`);
    }
    console.log(JSON.stringify({ ok: true, realRecordings: 5, dynamicEmployerLoop: true, delayedRecall: true, supplement: true, applicantPhoto: true, cvComplete: true, generationErrors: result.generation_errors }, null, 2));
    await context.close();
  } finally {
    if (browser) await browser.close();
    const { data: answers } = await supabase.from("interview_answers").select("video_path, audio_path").eq("interview_id", interviewId);
    const { data: interview } = await supabase.from("interviews").select("photos").eq("id", interviewId).single();
    const paths = [
      ...(answers || []).flatMap((answer) => [answer.video_path, answer.audio_path]),
      ...((interview?.photos || []) as { path?: string }[]).map((photo) => photo.path),
    ].filter(Boolean) as string[];
    if (paths.length) await supabase.storage.from(BUCKET).remove(paths);
    await supabase.from("interviews").delete().eq("id", interviewId);
    console.log("Temporary browser interview and uploaded files deleted");
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
