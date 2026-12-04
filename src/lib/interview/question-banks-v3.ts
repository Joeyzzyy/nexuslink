/**
 * 題庫 v4：Basic 50 題原劇本 + 五份甲方評分表（Advanced 附加模組拆分）
 * 來源：docs/basic cv questions.docx + docs/ 五份評分表
 *
 * - BASIC50_QUESTIONS：Basic Plan 新初審問卷（basic-* 章節，前雇主按合約迴圈）
 * - ASSESSMENT_QUESTIONS：4 張照顧/家務評分表，共 48 題 binary
 * - APTITUDE_QUESTIONS：M1–M4 共 8 題 scale + 1 題不評分記憶指示
 * - PERSONALITY_QUESTIONS：10 題 DISC choice
 * - rubric 隨種子寫入 interview_questions.rubric 列，AI 按完整標準自動評分
 */

import { EMPLOYER_LOOP_TEMPLATE, type QuestionSection, type SharedQuestion } from "./shared-questions";

// 兼容僅從題庫文件載入章節定義的讀取方。
export { ADVANCED_SECTIONS } from "./shared-questions";

// ════════════════════════════════════════════════════════════════
// 評分標準（rubric）類型
// ════════════════════════════════════════════════════════════════

/** PASS/FAIL 二值評分（嬰幼兒/小童/寵物/家務烹飪，各 12 題）。 */
export interface RubricBinary {
  kind: "binary";
  max: 1;
  /** 甲方評分表的完整 PASS 標準；須按整句語意及所有必要條件判斷，不是關鍵詞命中。 */
  passCriteria: string;
  /** 甲方評分表的完整 FAIL 標準。 */
  failCriteria: string;
  /** 讓 QuestionRubric 可安全讀取 role；binary 本身沒有記憶角色。 */
  role?: undefined;
  /** 粵語原文提問（AI 評分語境 + 參考） */
  promptYue: string;
}

/** 三檔評分 5/3/1（aptitude 的 M1–M4，每模組 2 題評分，各 /5，合計 /10）。 */
export interface RubricScale {
  kind: "scale";
  max: 5;
  bands: { 5: string; 3: string; 1: string };
  module: "M1" | "M2" | "M3" | "M4";
  /** 延遲記憶題須與記憶指示配對；一般 scale 題不設 role。 */
  role?: "memory-delayed";
  promptYue: string;
}

/** 記憶測試指示：要求立即複述以確認接收資料，但不納入任何分數。 */
export interface RubricInstruction {
  kind: "instruction";
  max: 0;
  role: "memory-instruction";
  promptYue: string;
}

/** DISC 選擇題（10 題，每題 A/B/C/D 對應 D/I/S/C） */
export interface RubricChoice {
  kind: "choice";
  /** 讓 QuestionRubric 可安全讀取 role；DISC 本身沒有記憶角色。 */
  role?: undefined;
  options: { key: "A" | "B" | "C" | "D"; disc: "D" | "I" | "S" | "C"; text: Record<string, string> }[];
}

export type QuestionRubric = RubricBinary | RubricScale | RubricChoice | RubricInstruction;

export interface AssessmentQuestion {
  section: string;
  question: string;
  rubric: QuestionRubric;
}

// ════════════════════════════════════════════════════════════════
// 前雇主迴圈泛化（basic-employer 9 題/位 + adv-employer 6 題/位）
// ════════════════════════════════════════════════════════════════

export interface LoopSectionDef {
  /** 問前僱主總數嘅題目原文（答完觸發數量選擇） */
  countText: string;
  /** 迴圈模板（可含 [k]；basic 模板無 [k]，由客戶端加「僱主#k」前綴） */
  templates: SharedQuestion[];
}

/** 各 Plan 嘅前雇主迴圈章節定義（key = 章節 category） */
export const LOOP_SECTIONS: Record<string, LoopSectionDef> = {
  "basic-employer": {
    countText: "How many past employers or work contracts have you had in total?",
    templates: [
      { section: "basic-employer", question: "Which country was this previous job located in?" },
      { section: "basic-employer", question: "What was the nationality of your employer?" },
      { section: "basic-employer", question: "How many family members were in the household?" },
      { section: "basic-employer", question: "What was the service period for this contract?" },
      { section: "basic-employer", question: "What was the size of the flat or house?" },
      { section: "basic-employer", question: "What were your exact duties in that household?" },
      { section: "basic-employer", question: "Did you have your own room or share a room?" },
      { section: "basic-employer", question: "Did you work with co-helpers or work alone?" },
      { section: "basic-employer", question: "What was your reason for leaving that contract?" },
    ],
  },
  // Advanced 70 題主體嘅前僱主迴圈（模板定義喺 shared-questions.ts CORE70_QUESTIONS）
  "adv-employer": {
    countText: "How many past employers or work contracts have you had in total?",
    templates: EMPLOYER_LOOP_TEMPLATE,
  },
};

// ════════════════════════════════════════════════════════════════
// Basic 50 題新劇本（basic cv questions.docx）
// ════════════════════════════════════════════════════════════════

export const BASIC_SECTIONS: QuestionSection[] = [
  { key: "basic-personal", label: { yue: "個人紀錄", zh: "个人纪录", en: "Personal Profile", id: "Profil Pribadi", tl: "Personal na Profile" } },
  { key: "basic-language", label: { yue: "語文能力", zh: "语文能力", en: "Language Proficiency", id: "Kemampuan Bahasa", tl: "Kakayahan sa Wika" } },
  { key: "basic-screening", label: { yue: "一般諮詢", zh: "一般咨询", en: "General Information Screening", id: "Penyaringan Informasi Umum", tl: "Pagsasala ng Pangkalahatang Impormasyon" } },
  { key: "basic-workexp", label: { yue: "工作經驗", zh: "工作经验", en: "Work Experience & Competency", id: "Pengalaman Kerja & Kompetensi", tl: "Karanasan sa Trabaho" } },
  { key: "basic-employer", label: { yue: "前僱主工作紀錄", zh: "前雇主工作纪录", en: "Previous Employer History", id: "Riwayat Majikan Sebelumnya", tl: "Kasaysayan ng Dating Amo" } },
  { key: "basic-declaration", label: { yue: "聲明確認", zh: "声明确认", en: "Final Declaration", id: "Deklarasi Akhir", tl: "Pangwakas na Deklarasyon" } },
];

export const BASIC_SECTION_KEYS = BASIC_SECTIONS.map((s) => s.key);

/** 迴圈數量題（Q41 之後、Q42 之前插入；與 Advanced 用同一原文） */
export const BASIC_EMPLOYER_COUNT = LOOP_SECTIONS["basic-employer"].countText;

export const BASIC50_QUESTIONS: SharedQuestion[] = [
  // ─── Section 1: Personal Profile（Q1–14）───
  { section: "basic-personal", question: "What is your full name?" },
  { section: "basic-personal", question: "What is your nationality?" },
  { section: "basic-personal", question: "What is your religion?" },
  { section: "basic-personal", question: "What is your date of birth?" },
  { section: "basic-personal", question: "What is your age?" },
  { section: "basic-personal", question: "What is your weight in kg?" },
  { section: "basic-personal", question: "What is your height in feet or centimeters?" },
  { section: "basic-personal", question: "What is your marital status?" },
  { section: "basic-personal", question: "How many sons do you have?" },
  { section: "basic-personal", question: "How many daughters do you have?" },
  { section: "basic-personal", question: "How many brothers do you have?" },
  { section: "basic-personal", question: "How many sisters do you have?" },
  { section: "basic-personal", question: "What is your birth order among siblings?" },
  { section: "basic-personal", question: "What is your highest education level?" },

  // ─── Section 2: Language Proficiency（Q15–17）───
  { section: "basic-language", question: "How is your Cantonese ability?" },
  { section: "basic-language", question: "How is your English ability?" },
  { section: "basic-language", question: "How is your Mandarin ability?" },

  // ─── Section 3: General Information Screening（Q18–31）───
  { section: "basic-screening", question: "Do you smoke?" },
  { section: "basic-screening", question: "Do you drink alcohol?" },
  { section: "basic-screening", question: "Do you eat pork?" },
  { section: "basic-screening", question: "Are you willing to handle pork?" },
  { section: "basic-screening", question: "Are you willing to take your day off on a day that is not Sunday?" },
  { section: "basic-screening", question: "Are you willing to accept monetary compensation to work on your holidays?" },
  { section: "basic-screening", question: "Are you willing to work for a family without your own room?" },
  { section: "basic-screening", question: "Are you willing to share job duties with other helpers?" },
  { section: "basic-screening", question: "Are you willing to take care of big dogs or big pets?" },
  { section: "basic-screening", question: "Do you accept security cameras at the employer's home in non-private areas?" },
  { section: "basic-screening", question: "Are you willing to take care of disabled elderly, help them take a bath, change diapers, go to the toilet, and accompany them to hospital?" },
  { section: "basic-screening", question: "Do you have driving experience?" },
  { section: "basic-screening", question: "Are you disabled or do you have any chronic diseases?" },
  { section: "basic-screening", question: "Do you have any tattoos?" },

  // ─── Section 4: Work Experience & Competency（Q32–41）───
  { section: "basic-workexp", question: "Do you have experience taking care of newborn babies?" },
  { section: "basic-workexp", question: "Do you have experience taking care of children?" },
  { section: "basic-workexp", question: "Do you have experience taking care of the elderly?" },
  { section: "basic-workexp", question: "Do you have experience taking care of disabled persons?" },
  { section: "basic-workexp", question: "Do you have cooking experience? What cuisine (Chinese, Western, Arabic, others)?" },
  { section: "basic-workexp", question: "Do you have general housework and hand-washing experience?" },
  { section: "basic-workexp", question: "Do you have experience caring for pets?" },
  { section: "basic-workexp", question: "How many total years of work experience do you have in Hong Kong?" },
  { section: "basic-workexp", question: "How many total years of work experience do you have in the Middle East?" },
  { section: "basic-workexp", question: "How many total years of work experience do you have in other countries (such as Singapore, Taiwan, Malaysia)?" },

  // ─── Section 5: Previous Employer History（迴圈：先問數量，再按每份合約問 9 題）───
  { section: "basic-employer", question: BASIC_EMPLOYER_COUNT },
  ...LOOP_SECTIONS["basic-employer"].templates,

  // ─── Section 6: Final Declaration（誠信聲明朗讀確認）───
  { section: "basic-declaration", question: "Do you declare that all information given in this document and attached CV is true, correct, and complete? Do you agree to allow the agency to process and present your data to potential employers in Hong Kong?" },
];

// ════════════════════════════════════════════════════════════════
// 五份甲方評分表（Advanced 附加測試章節）
// binary 按完整 passCriteria/failCriteria 評分；scale 按 bands；instruction 不評分。
// ════════════════════════════════════════════════════════════════

/** 三檔錄用建議閾值（各 12 題評分表通用）：10–12 優先 / 7–9 後備 / ≤6 拒絕 */
export const BINARY_TIERS = [
  { min: 10, tier: "highly-recommend", label: { zh: "優先聘用", en: "Highly Recommend" } },
  { min: 7, tier: "acceptable", label: { zh: "後備考慮", en: "Acceptable" } },
  { min: 0, tier: "reject", label: { zh: "不作考慮", en: "Reject" } },
] as const;

/** DISC 型描述（D/I/S/C），評分表註：S 與 C 型最適合一般家庭 */
export const DISC_PROFILES: Record<string, { label: string; description: string }> = {
  D: { label: "支配型", description: "行動力強、主導欲高，適合需要快速決斷嘅家庭。" },
  I: { label: "影響型", description: "熱情健談、善於互動，適合有小朋友、鍾意熱鬧氣氛嘅家庭。" },
  S: { label: "穩健型", description: "沉穩耐心、服從性高，最適合一般家庭（甲方建議）。" },
  C: { label: "謹慎型", description: "細緻守規、重視標準，最適合一般家庭（甲方建議）。" },
};

export const ASSESSMENT_QUESTIONS: AssessmentQuestion[] = [
  // ═══════ 嬰幼兒 (0-2歲) 照顧評分表（12 題）═══════
  { section: "infant-care", question: "What water temperature should you use for formula milk, and how do you test if it is too hot before feeding the baby?", rubric: { kind: "binary", max: 1, promptYue: "沖奶粉要用幾多度水？給 BB 喝之前，點樣測試會唔會太燙？", passCriteria: "使用約 70°C 的水沖奶粉，並在餵奶前把奶滴在手腕內側試溫。", failCriteria: "使用沸水或冷水沖奶、直接用嘴試飲，或餵奶前不試溫，均為不合格。" } },
  { section: "infant-care", question: "If the baby does not burp after 10 minutes of burping, how do you prevent spitting up when putting the baby down in the crib?", rubric: { kind: "binary", max: 1, promptYue: "BB 飲完奶掃風10分鐘都唔打嗝，放落床你可以點做避免吐奶？", passCriteria: "放下嬰兒時保持頭高腳低或側睡，不會立即讓嬰兒平躺，以防吐奶。", failCriteria: "隨意讓嬰兒平躺，或完全不理會吐奶風險，均為不合格。" } },
  { section: "infant-care", question: "If the baby is choking on milk or a foreign object and turning blue, what is your immediate action?", rubric: { kind: "binary", max: 1, promptYue: "如果 BB 畀奶/異物噎住、嘴唇發紫，你第一時間點救？", passCriteria: "立即施行嬰兒噎嗆急救，以 5 次拍背加 5 次壓胸處理，並立即叫救護車。", failCriteria: "大力拍頭、盲目用手挖嘴巴，或忽視急救需要，均為不合格。" } },
  { section: "infant-care", question: "Can you put plush toys, big pillows or thick blankets in the baby's crib? Why or why not?", rubric: { kind: "binary", max: 1, promptYue: "BB 嬰兒床上可以放毛公仔、大枕頭或厚被子嗎？點解？", passCriteria: "明確表示嬰兒床須保持清空，不可放毛公仔、大枕頭或厚被，並讓嬰兒仰睡以防窒息及 SIDS。", failCriteria: "在嬰兒床放被子或公仔包圍嬰兒，或讓嬰兒趴睡，均為不合格。" } },
  { section: "infant-care", question: "What is the correct sequence for running bath water, and would you leave the baby alone to grab shampoo outside?", rubric: { kind: "binary", max: 1, promptYue: "放洗澡水順序係咩？發現洗頭水喺出面，會行開拿嗎？", passCriteria: "先放冷水再放熱水，用手肘試水溫，並且無論發生甚麼事都絕不離開嬰兒或讓嬰兒離開視線。", failCriteria: "先放熱水以致容易燙傷，或離開並把嬰兒獨自留在水中，均為不合格。" } },
  { section: "infant-care", question: "How do you prepare solid food (puree) for a 6-month-old baby, and what should you watch out for when cooking fish?", rubric: { kind: "binary", max: 1, promptYue: "6個月 BB 糊仔點煮？煮魚肉要特別留意咩？", passCriteria: "把魚肉仔細去骨去刺，將食材煮後處理至細滑，並且不添加鹽、味精或其他調味。", failCriteria: "食材未打爛、沒有去骨去刺，或加入成人調味料，均為不合格。" } },
  { section: "infant-care", question: "If the baby runs a high fever (38.5°C) in the middle of the night, what are your steps?", rubric: { kind: "binary", max: 1, promptYue: "半夜發現 BB 發燒(38.5°C)，你嘅處理步驟係咩？", passCriteria: "立即量耳溫並記錄，替嬰兒換輕薄衣物或用溫水抹身，並即時通知僱主。", failCriteria: "蓋厚被焗汗，或隨意給嬰兒服用成人退燒藥，均為不合格。" } },
  { section: "infant-care", question: "How often should you change the baby's diaper, and how do you handle diaper rash?", rubric: { kind: "binary", max: 1, promptYue: "尿片多久換一次？有紅屁股點處理？", passCriteria: "每 2–3 小時及大便後立即換尿片；出現紅屁股時用溫水洗淨、擦乾並塗屁屁膏。", failCriteria: "半天才換一次尿片，或用濕紙巾大力搓擦紅腫處，均為不合格。" } },
  { section: "infant-care", question: "How do you clean and sterilize milk bottles after use, and how often?", rubric: { kind: "binary", max: 1, promptYue: "奶樽用完點清潔同消毒？多久消毒一次？", passCriteria: "把奶樽各部件拆開刷洗，並在每次使用後或每日以蒸氣或 UV 消毒機消毒。", failCriteria: "只用清水沖洗，或不進行高溫或 UV 消毒，均為不合格。" } },
  { section: "infant-care", question: "If the baby cries non-stop and refuses milk and sleep, what order do you check things in?", rubric: { kind: "binary", max: 1, promptYue: "BB 無故大哭、唔肯飲奶唔肯睡，你按咩順序檢查？", passCriteria: "依次檢查尿片、發燒、腸絞痛及衣服是否不適，並以溫和方式安撫嬰兒。", failCriteria: "大聲呵斥或用力搖晃嬰兒，均為不合格；搖晃可造成 Shaken Baby Syndrome。" } },
  { section: "infant-care", question: "When the baby starts crawling, what safety hazards should you watch for in the living room and on the changing table?", rubric: { kind: "binary", max: 1, promptYue: "BB 開始爬，客廳同換片枱有咩危險要注意？", passCriteria: "在換片枱上保持手不離嬰兒，封好插座及桌角，並把細小物件收好。", failCriteria: "把嬰兒留在高處而無人看管，或在地板留下細小物品，均為不合格。" } },
  { section: "infant-care", question: "How must you hold a 0-3 month old baby, and why?", rubric: { kind: "binary", max: 1, promptYue: "抱 0-3 個月大嘅 BB，手勢一定要點做？點解？", passCriteria: "抱 0–3 個月嬰兒時用手掌托住頭頸部，並說明原因是嬰兒頸肌尚未發育。", failCriteria: "隨意單手抱嬰兒，或任由嬰兒頭部向後仰，均為不合格。" } },

  // ═══════ 小童至青少年 (3-15歲) 照顧評估表（12 題）═══════
  { section: "child-care", question: "A child plays iPad non-stop after school and refuses to do homework. What do you do? Would you compromise?", rubric: { kind: "binary", max: 1, promptYue: "小朋友放學一直玩iPad唔肯做功課，你點做？會妥協嗎？", passCriteria: "堅定執行家規，以轉移注意力及定時提醒協助孩子做功課，不會因哭鬧而妥協。", failCriteria: "放任孩子繼續玩、幫忙隱瞞僱主，或大聲呵斥及爭吵，均為不合格。" } },
  { section: "child-care", question: "After school, how do you arrange the child's schedule for homework, revision and rest?", rubric: { kind: "binary", max: 1, promptYue: "放學後，你點安排小朋友做功課、溫習同休息時間表？", passCriteria: "按家規依次安排茶點、功課、溫習及休息，並查看學校手冊跟進功課。", failCriteria: "沒有計劃而隨意安排，或完全不管功課，均為不合格。" } },
  { section: "child-care", question: "At school pickup, a stranger claims to be a 'friend of the parents' and wants to take the child. What do you do?", rubric: { kind: "binary", max: 1, promptYue: "接放學有陌生人話係「父母朋友」要接走佢，你點做？", passCriteria: "對非指定接送人員絕對不放人，並即時打電話向僱主確認身份及安排。", failCriteria: "隨意讓對方帶走孩子，或接送時只顧看手機，均為不合格。" } },
  { section: "child-care", question: "A child throws a tantrum in public demanding a toy. How do you handle it?", rubric: { kind: "binary", max: 1, promptYue: "小朋友街上鬧脾氣哭鬧一定要買玩具，你點應對？", passCriteria: "保持冷靜，溫和而堅定地拒絕買玩具，把孩子帶離現場並安撫情緒。", failCriteria: "妥協購買玩具、大聲責罵孩子，或當街拉扯孩子，均為不合格。" } },
  { section: "child-care", question: "If a teenager talks back to you or has a bad attitude, how do you handle it?", rubric: { kind: "binary", max: 1, promptYue: "青少年如果不理你、頂嘴或者態度不好，你會點做？", passCriteria: "不與青少年對罵或爭吵，保持禮貌及尊重，並在事後冷靜告知僱主。", failCriteria: "與青少年對罵、故意冷暴力對待，或私下體罰，均為不合格。" } },
  { section: "child-care", question: "A child refuses vegetables and only wants snacks and soft drinks. How do you handle it?", rubric: { kind: "binary", max: 1, promptYue: "小朋友唔肯食菜只想食零食飲汽水，點處理？", passCriteria: "鼓勵孩子嘗試蔬菜，可把蔬菜切碎混入飯菜，並且不會隨意以零食或汽水代替正餐。", failCriteria: "隨意給零食代替正餐，或強行把食物硬塞給孩子，均為不合格。" } },
  { section: "child-care", question: "Do you do everything for the child, or guide them to do things themselves (like packing their school bag)?", rubric: { kind: "binary", max: 1, promptYue: "你會幫小朋友做完所有嘢(如收書包)，定教佢自己做？", passCriteria: "陪伴並引導孩子自己收拾及處理個人物品，以培養獨立能力和責任感。", failCriteria: "過度伺候並代做所有事情，或放任房間及物品凌亂，均為不合格。" } },
  { section: "child-care", question: "How do you prevent a child getting lost in a crowded mall, and what do you do if they get lost?", rubric: { kind: "binary", max: 1, promptYue: "去人多商場點防範走失？走失咗點做？", passCriteria: "在人多的地方讓孩子保持在視線內並緊隨，教孩子向工作人員或警察求助；一旦走失即打 999 並聯絡僱主。", failCriteria: "只顧看手機而沒有看管孩子，或走失後慌張得不知所措，均為不合格。" } },
  { section: "child-care", question: "When caring for older children (7-12 years old), what privacy boundaries apply for bathing and changing clothes?", rubric: { kind: "binary", max: 1, promptYue: "照顧大個少少嘅小朋友(7-12歲)，洗澡換衫有咩界線？", passCriteria: "尊重孩子隱私，洗澡換衫時關門及保護私密部位，並鼓勵孩子自行洗澡而只提供所需協助。", failCriteria: "沒有界線意識，例如不關門換衫或過度觸碰孩子，均為不合格。" } },
  { section: "child-care", question: "If a child gets a cut, bumps their head, or gets burned, what is your first aid?", rubric: { kind: "binary", max: 1, promptYue: "小朋友跌親流血、撞到頭或燙傷，第一時間點處理？", passCriteria: "燙傷立即沖冷水、流血時按壓止血，頭部撞擊後立即觀察並通知僱主。", failCriteria: "胡亂塗藥膏、忽視頭部撞擊，或不敢通知僱主，均為不合格。" } },
  { section: "child-care", question: "If you find a child lying, stealing things, or chatting with strangers online, what do you do?", rubric: { kind: "binary", max: 1, promptYue: "發現小朋友講大話、偷拿東西或私下上網交友？", passCriteria: "第一時間冷靜向僱主回報孩子的不良行為，不會幫忙隱瞞真相。", failCriteria: "幫忙隱瞞真相，或私下收受好處而保密，均為不合格。" } },
  { section: "child-care", question: "If a child has a serious accident, is unconscious or bleeding heavily, what phone number do you call first?", rubric: { kind: "binary", max: 1, promptYue: "小朋友發生嚴重意外昏迷或大出血，第一時間打咩電話？", passCriteria: "嚴重意外時立即打 999 報警求助，然後第一時間通知僱主。", failCriteria: "不知道 999 求助號碼，或表示要等僱主回家才處理，均為不合格。" } },

  // ═══════ 照顧寵物評估表（12 題）═══════
  { section: "pet-care", question: "Which human foods or plants are toxic and dangerous to dogs or cats?", rubric: { kind: "binary", max: 1, promptYue: "你知道有咩食物或植物對貓狗係劇毒，絕對唔食得嗎？", passCriteria: "能正確指出朱古力、葡萄、洋蔥、木糖醇及百合花等對貓狗有毒的食物或植物，並知道絕不可餵食。", failCriteria: "認為人類能吃的寵物就能吃，或會餵桌上剩菜，均為不合格。" } },
  { section: "pet-care", question: "How do you hold the dog leash during a walk, and what do you do if an aggressive dog approaches?", rubric: { kind: "binary", max: 1, promptYue: "出街散步狗繩要點握？遇到猛狗衝過來點做？", passCriteria: "散步時緊握狗繩且不看手機；遇到猛狗時拉開距離並擋在自己的狗前面保護。", failCriteria: "放任不拉狗繩，或邊散步邊看手機或聽歌，均為不合格。" } },
  { section: "pet-care", question: "If the dog tries to eat street trash, how do you stop it? How do you clean up poop during walks?", rubric: { kind: "binary", max: 1, promptYue: "狗狗街上亂咬垃圾點阻止？便便點清理？", passCriteria: "狗隻撿食垃圾時立即拉緊狗繩並拉開；散步時隨身帶便便袋清理大便及水瓶沖尿。", failCriteria: "放任狗隻撿食、不帶水瓶，或不清理便便，均為不合格。" } },
  { section: "pet-care", question: "When opening doors or windows, how do you prevent cats from escaping or jumping out?", rubric: { kind: "binary", max: 1, promptYue: "開窗或開大門時，點樣確保貓隻唔會衝出去或跳樓？", passCriteria: "開窗前確認防貓網已鎖好，出入大門時留意腳下，防止貓隻衝出或跳樓。", failCriteria: "開窗時不關防貓網，或出入大門不理會貓隻動向，均為不合格。" } },
  { section: "pet-care", question: "How often do you scoop the litter box, and what do you do if you see blood in urine or no stool?", rubric: { kind: "binary", max: 1, promptYue: "貓砂盆幾久清一次？發現血尿或無便便點做？", passCriteria: "每日至少清理貓砂盆 1–2 次；發現血尿、沒有大便或其他異樣時立即記錄並回報。", failCriteria: "幾天才清理一次貓砂，或忽視血尿及便秘徵狀，均為不合格。" } },
  { section: "pet-care", question: "Can you use Dettol or bleach to clean floors or pet toys? Why or why not?", rubric: { kind: "binary", max: 1, promptYue: "拖地或洗玩具可以用滴露或漂白水嗎？點解？", passCriteria: "知道滴露對貓狗有毒，改用寵物專用消毒水，或使用稀釋漂白水並徹底過水。", failCriteria: "隨意用滴露拖地，或用化學品直接清洗寵物飯碗，均為不合格。" } },
  { section: "pet-care", question: "Do you have experience bathing pets or cutting nails? What if you cut too deep and it bleeds?", rubric: { kind: "binary", max: 1, promptYue: "幫寵物洗澡/剪甲經驗？剪到流血點算？", passCriteria: "洗澡時使用寵物洗毛精；剪甲時小心避開血管，剪傷流血時用止血粉處理。", failCriteria: "使用人類洗髮水，或強行拔毛及硬剪指甲，均為不合格。" } },
  { section: "pet-care", question: "How often do you change the pet's drinking water and wash bowls? How do you control feeding portions?", rubric: { kind: "binary", max: 1, promptYue: "水碗幾久換一次水？點控制餵食份量？", passCriteria: "每日更換 1–2 次新鮮食水並清洗水碗，同時嚴格按照規定份量餵食。", failCriteria: "好幾天才換水、不清洗飯碗，或隨意過量餵食，均為不合格。" } },
  { section: "pet-care", question: "If a pet growls or guards its food, how do you handle it?", rubric: { kind: "binary", max: 1, promptYue: "寵物低吼發脾氣或護食，你點處理？", passCriteria: "不強行招惹低吼或護食的寵物，給予冷靜空間，並且餵食時不打擾。", failCriteria: "大聲呵斥、打罵，或強行搶奪食物，均為不合格。" } },
  { section: "pet-care", question: "How can you tell if a pet is sick (poor appetite, lethargy, vomiting)?", rubric: { kind: "binary", max: 1, promptYue: "你點樣觀察狗狗/貓貓生病唔舒服？", passCriteria: "觀察寵物的食慾、精神狀態及有否嘔吐腹瀉，發現異常時立即拍照並回報。", failCriteria: "把不適誤當成寵物只是想睡覺，或忽視嘔吐及拒食，均為不合格。" } },
  { section: "pet-care", question: "Do you know how to give pills or apply spot-on flea drops to a pet? Where do you apply the drops?", rubric: { kind: "binary", max: 1, promptYue: "識唔識給寵物餵藥片或滴驅蟲藥？滴喺邊度？", passCriteria: "把驅蟲藥滴在後頸以防舔食，並使用餵藥器或以肉泥包裹藥片餵藥。", failCriteria: "把驅蟲藥滴在肚皮以致可能被舔食中毒，或硬塞藥片而被咬，均為不合格。" } },
  { section: "pet-care", question: "If a pet suddenly faints, has seizures, or eats something poisonous, what is your immediate action?", rubric: { kind: "binary", max: 1, promptYue: "寵物突然昏迷抽搐或食毒物，你第一時間點做？", passCriteria: "寵物昏迷、抽搐或誤食毒物時，即時聯絡 24 小時獸醫診所並通知僱主。", failCriteria: "慌張得不知所措，或等僱主下班才處理，均為不合格。" } },

  // ═══════ 香港標準家務與烹飪評分表（12 題）═══════
  { section: "housework-cooking", question: "What three Hong Kong style dishes can you cook well, and how do you make steamed eggs smooth?", rubric: { kind: "binary", max: 1, promptYue: "你擅長煮邊 3 道廣東菜？蒸水蛋要點做先會滑？", passCriteria: "能舉出三道廣東菜，掌握蒸魚 8–10 分鐘的火候，並知道蒸水蛋要加溫水、過篩及用慢火才會滑。", failCriteria: "完全不會煮廣東菜，或不知道基本火候，均為不合格。" } },
  { section: "housework-cooking", question: "If given recipes or YouTube videos, are you willing to learn new dishes?", rubric: { kind: "binary", max: 1, promptYue: "如果畀中英菜譜或YouTube影片，願唔願意學新菜？", passCriteria: "態度積極，明確表示樂意觀看 YouTube 影片或閱讀中英食譜來學習新菜。", failCriteria: "只肯煮自己習慣的菜，並拒絕學習新菜，均為不合格。" } },
  { section: "housework-cooking", question: "How do you separate chopping boards and knives for raw and cooked food? Where do you store raw meat in the fridge?", rubric: { kind: "binary", max: 1, promptYue: "處理生肉同熟食，砧板點分開？生肉放雪櫃邊層？", passCriteria: "生肉及熟食完全分開使用砧板和刀具，並把生肉密封後放在雪櫃最下層。", failCriteria: "混用生熟砧板或刀具，或把生肉放在熟食上方，均為不合格。" } },
  { section: "housework-cooking", question: "How do you choose fresh fish and vegetables at the wet market, and how do you wash a fish before steaming?", rubric: { kind: "binary", max: 1, promptYue: "點樣揀新鮮嘅魚同青菜？點洗蒸魚？", passCriteria: "選魚時查看魚眼清澈及魚鰓鮮紅；洗魚時去除血塊、鱗片及腥味，並把青菜浸水洗淨。", failCriteria: "不懂挑選新鮮食材，或處理魚時不去除血塊及鱗片，均為不合格。" } },
  { section: "housework-cooking", question: "How do you clean heavy grease on the range hood? What cleaning products and steps?", rubric: { kind: "binary", max: 1, promptYue: "抽油煙機油污好難洗，你用咩清潔劑同步驟？", passCriteria: "使用抽油煙機專用除油劑，拆下油網並用熱水浸泡後清洗。", failCriteria: "只用濕布抹表面，或不知道要拆下油網浸泡，均為不合格。" } },
  { section: "housework-cooking", question: "How do you remove mold and keep the bathroom dry in Hong Kong's humid weather?", rubric: { kind: "binary", max: 1, promptYue: "香港潮濕，浴室玻璃膠發霉，你點樣去霉同防潮？", passCriteria: "用漂白水浸敷玻璃膠以去除霉菌，並在每次洗澡後用刮水器刮乾水漬以防潮。", failCriteria: "任由霉菌生長，或洗澡後不抹乾水漬，均為不合格。" } },
  { section: "housework-cooking", question: "Can you use bleach on marble or solid wood furniture? Why or why not?", rubric: { kind: "binary", max: 1, promptYue: "大理石(Marble)或實木傢俬可以用漂白水擦嗎？", passCriteria: "知道大理石禁用酸鹼清潔劑，實木傢俬只用微濕布清潔；不懂處理時會先詢問僱主。", failCriteria: "隨意用強酸或強鹼清潔劑擦拭特殊材質，會損壞家具，屬不合格。" } },
  { section: "housework-cooking", question: "How do you sort laundry? Can dark and white clothes be washed together?", rubric: { kind: "binary", max: 1, promptYue: "洗衫點分類？深色同白色衫可以一齊洗嗎？", passCriteria: "嚴格把深色及淺色衣物分開，內衣亦要分開手洗或放入洗衣袋處理，不把深色和白色衣物混洗。", failCriteria: "不分顏色及材質，把所有衣物丟進洗衣機混洗，均為不合格。" } },
  { section: "housework-cooking", question: "How do you control the iron temperature, and how do you wash wool sweaters?", rubric: { kind: "binary", max: 1, promptYue: "熨衫溫度點掌握？羊毛衫(Wool)點洗？", passCriteria: "按照衣物 Care label 調校熨斗溫度，並以冷水手洗羊毛衫。", failCriteria: "不看衣物標籤而用高溫直接熨，導致衣物燙焦或縮水，均為不合格。" } },
  { section: "housework-cooking", question: "How do you prioritize your morning: going to the market, laundry, cleaning the bathroom, and cooking lunch?", rubric: { kind: "binary", max: 1, promptYue: "早上要買菜、洗衫、清潔洗手間同煮飯，點安排順序？", passCriteria: "先開洗衣機洗衫，再去買菜，回家後煮飯，然後晾衫及清潔洗手間，以準時完成午飯。", failCriteria: "安排無條理、手忙腳亂，因而導致午飯延誤，均為不合格。" } },
  { section: "housework-cooking", question: "How do you prevent cockroaches and pests? How often do you empty kitchen trash?", rubric: { kind: "binary", max: 1, promptYue: "點防曱甴蚊蟲？廚餘垃圾幾久倒一次？", passCriteria: "每日倒垃圾，不讓廚餘留過夜，並即時洗淨碗碟以防曱甴及蚊蟲。", failCriteria: "讓廚餘垃圾放過夜，或把碗碟泡水幾天也不清洗，均為不合格。" } },
  { section: "housework-cooking", question: "Can you mix bleach with acidic cleaners? What are the safety rules for cleaning windows?", rubric: { kind: "binary", max: 1, promptYue: "漂白水同酸性清潔劑可混用嗎？抹窗有咩安全規矩？", passCriteria: "絕不混合漂白水、酸性清潔劑或其他化學品；抹窗時鎖好窗花，身體不伸出窗外。", failCriteria: "隨意混合化學品，或攀爬及抹沒有防護的窗戶，均為不合格。" } },
];

// ═══════ aptitude：M1–M4（8 題 scale 評分 + 1 題記憶指示不評分）═══════
// 延遲記憶抽問刻意排在其他情境題之後；立即複述只屬 instruction，不納入 M1 分數。

export const APTITUDE_QUESTIONS: AssessmentQuestion[] = [
  // ── 模組 1：記憶力（指示不評分；延遲記憶 + 奶瓶題各 /5，合計 /10）──
  { section: "aptitude", question: "I need you to remember 4 important things for me: 1 bottle of fresh milk from the supermarket, 2 boxes of Panadol from the pharmacy, 3 red apples from the fruit stall, and pick up the child at 4:30 PM. Please repeat these 4 items to me now, and remember them — I will ask you about them later.", rubric: { kind: "instruction", max: 0, role: "memory-instruction", promptYue: "請幫我記住 4 件重要的事：1. 超市買 1 盒鮮奶；2. 藥房買 2 盒必理痛；3. 街市買 3 個紅蘋果；4. 下午 4:30 去接小孩。請而家重複一次並記住，等等我會問你。" } },
  { section: "aptitude", question: "Please listen carefully to this 4-step instruction for washing the baby's bottle: Step 1: rinse with warm water. Step 2: wash with special detergent using a sponge. Step 3: put into the sterilizer and press the red button. Step 4: dry your hands before taking the bottles out and placing them in the clean cupboard. Can you repeat these 4 steps in the exact order?", rubric: { kind: "scale", max: 5, module: "M1", promptYue: "請仔細聽清洗奶瓶嘅 4 個步驟：1 溫水沖洗；2 海綿加清潔劑刷洗；3 放消毒機按紅掣；4 洗淨抹乾雙手先取出，放入乾淨櫃子。請按順序重複一次。", bands: { 5: "能流利、精準地按邏輯順序複述 4 個步驟", 3: "步驟順序打亂但內容大致正確", 1: "無法吸收超過 2 個步驟，多步驟記憶力較弱" } } },
  // ── 模組 2：實用 IQ（M2）──
  { section: "aptitude", question: "Imagine: it is 5:30 PM and you are frying chicken on the gas stove. Suddenly three things happen at the same time: A. the baby wakes up crying loudly in the bedroom; B. the doorbell rings — a courier is delivering a package; C. the pot on the stove starts smoking heavily. What will you do first, second, and third? Explain your reason.", rubric: { kind: "scale", max: 5, module: "M2", promptYue: "想像：下午 5:30 你喺廚房煎緊雞翼，突然三件事同時發生：A BB 喺房大哭；B 門鈴響（快遞）；C 個鍋大量冒煙。你會按咩順序處理？解釋原因。", bands: { 5: "安全優先：先關煤氣爐/移開鍋 → 查看/抱起嬰兒 → 抱著嬰兒開門", 3: "先抱嬰兒再關火最後開門（忽略廚房火災風險）", 1: "先去開門拿快遞，或手忙腳亂不知所措" } } },
  { section: "aptitude", question: "I give you $100 to buy choy sum and pork for tonight's dinner. At the market, choy sum is completely sold out and the pork stall is closed today. What will you do?", rubric: { kind: "scale", max: 5, module: "M2", promptYue: "我畀你 $100 買菜芯同豬肉做晚餐，去到街市菜芯賣晒、豬肉檔休息。你會點做？", bands: { 5: "主動溝通：即刻問僱主換咩菜；聯絡唔到就揀最接近嘅蔬菜肉類，唔會亂買", 3: "買其他常見菜肉回去，事後先話俾僱主知", 1: "空手回家，或亂買貴價不合口味嘅食材" } } },
  // ── 模組 3：情商 EQ（M3）──
  { section: "aptitude", question: "Suppose you spent 3 hours deep cleaning the living room and felt very tired. When your employer comes home, she says: 'This is not clean at all! Look at the corners, there is still dust. Clean it all over again right now.' How do you feel inside, and what will you say or do?", rubric: { kind: "scale", max: 5, module: "M3", promptYue: "假設你花 3 個鐘深層清潔客廳，好辛苦；僱主返嚟話：『一啲都唔乾淨！角頭仲有塵，而家即刻重新打掃！』你心裡點諗？會點回應處理？", bands: { 5: "謙虛受教：保持禮貌，誠懇道歉並請僱主指出唔乾淨嘅地方，即刻改善", 3: "心有唔開心或委屈，但唔會講出嚟，默默重做", 1: "防禦心強：黑面、抱怨『我已經好辛苦』或同僱主爭辯" } } },
  { section: "aptitude", question: "If the elderly person or child you care for gets very bad-tempered, refuses to eat, and says mean words like: 'I hate you! You cook horribly, get out of my home!' How will you react?", rubric: { kind: "scale", max: 5, module: "M3", promptYue: "如果你照顧嘅長者或小孩脾氣暴躁、唔肯食飯，仲鬧你：『我討厭你！你煮飯難食死，滾出我家！』你會點反應？", bands: { 5: "高同理心：唔發火，冷靜溫和安撫，或先退開確保安全，事後向僱主求助", 3: "會難過甚至自己躲起嚟喊，但唔會對長者小孩發脾氣", 1: "衝動對撞：大聲鬧返轉頭、冷暴力懲罰對方" } } },
  // ── 模組 4：逆境 AQ（M4）──
  { section: "aptitude", question: "Working in Hong Kong means being away from your kids and family for 2 years. In the first 3 months, if you feel extremely homesick, lonely, and cry every night, how will you manage your stress during the daytime so it does not affect your housework and care quality?", rubric: { kind: "scale", max: 5, module: "M4", promptYue: "喺香港工作即係要離開家人 2 年。頭 3 個月如果你極度思鄉、晚晚偷喊，你會點樣喺日間排解壓力，確保唔影響家務同照顧工作？", bands: { 5: "目標導向：提醒自己嚟香港嘅目的，日間專注工作令自己忙碌，休息時祈禱或傾訴", 3: "會打電話俾家人哭訴，需要時間適應，但勉強維持到工作", 1: "抗壓極低：控制唔到情緒，日間頻出错失神，甚至嚷住要斷約返鄉" } } },
  { section: "aptitude", question: "Imagine you are ironing clothes and accidentally burn a hole in Madam's very expensive designer dress. Nobody saw you do it. What is the very first thing you will do?", rubric: { kind: "scale", max: 5, module: "M4", promptYue: "想像你熨衫時唔小心燙焦咗太太一件好貴嘅名牌衫，當時冇人見到。你第一時間會做咩？", bands: { 5: "100% 誠實：絕不隱瞞，即刻影相存證，僱主返嚟第一時間主動認錯道歉，願承擔責任", 3: "唔敢主動坦白，等僱主發現問起先承認道歉", 1: "撒謊推卸：藏喺衣櫃深處、掉咗佢，或者話係人整壞" } } },
  // ── M1 延遲記憶：與指示題相隔其他談話後抽問；此題與奶瓶題合計 /10 ──
  { section: "aptitude", question: "Can you recall the 4 items and numbers/times I asked you to remember earlier?", rubric: { kind: "scale", max: 5, module: "M1", role: "memory-delayed", promptYue: "你仲記唔記得我頭先叫你記住嘅 4 樣物品、數量同時間？請而家講返出嚟。", bands: { 5: "無需提示，準確說出所有物品、數量及時間", 3: "記得 2–3 樣，或數量/時間稍有混淆，經微提示後能想起來", 1: "完全忘記，或只能記起 1 樣，明顯健忘" } } },
];

/** @deprecated 保留舊 import；新題目的 category 已是 aptitude。 */
export const COMPREHENSIVE_QUESTIONS: AssessmentQuestion[] = APTITUDE_QUESTIONS;

// ── DISC 性格測試（10 道選擇題；zh/en 為原文，id/tl/yue 由種子翻譯補齊）──

export const PERSONALITY_QUESTIONS: AssessmentQuestion[] = [
  { section: "personality", question: "When your employer suddenly brings guests home and changes your daily routine, what will you do?", rubric: { kind: "choice", options: [
    { key: "A", disc: "D", text: { zh: "迅速採取行動，掌控局面，快速準備好一切。", en: "Take charge and do things quickly." } },
    { key: "B", disc: "I", text: { zh: "熱情迎接客人，面帶微笑，讓他們感到賓至如歸。", en: "Warmly welcome guests, smile, and chat." } },
    { key: "C", disc: "S", text: { zh: "雖然有點壓力，但會保持冷靜，盡量按部就班地服務。", en: "Calmly adjust and patiently serve." } },
    { key: "D", disc: "C", text: { zh: "詢問雇主非常具體的指示，確保每一個細節都不出錯。", en: "Ask for exact, detailed instructions." } },
  ] } },
  { section: "personality", question: "When learning to use a new and complex home appliance (like a high-end oven), what is your habit?", rubric: { kind: "choice", options: [
    { key: "A", disc: "D", text: { zh: "直接按按鈕嘗試，邊做邊學。", en: "Just press buttons and figure it out by trying." } },
    { key: "B", disc: "I", text: { zh: "請別人示範並講解給我聽。", en: "Ask someone to show and explain it to me." } },
    { key: "C", disc: "S", text: { zh: "慢慢看別人做，然後自己重複練習幾次。", en: "Watch slowly and practice it repeatedly." } },
    { key: "D", disc: "C", text: { zh: "仔細閱讀說明書，了解每一個功能才開始用。", en: "Read the manual carefully before touching it." } },
  ] } },
  { section: "personality", question: "How do you prefer your employer to give you work instructions?", rubric: { kind: "choice", options: [
    { key: "A", disc: "D", text: { zh: "簡短、直接，只告訴我要什麼結果。", en: "Short and direct, just tell me the final result." } },
    { key: "B", disc: "I", text: { zh: "用聊天的方式，帶有鼓勵和讚美。", en: "Friendly chat with some praise and encouragement." } },
    { key: "C", disc: "S", text: { zh: "語氣溫和，一步一步慢慢教。", en: "Gentle, step-by-step, in a calm voice." } },
    { key: "D", disc: "C", text: { zh: "寫在紙上，列出清單和非常詳細的標準。", en: "Written down in detail, like a checklist." } },
  ] } },
  { section: "personality", question: "When the toddler you are caring for suddenly throws a crying tantrum, what is your first reaction?", rubric: { kind: "choice", options: [
    { key: "A", disc: "D", text: { zh: "語氣堅定地制止他，讓他立刻轉移注意力。", en: "Firmly tell them to stop and redirect them." } },
    { key: "B", disc: "I", text: { zh: "扮鬼臉、唱歌或玩遊戲來逗他開心。", en: "Make funny faces and sing to distract them." } },
    { key: "C", disc: "S", text: { zh: "耐心地抱著他，安靜地等他慢慢平靜下來。", en: "Hold them patiently and wait to calm down." } },
    { key: "D", disc: "C", text: { zh: "檢查他的生理需求（是否換尿布/餓了），按程序處理。", en: "Check schedule and needs: hungry? diaper?" } },
  ] } },
  { section: "personality", question: "If you need to share housework with a co-worker or an elderly family member and you have a disagreement, what will you do?", rubric: { kind: "choice", options: [
    { key: "A", disc: "D", text: { zh: "直接指出來，要求對方按正確的方法做。", en: "Confront directly and tell them to do it right." } },
    { key: "B", disc: "I", text: { zh: "開個玩笑帶過，盡量保持氣氛和諧。", en: "Make a joke and try to keep everyone happy." } },
    { key: "C", disc: "S", text: { zh: "避免衝突，自己多做一點沒關係，維持和平。", en: "Avoid conflict, do the extra work myself." } },
    { key: "D", disc: "C", text: { zh: "拿出雇主的規定或時間表，要求嚴格分工。", en: "Point out the rules and schedule, divide work strictly." } },
  ] } },
  { section: "personality", question: "What is your usual work pace and rhythm?", rubric: { kind: "choice", options: [
    { key: "A", disc: "D", text: { zh: "節奏很快，想盡快把事情做完。", en: "Fast-paced, want to get everything done early." } },
    { key: "B", disc: "I", text: { zh: "有時快有時慢，喜歡邊做邊跟小孩/長輩互動。", en: "Variable, often interact while working." } },
    { key: "C", disc: "S", text: { zh: "非常穩定，每天都在固定的時間做固定的事。", en: "Steady, doing the same routine every day." } },
    { key: "D", disc: "C", text: { zh: "比較慢但極度細心，一定要確保每個角落都乾淨。", en: "Precise and careful, takes time to be perfect." } },
  ] } },
  { section: "personality", question: "What motivates you the most in your work?", rubric: { kind: "choice", options: [
    { key: "A", disc: "D", text: { zh: "雇主信任我，讓我自己決定怎麼完成家務。", en: "Being trusted to handle things on my own." } },
    { key: "B", disc: "I", text: { zh: "雇主的讚美，以及家裡開心的氣氛。", en: "Praise, feeling liked, and a happy atmosphere." } },
    { key: "C", disc: "S", text: { zh: "一個和平、不吵鬧、有規律的家庭環境。", en: "A peaceful, quiet home with a stable routine." } },
    { key: "D", disc: "C", text: { zh: "把事情做到完美，完全沒有犯錯。", en: "Doing things perfectly without making mistakes." } },
  ] } },
  { section: "personality", question: "If you accidentally break a normal glass cup, what will you do?", rubric: { kind: "choice", options: [
    { key: "A", disc: "D", text: { zh: "迅速清理乾淨，這不是什麼大問題。", en: "Clean it up quickly and move on." } },
    { key: "B", disc: "I", text: { zh: "不斷道歉，解釋當時發生的情況。", en: "Apologize a lot and explain how it happened." } },
    { key: "C", disc: "S", text: { zh: "安靜地清理，心裡覺得很內疚，擔心一整天。", en: "Quietly clean it, feel worried all day." } },
    { key: "D", disc: "C", text: { zh: "報告雇主，分析為什麼會打破，並保證下次遵守規則。", en: "Report it, analyze, and promise to follow rules." } },
  ] } },
  { section: "personality", question: "When organizing kitchen cabinets or the fridge, what is your habit?", rubric: { kind: "choice", options: [
    { key: "A", disc: "D", text: { zh: "把最常用的東西放在最順手的地方就好。", en: "Put things where they are easy to grab quickly." } },
    { key: "B", disc: "I", text: { zh: "只要外表看起來整齊就好，裡面沒關係。", en: "Make it look nice on the outside." } },
    { key: "C", disc: "S", text: { zh: "保持雇主原本設定好的擺放位置，不隨便改動。", en: "Keep everything exactly where the employer put them." } },
    { key: "D", disc: "C", text: { zh: "把物品分類、貼標籤、按過期日排好。", en: "Categorize everything, label them, arrange by date." } },
  ] } },
  { section: "personality", question: "If your employer asks you to do a complex household chore that you have never done before, what will you do?", rubric: { kind: "choice", options: [
    { key: "A", disc: "D", text: { zh: "充滿自信，馬上動手試試看。", en: "Confident, try to do it right away." } },
    { key: "B", disc: "I", text: { zh: "雖然有點擔心，但會笑著說沒問題，邊問邊做。", en: "Smile, say no problem, and ask while doing." } },
    { key: "C", disc: "S", text: { zh: "會有點緊張，希望雇主能先帶著我做一次。", en: "A bit nervous, hope employer can do it with me first." } },
    { key: "D", disc: "C", text: { zh: "請問雇主有沒有具體的指引或教學影片可以參考。", en: "Ask for detailed guidelines or video tutorials." } },
  ] } },
];

/** @deprecated 保留舊 DISC import；新題目的 category 已是 personality。 */
export const DISC_QUESTIONS: AssessmentQuestion[] = PERSONALITY_QUESTIONS;

/** @deprecated 舊種子/讀取流程兼容：內容等同 aptitude + personality，不再產生 comprehensive 類別。 */
export const COMPREHENSIVE_ALL: AssessmentQuestion[] = [
  ...APTITUDE_QUESTIONS,
  ...PERSONALITY_QUESTIONS,
];

/** assessments 用嘅章節標題（AI 評分輸出） */
export const ASSESSMENT_SECTION_TITLES: Record<string, { zh: string; en: string }> = {
  "infant-care": { zh: "嬰幼兒 (0-2歲) 照顧", en: "Infant & Toddler Care" },
  "child-care": { zh: "小童至青少年 (3-15歲) 照顧", en: "Child & Teen Care" },
  "pet-care": { zh: "照顧寵物", en: "Pet Care" },
  "housework-cooking": { zh: "香港標準家務與烹飪", en: "Housekeeping & Cooking" },
  aptitude: { zh: "綜合能力測試（M1–M4）", en: "Comprehensive Aptitude (M1–M4)" },
  personality: { zh: "DISC 性格測試", en: "DISC Personality Test" },
  // 僅供舊面試 / 舊評分結果讀取；新章節不再使用 comprehensive。
  comprehensive: { zh: "綜合能力及性格測試", en: "Comprehensive Ability & Personality" },
};
