/** Real OpenHubs structured-CV smoke check with synthetic answers; no Supabase access. */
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

const QA = [
  ["Can you tell me your full name?", "Test Candidate"],
  ["What is your nationality?", "Filipino"],
  ["How old are you?", "32"],
  ["Are your parents healthy or deceased?", "My parents are healthy."],
  ["What is your husband's occupation back home?", "He is a driver."],
  ["Roughly what is your husband's monthly income?", "About 20,000 pesos."],
  ["How many children do you have and how old are they?", "One son, five years old."],
  ["While you work in Hong Kong, who will take care of your children?", "My mother will care for him."],
  ["Does your husband and family fully support your decision to work in Hong Kong?", "Yes, they fully support me."],
  ["Under what family emergency at home would you feel forced to request leave and return home?", "Only a serious emergency, and my mother can provide backup care."],
  ["How many years do you plan or hope to work in Hong Kong in total?", "Six years."],
  ["When you receive your monthly salary, about what percentage will you send home?", "60 percent."],
  ["About what percentage or amount will you keep for your own daily expenses?", "40 percent."],
  ["What is the money sent home mainly used for?", "My child's tuition and family living costs."],
  ["Do you have experience taking care of newborn babies (0-2 yrs old), and are you willing to do so?", "Yes, two years of experience and I am willing."],
  ["Are you willing to cook daily meals and learn Hong Kong style dishes?", "Yes, I am willing to learn."],
  ["How many past employers or work contracts have you had in total?", "One."],
  ["For Employer #1, where was the job located?", "Hong Kong."],
  ["What were the start and end dates (Month/Year) of employment for Employer #1?", "January 2022 to January 2024."],
  ["How large was the flat or house (in sq. ft.) for Employer #1?", "600 square feet."],
  ["How many family members were there, and how many helpers were in the house for Employer #1?", "Three family members and one helper."],
  ["What were your exact daily duties for Employer #1?", "Baby care, cooking, cleaning and hand washing."],
  ["What was the main reason you left or finished the contract with Employer #1?", "Finished contract."],
  ["Do you smoke?", "No."],
  ["Do you drink alcohol?", "No."],
  ["Do you have any tattoos on your body?", "No."],
  ["What time do you usually go to sleep and wake up?", "10 PM to 6 AM."],
  ["Are you able and willing to wake up at night to care for a baby or elderly person?", "Yes."],
  ["Do you agree never to film or post pictures of your employer's home, family, or kids online?", "Yes, I agree."],
  ["Have you ever been rejected for any visa to Hong Kong or other countries?", "No."],
  ["Can you provide a reference letter or phone number of your last employer for verification?", "Yes, I can provide a reference letter."],
  ["What are your favorite hobbies?", "Cooking and reading."],
  ["What do you usually do and where do you go on your day off?", "I go to church and call my family."],
] as const;

async function main() {
  const { generateCvV2 } = await import("../src/lib/interview/cv-v2");
  const cv = await generateCvV2("Test Candidate", QA.map(([question, answer]) => ({ question, answer })), {
    maidNo: "TEST-001",
    interviewDate: "2026-10-24",
    supplement: {
      DOB: "1994-01-02",
      family: { father: { age: "60" }, mother: { age: "58" } },
      employers: [{ index: 0, dayOff: "Sunday", salary: "HK$4,500" }],
    },
    photos: [{ kind: "applicant", path: "photos/test/applicant-1.jpg" }, { kind: "dish", label: "Steamed egg", path: "photos/test/dish-1.jpg" }],
  });
  if (cv.workDuties.length !== 6 || cv.general12.length !== 12 || cv.health.length !== 10 || cv.security.length !== 6) {
    throw new Error("Generated CV does not contain every fixed template row.");
  }
  if (cv.employers[0]?.dayOff !== "Sunday" || cv.employers[0]?.salary !== "HK$4,500") {
    throw new Error("Employer supplement merge failed.");
  }
  if (!cv.familyRisk.every((entry) => ["low", "high", "unknown"].includes(entry.risk))) {
    throw new Error("Family risk was not preserved.");
  }
  console.log(JSON.stringify({
    ok: true,
    fullName: cv.fullName,
    workDuties: cv.workDuties.length,
    general12: cv.general12.length,
    health: cv.health.length,
    security: cv.security.length,
    employers: cv.employers.length,
    familyRisks: cv.familyRisk.map((entry) => entry.risk),
    supplement: { DOB: cv.DOB, dayOff: cv.employers[0]?.dayOff, salary: cv.employers[0]?.salary },
  }, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
