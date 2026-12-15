"use client";
/* eslint-disable react-hooks/purity -- MediaRecorder / 計時事件處理器需要讀取事件當下時間。 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  CircleCheck,
  ImagePlus,
  Languages,
  Mic,
  Send,
  TriangleAlert,
  Video,
  Volume2,
} from "lucide-react";
import Logo from "@/components/brand/Logo";
import MicLevelBar from "@/components/interview/MicLevelBar";
import RecTimer from "@/components/interview/RecTimer";
import TemplateSupplementForm, { type SupplementFormData } from "@/components/interview/TemplateSupplementForm";
import { brandName } from "@/lib/brand";
import { blobToWav } from "@/lib/audio/wav";
import {
  AnswerQueue,
  createIdbTaskStore,
  HttpError,
  type QueueErrorInfo,
  type QueueSnapshot,
} from "@/lib/interview/answer-queue";
import {
  DEFAULT_LOCALE,
  LOCALES,
  UI_STRINGS,
  tstr,
  type LocaleKey,
} from "@/lib/interview/i18n";
import { sectionLabel } from "@/lib/interview/shared-questions";
import { LOOP_SECTIONS } from "@/lib/interview/question-banks-v3";
import {
  buildInterviewFlow,
  createInitialFlowState,
  createLoopDefinitions,
  getMemoryRuntimeItems,
  getMemoryTiming,
  isLoopCountItem,
  maxEmployersForPlan,
  restoreFlowState,
  type FlowItem,
  type FlowStep,
  type InterviewFlowState,
  type WorkerQuestion,
} from "@/lib/interview/flow";

type Question = WorkerQuestion;
type PerqItem = FlowItem;

/** 題目文本本地化：優先所選語言；缺譯文時使用中文，不顯示英文原文。 */
function localizedText(
  text: string,
  translations: Record<string, string> | null | undefined,
  lang: LocaleKey
): string {
  const translated = translations?.[lang]?.trim() || translations?.yue?.trim() || translations?.zh?.trim();
  if (translated) return translated;
  return /[\u3400-\u9fff]/.test(text) ? text : "呢條題目暫時未有中文版本，請聯絡負責人。";
}

const CHOICE_LABELS: Record<string, string> = { A: "甲", B: "乙", C: "丙", D: "丁" };

interface InterviewInfo {
  workerName: string;
  status: "pending" | "in_progress" | "processing" | "completed";
  /** continuous=整段錄製（舊面試）；per-question=實時逐題 */
  mode?: "continuous" | "per-question";
  /** basic / advanced（決定有無作品照片步驟） */
  plan?: "basic" | "advanced";
  questions: Question[];
  progress: Record<string, { attempts: number; passed: boolean }>;
  flowState?: InterviewFlowState | null;
  maidNo?: string | null;
  photos?: { kind: string; label: string; path: string; url?: string | null }[];
}

/** 逐題模式常量（唔 import store.ts：避免 service key 打入客戶端 bundle） */
const PERQ_MAX_SECONDS = 90;

const PHOTO_SLOTS = ["applicant-1", "dish-1", "dish-2", "dish-3", "work-1", "work-2"] as const;
type PhotoSlot = (typeof PHOTO_SLOTS)[number];

interface PhotoEntry {
  path: string;
  preview: string;
  label: string;
  uploading: boolean;
}

/** 面試結尾合規聲明負載：手寫簽名 + 即時自拍路徑 + 明確勾選聲明 */
interface AttestationPayload {
  signaturePath: string;
  selfiePath: string;
  declarationAccepted: true;
  lang: string;
}

type Phase =
  | { name: "loading" }
  | { name: "error"; message: string }
  | { name: "consent" }
  | { name: "setup" }
  | { name: "question" }
  | { name: "perq" }
  | { name: "employerCount" }
  | { name: "memoryWait" }
  | { name: "supplement" }
  | { name: "photos" }
  | { name: "attestation" }
  | { name: "processing"; step: "upload" | "submit"; pct: number }
  | { name: "submitted" }
  | { name: "finished" };

/** 設備檢查狀態：請求權限中 → 被拒（無法開始）→ 就緒 */
type SetupState = "asking" | "denied" | "ready";

type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** PUT 直傳（帶真實進度回調） */
function uploadWithProgress(
  url: string,
  blob: Blob,
  onProgress: (pct: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error("影片上傳失敗，請檢查網絡後重試"));
    xhr.onerror = () => reject(new Error("影片上傳失敗，請檢查網絡後重試"));
    const form = new FormData();
    form.append("cacheControl", "3600");
    form.append("", blob);
    xhr.send(form);
  });
}

const BTN_PRIMARY =
  "inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#35a07a] px-6 py-3 text-[14.5px] font-bold text-white transition-colors hover:bg-[#2a8163] disabled:cursor-not-allowed disabled:opacity-60";
const BTN_OUTLINE =
  "inline-flex cursor-pointer items-center justify-center gap-2 rounded-full border border-[#e6e9f2] bg-white px-5 py-3 text-[14px] font-semibold text-[#3d4763] transition-colors hover:border-[#35a07a]/50 hover:text-[#2a8163] disabled:cursor-not-allowed disabled:opacity-60";

// 連續錄製碼率限制：控制整場面試文件體積（≈70KB/s，15 分鐘 ≈ 63MB）
const VIDEO_BPS = 500_000;
const AUDIO_BPS = 64_000;

/** 頁面外殼（模塊級穩定組件：內聯創建會令子樹每次渲染重掛載，影片預覽會黑屏） */
function Shell({
  children,
  lang,
  footerText,
}: {
  children: React.ReactNode;
  lang: LocaleKey;
  footerText: string;
}) {
  return (
    <div className="flex min-h-screen flex-col items-center bg-[#f8f9fc] px-4 py-8 sm:py-12">
      <div className="mb-6 flex items-center gap-2">
        <Logo size={30} wordmarkSize={15} name={brandName(lang)} />
      </div>
      <div className="w-full max-w-[640px] rounded-2xl border border-[#e6e9f2] bg-white p-6 shadow-[0_2px_12px_rgba(22,27,46,0.05)] sm:p-8">
        {children}
      </div>
      <p className="mt-6 text-[11.5px] text-[#a8b0c2]">{footerText}</p>
    </div>
  );
}

/** 語言選擇器（模塊級穩定組件） */
function LangSelector({
  lang,
  onChange,
  label,
}: {
  lang: LocaleKey;
  onChange: (l: LocaleKey) => void;
  label: string;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-center gap-2">
      <span className="flex items-center gap-1.5 text-[12px] font-semibold text-[#8b95ad]">
        <Languages size={14} aria-hidden="true" />
        {label}
      </span>
      {LOCALES.map((l) => (
        <button
          key={l.key}
          type="button"
          onClick={() => onChange(l.key)}
          aria-pressed={lang === l.key}
          className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-[12px] font-semibold transition-colors ${
            lang === l.key
              ? "border-[#35a07a] bg-[#e9f5f0] text-[#2a8163]"
              : "border-[#e6e9f2] bg-white text-[#5d6b85] hover:border-[#35a07a]/50"
          }`}
        >
          {l.label}
        </button>
      ))}
    </div>
  );
}

/**
 * 工人端影片面試（免登入，多語言）：
 * 設備檢查（強制鏡頭+咪高峰測試）→ 全程一次連續錄製，自由切換上下題 → 結束統一提交分析
 */
export default function InterviewClient({ token }: { token: string }) {
  const [info, setInfo] = useState<InterviewInfo | null>(null);
  const [phase, setPhase] = useState<Phase>({ name: "loading" });
  const [error, setError] = useState("");
  /** 人工智能相關的非阻斷警告（轉寫／報告失敗等） */
  const [warning, setWarning] = useState("");
  const [lang, setLang] = useState<LocaleKey>(DEFAULT_LOCALE);
  const [playing, setPlaying] = useState(false);

  // 設備檢查
  const [setupState, setSetupState] = useState<SetupState>("asking");
  const [micTestState, setMicTestState] = useState<"idle" | "recording" | "playing">("idle");
  const [micTestUrl, setMicTestUrl] = useState("");

  // 全程錄製相關
  const [qIndex, setQIndex] = useState(0);
  const [visitedIds, setVisitedIds] = useState<string[]>([]);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [busy, setBusy] = useState(false);

  // 實時逐題（per-question）相關
  const [perqList, setPerqList] = useState<PerqItem[]>([]);
  const [perqIndex, setPerqIndex] = useState(0);
  const [employerCount, setEmployerCount] = useState<number | null>(null);
  const [flowState, setFlowState] = useState<InterviewFlowState>(() => createInitialFlowState());
  const flowStateRef = useRef<InterviewFlowState>(flowState);
  const [recallActive, setRecallActive] = useState(false);
  const [clock, setClock] = useState(() => Date.now());
  const [recording, setRecording] = useState(false);
  const [savingPerq, setSavingPerq] = useState(false);
  const [photoState, setPhotoState] = useState<Record<string, PhotoEntry>>({});
  const perqBusyRef = useRef(false);
  const perqAutoStopRef = useRef(0);
  const supplementSaveRef = useRef(0);

  // 面試結尾：手寫簽名、即時自拍與自願參與聲明
  const [signatureInk, setSignatureInk] = useState(false);
  const [selfie, setSelfie] = useState<{ blob: Blob; preview: string } | null>(null);
  const [declarationChecked, setDeclarationChecked] = useState(false);
  const signatureCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const signatureSizeRef = useRef<{ width: number; height: number }>({ width: 0, height: 0 });
  const signatureDrawingRef = useRef(false);
  const signatureLastRef = useRef<{ x: number; y: number } | null>(null);
  const selfieVideoRef = useRef<HTMLVideoElement | null>(null);

  // 後台作答同步隊列：普通題錄完即刻前進，上傳/提交喺背景完成
  const queueRef = useRef<AnswerQueue | null>(null);
  const [queueSnap, setQueueSnap] = useState<QueueSnapshot>({ active: 0, errors: [] });
  /** 重錄失敗題：記住要跳返嘅位置（當前進度），重錄後自動返回 */
  const [fixTarget, setFixTarget] = useState<{ runtimeKey: string; returnIndex: number } | null>(null);
  /** 雇主迴圈題 TTS 預取緩存（runtimeKey:lang → objectURL） */
  const ttsCacheRef = useRef(new Map<string, string>());

  const streamRef = useRef<MediaStream | null>(null);
  /** streamRef 嘅 state 鏡像（render 唔讀 ref；畀 MicLevelBar 用） */
  const [streamReady, setStreamReady] = useState<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recordStartRef = useRef(0);
  const eventsRef = useRef<{ questionId: string; at: number }[]>([]);
  const liveVideoRef = useRef<HTMLVideoElement>(null);
  const setupVideoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const micTestChunksRef = useRef<Blob[]>([]);

  const t = useCallback<Translate>(
    (key, vars = {}) =>
      tstr(UI_STRINGS[lang][key] ?? UI_STRINGS[DEFAULT_LOCALE][key] ?? key, vars),
    [lang]
  );

  const questions = useMemo(() => info?.questions ?? [], [info]);
  const hasPortfolio = questions.some((q) => q.category === "adv-portfolio");
  const currentQ: Question | null = questions[qIndex] ?? null;
  const isLast = qIndex >= questions.length - 1;
  const unansweredCount = questions.length - visitedIds.length;
  const isPerq = info?.mode === "per-question";
  const questionsById = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions]);
  const loopDefinitions = useMemo(
    () => createLoopDefinitions(questions, LOOP_SECTIONS),
    [questions]
  );
  const memoryItems = useMemo(() => getMemoryRuntimeItems(questions), [questions]);
  const currentPerq: PerqItem | null = recallActive
    ? memoryItems.recall
    : perqList[perqIndex] ?? null;
  const memoryTiming = flowState.memory.answeredAt && flowState.memory.status !== "completed"
    ? getMemoryTiming(flowState.memory.answeredAt, clock)
    : null;

  /** 題目結構：連續相同分類歸為一個「系列」（自定義題目歸入 custom 系列，排最後） */
  const sections = useMemo(() => {
    if (!info) return [] as { key: string; count: number }[];
    const out: { key: string; count: number }[] = [];
    for (const q of info.questions) {
      const key = q.category || "custom";
      if (out.length && out[out.length - 1].key === key) out[out.length - 1].count += 1;
      else out.push({ key, count: 1 });
    }
    return out;
  }, [info]);

  /** 系列顯示名（跟隨工人端語言；custom = 附加問題） */
  const sectionName = useCallback(
    (key: string) => (key === "custom" ? t("customSection") : sectionLabel(key, lang)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang]
  );

  /** 當前題目所屬系列（1-based，供「系列 x/s」顯示） */
  const currentSectionIdx = currentQ
    ? sections.findIndex((s) => s.key === (currentQ.category || "custom")) + 1
    : 0;

  /** 斷點續答：已有保存進度或落庫作答（含舊面試推導），顯示「繼續作答」而非重新開始 */
  const answeredCount = Object.keys(info?.progress || {}).length;
  const hasResumeProgress = isPerq && (flowState.currentIndex > 0 || flowState.step !== "perq" || answeredCount > 0);

  const applyFlowState = useCallback((value: unknown) => {
    const next = restoreFlowState(value);
    flowStateRef.current = next;
    setFlowState(next);
    setEmployerCount(next.employerCount);
    setLang(next.lang);
    return next;
  }, []);

  const persistFlow = useCallback(async (patch: Partial<InterviewFlowState>) => {
    const next = restoreFlowState({ ...flowStateRef.current, ...patch });
    flowStateRef.current = next;
    setFlowState(next);
    setEmployerCount(next.employerCount);
    const res = await fetch(`/api/interview/${token}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        currentIndex: next.currentIndex,
        employerCount: next.employerCount,
        lang: next.lang,
        step: next.step,
        supplement: next.supplement,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "進度保存失敗，請重試");
    return next;
  }, [token]);

  const changeLang = useCallback((nextLang: typeof lang) => {
    setLang(nextLang);
    // TTS 緩存按語言鍵控，但換語言後舊語言緩存即時作廢，釋放 objectURL
    for (const url of ttsCacheRef.current.values()) URL.revokeObjectURL(url);
    ttsCacheRef.current.clear();
    void persistFlow({ lang: nextLang }).catch((e) => {
      setError(e instanceof Error ? e.message : "進度保存失敗");
    });
  }, [persistFlow]);

  const fetchInfo = useCallback(async (): Promise<InterviewInfo | null> => {
    try {
      const res = await fetch(`/api/interview/${token}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPhase({ name: "error", message: data.error || `載入失敗（${res.status}），請重試` });
        return null;
      }
      setInfo(data);
      const restored: Record<string, PhotoEntry> = {};
      for (const photo of data.photos || []) {
        const slot = photo.path.split("/").pop()?.split(".")[0] as PhotoSlot | undefined;
        if (slot && PHOTO_SLOTS.includes(slot)) {
          restored[slot] = { path: photo.path, preview: photo.url || "", label: photo.label || "", uploading: false };
        }
      }
      setPhotoState(restored);
      return data as InterviewInfo;
    } catch {
      setPhase({ name: "error", message: "網絡錯誤，無法載入面試資料，請檢查網絡後重試。" });
      return null;
    }
  }, [token]);

  /** 首次／重新載入：按狀態決定階段（已提交後由人工智能於後台解析） */
  const load = useCallback(async () => {
    const data = await fetchInfo();
    if (!data) return;
    applyFlowState(data.flowState);
    setPhase(
      data.status === "completed"
        ? { name: "finished" }
        : data.status === "processing"
          ? { name: "submitted" }
          : { name: "consent" }
    );
  }, [applyFlowState, fetchInfo]);

  const stopStream = () => {
    recorderRef.current = null;
    clearTimeout(perqAutoStopRef.current);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setStreamReady(null);
  };

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    void load();
    return () => {
      stopStream();
      window.speechSynthesis?.cancel();
    };
  }, [load]);
  /* eslint-enable react-hooks/set-state-in-effect */

  // 後台作答同步隊列：初始化 + 從 IndexedDB 恢復未完成的作答
  useEffect(() => {
    const queue = new AnswerQueue(token, {
      requestUploadUrl: async (args) => {
        const res = await fetch(`/api/interview/${token}/upload-url`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(args),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new HttpError(res.status, data.error || "上傳初始化失敗");
        return { signedUrl: data.signedUrl as string, path: data.path as string };
      },
      putBlob: (signedUrl, blob) => uploadWithProgress(signedUrl, blob, () => {}),
      postAnswer: async (body) => {
        const res = await fetch(`/api/interview/${token}/answer`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new HttpError(res.status, data.error || "提交失敗");
        }
      },
      toWav: blobToWav,
      store: createIdbTaskStore() ?? undefined,
      onChange: setQueueSnap,
    });
    queueRef.current = queue;
    void queue.init();
    return () => {
      queue.destroy();
      queueRef.current = null;
    };
  }, [token]);

  // ---------- 題目語音播放（TTS 優先，瀏覽器語音合成兜底） ----------
  const speakFallback = useCallback(
    (text: string) => {
      try {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = LOCALES.find((l) => l.key === lang)!.bcp47;
        u.onend = () => setPlaying(false);
        u.onerror = () => setPlaying(false);
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(u);
        setPlaying(true);
      } catch {
        setPlaying(false);
      }
    },
    [lang]
  );

  const playQuestion = useCallback(
    (q: Question | null) => {
      if (!q) return;
      const text = localizedText(q.question, q.translations, lang);
      const url = q.audio?.[lang];
      window.speechSynthesis?.cancel();
      if (url) {
        if (!audioRef.current) audioRef.current = new Audio();
        const a = audioRef.current;
        a.src = url;
        a.onended = () => setPlaying(false);
        a.onerror = () => {
          setPlaying(false);
          speakFallback(text);
        };
        setPlaying(true);
        a.play().catch(() => speakFallback(text));
      } else {
        speakFallback(text);
      }
    },
    [lang, speakFallback]
  );

  /** 雇主迴圈題 TTS 預取：當前題作答時提前取下一兩題語音，換題零等待 */
  useEffect(() => {
    if (phase.name !== "perq" || recallActive) return;
    const upcoming = perqList.slice(perqIndex + 1, perqIndex + 3).filter((it) => it.employerIndex);
    for (const it of upcoming) {
      const key = `${it.runtimeKey}:${lang}`;
      if (ttsCacheRef.current.has(key)) continue;
      void fetch(`/api/interview/${token}/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ runtimeKey: it.runtimeKey, lang }),
      })
        .then(async (res) => {
          if (!res.ok) return;
          const url = URL.createObjectURL(await res.blob());
          const map = ttsCacheRef.current;
          map.set(key, url);
          // 緩存上限：淘汰最舊項
          if (map.size > 8) {
            const oldest = map.keys().next().value;
            if (oldest && oldest !== key) {
              URL.revokeObjectURL(map.get(oldest)!);
              map.delete(oldest);
            }
          }
        })
        .catch(() => {});
    }
  }, [phase.name, perqIndex, perqList, lang, recallActive, token]);

  /** 動態雇主題必須朗讀替換 [k] 後的文本；普通題繼續复用已簽名 TTS。 */
  const playPerqQuestion = useCallback(
    (item: PerqItem | null) => {
      if (!item) return;
      const base = questionsById.get(item.qid);
      if (!item.employerIndex) {
        playQuestion(base || null);
        return;
      }
      const text = localizedText(item.display, item.displayTrans, lang);
      window.speechSynthesis?.cancel();
      const cacheKey = `${item.runtimeKey}:${lang}`;
      const cached = ttsCacheRef.current.get(cacheKey);
      setPlaying(true);
      const audioPromise: Promise<string> = cached
        ? Promise.resolve(cached)
        : fetch(`/api/interview/${token}/tts`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ runtimeKey: item.runtimeKey, lang }),
          }).then(async (res) => {
            if (!res.ok) throw new Error("TTS unavailable");
            const url = URL.createObjectURL(await res.blob());
            ttsCacheRef.current.set(cacheKey, url);
            return url;
          });
      void audioPromise.then(async (url) => {
        if (!audioRef.current) audioRef.current = new Audio();
        const audio = audioRef.current;
        audio.src = url;
        // 緩存內嘅 objectURL 由緩存淘汰統一回收，呢度唔好 revoke
        audio.onended = () => {
          setPlaying(false);
        };
        audio.onerror = () => {
          setPlaying(false);
          speakFallback(text);
        };
        await audio.play().catch(() => {
          speakFallback(text);
        });
      }).catch(() => {
        setPlaying(false);
        speakFallback(text);
      });
    },
    [lang, playQuestion, questionsById, speakFallback, token]
  );

  // 進入新題目 / 切換語言時自動播放題目（連續模式 question 或逐題模式 perq；延後到宏任務）
  useEffect(() => {
    const isContinuous = phase.name === "question";
    const isPerqPhase = phase.name === "perq";
    if (!isContinuous && !isPerqPhase) return;
    if (isPerqPhase ? !currentPerq : !currentQ) return;
    const id = setTimeout(() => {
      if (isPerqPhase) playPerqQuestion(currentPerq);
      else playQuestion(currentQ);
    }, 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 僅按 runtimeKey / 語言 / 階段觸發，避免對象引用變化重播
  }, [currentQ?.id, currentPerq?.runtimeKey, lang, phase.name]);

  // ---------- 設備檢查：鏡頭 + 咪高峰 ----------
  const attachStream = (stream: MediaStream) => {
    for (const ref of [setupVideoRef, liveVideoRef, selfieVideoRef]) {
      if (ref.current) {
        ref.current.srcObject = stream;
        ref.current.muted = true;
        void ref.current.play().catch(() => {});
      }
    }
  };

  // 作答階段掛載後，畫中畫 video 元素係新節點，需重新綁定流（setup 階段綁定嘅係舊節點）
  useEffect(() => {
    if (
      (phase.name === "question" || phase.name === "perq" || phase.name === "photos" || phase.name === "attestation") &&
      streamRef.current
    ) {
      attachStream(streamRef.current);
    }
    // 重拍自拍時 video 元素會重新掛載，需要再次綁定鏡頭流
    if (phase.name === "attestation" && !selfie && streamRef.current && selfieVideoRef.current) {
      selfieVideoRef.current.srcObject = streamRef.current;
      selfieVideoRef.current.muted = true;
      void selfieVideoRef.current.play().catch(() => {});
    }
  }, [phase.name, selfie]);

  // 上傳堵頁：processing（上傳 + 提交）期間、或後台隊列有未同步作答時，攔截關閉/刷新/返回
  useEffect(() => {
    if (phase.name !== "processing" && queueSnap.active === 0) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [phase.name, queueSnap.active]);

  /** 進入設備檢查：必須攞到鏡頭 + 咪高峰，否則唔畀開始 */
  const requestDevices = async () => {
    setSetupState("asking");
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: true,
      });
      streamRef.current = stream;
      attachStream(stream);
      setStreamReady(stream);
      setSetupState("ready");
    } catch {
      setSetupState("denied");
    }
  };

  // 進入 setup 階段自動請求設備權限（延後到宏任務）
  useEffect(() => {
    if (phase.name !== "setup") return;
    const id = setTimeout(() => void requestDevices(), 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase.name]);

  /** 咪高峰試錄 3 秒並回放 */
  const micTest = () => {
    const stream = streamRef.current;
    if (!stream || micTestState === "recording") return;
    if (micTestUrl) {
      const a = new Audio(micTestUrl);
      setMicTestState("playing");
      a.onended = () => setMicTestState("idle");
      a.onerror = () => setMicTestState("idle");
      void a.play().catch(() => setMicTestState("idle"));
      return;
    }
    try {
      const recorder = new MediaRecorder(stream);
      micTestChunksRef.current = [];
      recorder.ondataavailable = (e) => e.data.size > 0 && micTestChunksRef.current.push(e.data);
      recorder.onstop = () => {
        const blob = new Blob(micTestChunksRef.current, { type: recorder.mimeType });
        setMicTestUrl(URL.createObjectURL(blob));
        setMicTestState("idle");
      };
      recorder.start();
      setMicTestState("recording");
      setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
      }, 3000);
    } catch {
      setMicTestState("idle");
    }
  };

  // ---------- 全程連續錄製 ----------
  /** 記錄到訪題目與切題時間線（後端按此切段音頻：每次切題都記，含翻題重答） */
  const markVisit = (q: Question) => {
    setVisitedIds((prev) => (prev.includes(q.id) ? prev : [...prev, q.id]));
    eventsRef.current.push({
      questionId: q.id,
      // 切題事件回調中調用，非 render 期間
       
      at: Math.round((Date.now() - recordStartRef.current) / 1000),
    });
  };

  const startSession = () => {
    const stream = streamRef.current;
    if (!stream || (questions.length === 0 && info?.plan !== "advanced")) return;
    // 實時逐題模式（Advanced v2）：唔開始連續錄製，逐題錄一題傳一題
    if (isPerq) {
      const saved = flowStateRef.current;
      const list = buildPerqList(saved.employerCount);
      const index = Math.min(saved.currentIndex, list.length);
      const step: FlowStep = saved.step === "employerCount" && saved.employerCount !== null
        ? "perq"
        : saved.step === "photos" && !hasPortfolio
          ? "perq"
          : saved.step;
      setPerqList(list);
      setPerqIndex(index);
      setEmployerCount(saved.employerCount);
      setRecallActive(false);
      // 常規題已全部答完（續答恢復）：直接路由到記憶等待/補充資料/照片/提交
      if (index >= list.length && step === "perq") {
        void continuePerqAt(index, list).catch((e) => {
          setError(e instanceof Error ? e.message : "進度保存失敗");
        });
        return;
      }
      setPhase({ name: step } as Phase);
      void persistFlow({ ...saved, currentIndex: index, step }).catch((e) => {
        setError(e instanceof Error ? e.message : "進度保存失敗");
      });
      return;
    }
    // VP8 優先：部分 Chrome 的 VP9 硬件編碼失敗會輸出 2×2 黑屏影片
    const mimeType = ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"].find((m) =>
      MediaRecorder.isTypeSupported(m)
    );
    const recorder = new MediaRecorder(stream, {
      ...(mimeType ? { mimeType } : {}),
      videoBitsPerSecond: VIDEO_BPS,
      audioBitsPerSecond: AUDIO_BPS,
    });
    recorderRef.current = recorder;
    chunksRef.current = [];
    recorder.ondataavailable = (e) => e.data.size > 0 && chunksRef.current.push(e.data);
    recorder.start(1000);
    // 開始錄製事件回調中調用，非 render 期間
     
    recordStartRef.current = Date.now();
    eventsRef.current = [];
    setVisitedIds([]);
    setQIndex(0);
    setConfirmFinish(false);
    markVisit(questions[0]);
    setPhase({ name: "question" });
  };

  // ---------- 實時逐題模式（per-question，Advanced v2 / Basic v3） ----------
  /** 原模板始終由純引擎移除，再按 plan / 合約數展开；recall 不在常規列表。 */
  const buildPerqList = useCallback((loopCount: number | null): PerqItem[] => {
    return buildInterviewFlow({
      questions,
      plan: info?.plan === "advanced" ? "advanced" : "basic",
      employerCount: loopCount,
      loopDefinitions,
      employerPrefix: (k) => `${t("employerBadge", { k })} — `,
      employerLabel: (k) => t("employerBadge", { k }),
    });
  }, [info?.plan, loopDefinitions, questions, t]);

  const isCountItem = useCallback(
    (item: PerqItem) => isLoopCountItem(item, loopDefinitions),
    [loopDefinitions]
  );

  /** 記憶插入、補充資料與照片共用的前進路由器。nextIndex 永遠指向下一道常規題。 */
  const continuePerqAt = async (nextIndex: number, list: PerqItem[] = perqList) => {
    setPerqIndex(nextIndex);
    const advanced = info?.plan === "advanced";
    const hasMemory = Boolean(memoryItems.instruction && memoryItems.recall);
    const memory = flowStateRef.current.memory;
    const timing = hasMemory && memory.answeredAt && memory.status !== "completed"
      ? getMemoryTiming(memory.answeredAt, Date.now())
      : null;

    // 錄製提交後才走到這裡：600 秒先插 recall；超過 900 秒先顯示明確超時。
    if (timing?.status === "ready") {
      setRecallActive(true);
      setPhase({ name: "perq" });
      await persistFlow({ currentIndex: nextIndex, step: "perq" });
      return;
    }
    if (timing?.status === "timeout") {
      setPhase({ name: "memoryWait" });
      await persistFlow({ currentIndex: nextIndex, step: "memoryWait" });
      return;
    }

    const supplementPending = flowStateRef.current.supplement.status !== "completed";
    const supplementDue = advanced && supplementPending && nextIndex >= list.length;
    if (supplementDue) {
      const supplement = { ...flowStateRef.current.supplement, status: "in_progress" as const };
      setPhase({ name: "supplement" });
      await persistFlow({ currentIndex: nextIndex, step: "supplement", supplement });
      return;
    }

    if (nextIndex < list.length) {
      setPhase({ name: "perq" });
      await persistFlow({ currentIndex: nextIndex, step: "perq" });
      return;
    }
    if (hasMemory && flowStateRef.current.memory.status !== "completed") {
      setPhase({ name: "memoryWait" });
      await persistFlow({ currentIndex: nextIndex, step: "memoryWait" });
      return;
    }
    if (advanced && hasPortfolio) {
      setPhase({ name: "photos" });
      await persistFlow({ currentIndex: nextIndex, step: "photos" });
      return;
    }
    // 所有必答題完成：先做結尾簽名、即時自拍及聲明，再提交面試
    setPhase({ name: "attestation" });
    await persistFlow({ currentIndex: nextIndex, step: "attestation" });
  };

  const advanceAfterAnswer = async (item: PerqItem) => {
    const wasRecall = recallActive && item.role === "memory-delayed";
    if (wasRecall) setRecallActive(false);
    if (!wasRecall && isCountItem(item) && employerCount === null) {
      setPhase({ name: "employerCount" });
      await persistFlow({ currentIndex: perqIndex, step: "employerCount" });
      return;
    }
    await continuePerqAt(wasRecall ? perqIndex : perqIndex + 1);
  };

  /** 選定前僱主數量後重建題單並跳到迴圈第一題（N=0 直接到下一道普通題）。 */
  const pickEmployerCount = async (n: number) => {
    const list = buildPerqList(n);
    const countIdx = list.findIndex((it) => isCountItem(it));
    const nextIndex = countIdx >= 0 ? countIdx + 1 : 0;
    setEmployerCount(n);
    setPerqList(list);
    setPerqIndex(nextIndex);
    setRecallActive(false);
    setError("");
    try {
      await persistFlow({ employerCount: n, currentIndex: nextIndex, step: "perq" });
      // 若數量選擇頁停留到記憶時間點，先插入 recall／顯示超時。
      const timing = flowStateRef.current.memory.answeredAt && flowStateRef.current.memory.status !== "completed"
        ? getMemoryTiming(flowStateRef.current.memory.answeredAt, Date.now())
        : null;
      if (timing?.status === "ready") {
        setRecallActive(true);
        setPhase({ name: "perq" });
      } else if (timing?.status === "timeout") {
        setPhase({ name: "memoryWait" });
        await persistFlow({ currentIndex: nextIndex, step: "memoryWait" });
      } else {
        setPhase({ name: "perq" });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "進度保存失敗，請重試");
    }
  };

  /** 逐題模式：開始錄製本題回答 */
  const perqStartRecording = () => {
    const stream = streamRef.current;
    if (!stream || perqBusyRef.current || recording) return;
    const mimeType = ["video/webm;codecs=vp8,opus", "video/webm", "video/mp4"].find((m) =>
      MediaRecorder.isTypeSupported(m)
    );
    const recorder = new MediaRecorder(stream, {
      ...(mimeType ? { mimeType } : {}),
      videoBitsPerSecond: VIDEO_BPS,
      audioBitsPerSecond: AUDIO_BPS,
    });
    recorderRef.current = recorder;
    chunksRef.current = [];
    recorder.ondataavailable = (e) => e.data.size > 0 && chunksRef.current.push(e.data);
    recorder.start(1000);
    setRecording(true);
    setError("");
    perqAutoStopRef.current = window.setTimeout(() => void perqStopAndSubmit(), PERQ_MAX_SECONDS * 1000);
  };

  /** 記憶題（立即複述 / 延遲回憶）：計時線由服務端即時確定，必須同步提交 */
  const isMemoryItem = (item: PerqItem) =>
    item.role === "memory-instruction" || item.role === "memory-delayed";

  /** 逐題模式：停止錄製 → 普通題入後台隊列即刻前進；記憶題同步上傳提交 */
  const perqStopAndSubmit = async () => {
    if (perqBusyRef.current) return;
    const item = currentPerq;
    if (!item) return;
    perqBusyRef.current = true;
    clearTimeout(perqAutoStopRef.current);
    try {
      const blob = await stopSessionRecording();
      if (!blob || blob.size === 0) throw new Error("錄製失敗，請再試一次");
      setRecording(false);

      // 普通題：入後台隊列（影片 + WAV 並行上傳、提交轉寫），唔使等，即刻前進
      if (!isMemoryItem(item) && queueRef.current) {
        queueRef.current.enqueue({
          questionId: item.qid,
          runtimeKey: item.runtimeKey,
          attempt: item.attempt,
          blob,
        });
        setError("");
        // 重錄失敗題模式：入隊後跳返原進度，唔打斷主線
        if (fixTarget && fixTarget.runtimeKey === item.runtimeKey) {
          const back = fixTarget.returnIndex;
          setFixTarget(null);
          await continuePerqAt(back);
        } else {
          await advanceAfterAnswer(item);
        }
        return;
      }

      // 記憶題：同步提交（answeredAt 以請求到達服務端為準，唔可以延後）
      setSavingPerq(true);

      // 1) + 2) 並行：影片簽名上傳 ｜ WAV 轉碼後上傳（音頻失敗唔阻提交）
      const videoPathP = (async () => {
        const res = await fetch(`/api/interview/${token}/upload-url`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kind: "question",
            questionId: item.qid,
            runtimeKey: item.runtimeKey,
            attempt: item.attempt,
            size: blob.size,
            contentType: blob.type || "video/webm",
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "上傳初始化失敗");
        await uploadWithProgress(data.signedUrl, blob, () => {});
        return data.path as string;
      })();
      const audioPathP = (async (): Promise<string | undefined> => {
        try {
          const wav = await blobToWav(blob);
          const res = await fetch(`/api/interview/${token}/upload-url`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              kind: "question",
              questionId: item.qid,
              runtimeKey: item.runtimeKey,
              attempt: item.attempt,
              size: wav.size,
              contentType: "audio/wav",
            }),
          });
          if (!res.ok) return undefined;
          const data = await res.json();
          await uploadWithProgress(data.signedUrl, wav, () => {});
          return data.path as string;
        } catch {
          return undefined;
        }
      })();
      const [videoPath, audioPath] = await Promise.all([videoPathP, audioPathP]);

      // 3) 提交該題作答（服務端轉寫並落庫）
      const res = await fetch(`/api/interview/${token}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionId: item.qid,
          runtimeKey: item.runtimeKey,
          videoPath,
          audioPath,
          attempt: item.attempt,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "提交失敗，請重試");

      if (data.flowState) applyFlowState(data.flowState);
      setError("");
      await advanceAfterAnswer(item);
      setSavingPerq(false);
    } catch {
      setSavingPerq(false);
      setRecording(false);
      setError("提交失敗，請重試");
    } finally {
      perqBusyRef.current = false;
    }
  };

  /** 從同步徽標跳入失敗題重錄：記住返回位置（當前進度；非答題階段則返回題單末尾由路由器分派） */
  const startFixError = async (err: QueueErrorInfo) => {
    const idx = perqList.findIndex((it) => it.runtimeKey === err.runtimeKey);
    if (idx < 0 || perqBusyRef.current) return;
    const returnIndex = phase.name === "perq" ? perqIndex : perqList.length;
    setFixTarget({ runtimeKey: err.runtimeKey, returnIndex });
    setRecallActive(false);
    await continuePerqAt(idx);
  };

  // ---------- 作品照片上傳（per-question 面試結束後） ----------
  const persistPhotoMetadata = async (state: Record<string, PhotoEntry>) => {
    const photos = PHOTO_SLOTS.filter((slot) => state[slot]?.path).map((slot) => ({
      kind: slot.startsWith("applicant") ? "applicant" : slot.startsWith("dish") ? "dish" : "work",
      label: state[slot].label || "",
      path: state[slot].path,
    }));
    const res = await fetch(`/api/interview/${token}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ photos }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "照片資料保存失敗");
  };

  const uploadPhoto = async (slot: PhotoSlot, file: File) => {
    setError("");
    setPhotoState((s) => ({ ...s, [slot]: { ...s[slot], uploading: true } }));
    try {
      const urlRes = await fetch(`/api/interview/${token}/upload-url`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "photo", photoKey: slot, size: file.size, contentType: file.type }),
      });
      const urlData = await urlRes.json();
      if (!urlRes.ok) throw new Error(urlData.error || "上傳初始化失敗");
      await uploadWithProgress(urlData.signedUrl, file, () => {});
      const preview = URL.createObjectURL(file);
      const next = {
        ...photoState,
        [slot]: { path: urlData.path as string, preview, label: photoState[slot]?.label || "", uploading: false },
      };
      setPhotoState(next);
      await persistPhotoMetadata(next);
    } catch {
      setPhotoState((s) => ({ ...s, [slot]: { ...s[slot], uploading: false } }));
      setError("照片上傳失敗，請重試");
    }
  };

  // ---------- 面試結尾：手寫簽名 / 即時自拍 / 自願參與聲明 ----------
  const initSignatureCanvas = useCallback(() => {
    const canvas = signatureCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(240, Math.round(rect.width || 560));
    const height = 180;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    signatureSizeRef.current = { width, height };
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = "#161b2e";
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
  }, []);

  // 進入聲明階段：初始化白底簽名畫布；重入時清空簽名，避免空白畫布被誤當已簽
  useEffect(() => {
    if (phase.name !== "attestation") return;
    const id = window.setTimeout(() => {
      initSignatureCanvas();
      signatureDrawingRef.current = false;
      signatureLastRef.current = null;
      setSignatureInk(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [phase.name, initSignatureCanvas]);

  const signaturePoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const onSignatureDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = e.currentTarget;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    e.preventDefault();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* 忽略不支援 pointer capture 的瀏覽器 */
    }
    const p = signaturePoint(e);
    signatureDrawingRef.current = true;
    signatureLastRef.current = p;
    ctx.fillStyle = "#161b2e";
    ctx.beginPath();
    ctx.arc(p.x, p.y, 1.2, 0, Math.PI * 2);
    ctx.fill();
    if (!signatureInk) setSignatureInk(true);
  };

  const onSignatureMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!signatureDrawingRef.current) return;
    const last = signatureLastRef.current;
    const ctx = e.currentTarget.getContext("2d");
    if (!last || !ctx) return;
    e.preventDefault();
    const p = signaturePoint(e);
    ctx.strokeStyle = "#161b2e";
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    signatureLastRef.current = p;
  };

  const onSignatureUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!signatureDrawingRef.current) return;
    signatureDrawingRef.current = false;
    signatureLastRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* 忽略 */
    }
  };

  const clearSignature = () => {
    const canvas = signatureCanvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (canvas && ctx) {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const { width, height } = signatureSizeRef.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, width || 560, height || 180);
      ctx.strokeStyle = "#161b2e";
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
    }
    signatureDrawingRef.current = false;
    signatureLastRef.current = null;
    setSignatureInk(false);
  };

  /** 從實時鏡頭畫面截取自拍（不接受檔案上傳） */
  const captureSelfie = async () => {
    const video = selfieVideoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setError(t("attestationNeedSelfie"));
      return;
    }
    const targetW = 720;
    const targetH = 960;
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    let sx = 0;
    let sy = 0;
    let sw = vw;
    let sh = vh;
    if (vw / vh > targetW / targetH) {
      sw = vh * (targetW / targetH);
      sx = (vw - sw) / 2;
    } else {
      sh = vw / (targetW / targetH);
      sy = (vh - sh) / 2;
    }
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, targetW, targetH);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!blob) {
      setError(t("attestationUploadFailed"));
      return;
    }
    if (selfie) URL.revokeObjectURL(selfie.preview);
    setSelfie({ blob, preview: URL.createObjectURL(blob) });
    setError("");
  };

  const retakeSelfie = () => {
    if (selfie) URL.revokeObjectURL(selfie.preview);
    setSelfie(null);
    setError("");
  };

  /** 照片步驟完成後：進入簽名、自拍及聲明，而不是直接提交 */
  const goToAttestation = async () => {
    if (busy) return;
    setError("");
    try {
      await persistFlow({ step: "attestation" });
      setPhase({ name: "attestation" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "進度保存失敗");
    }
  };

  /** 逐題模式最終提交：先等後台隊列同步完，再附上作品照片及結尾聲明 → 觸發報告/CV 後台任務 */
  const submitPerqSession = async (attestation: AttestationPayload) => {
    setBusy(true);
    setError("");
    try {
      // 1) 後台隊列清空先可以交場；有重錄失敗題則擋低，提示用戶處理
      if (queueRef.current) {
        setPhase({ name: "processing", step: "submit", pct: 100 });
        await queueRef.current.waitForDrain();
        if (queueRef.current.hasUnresolved()) {
          setError(t("queueFixFirst"));
          const first = queueRef.current.snapshot().errors[0];
          if (first) await startFixError(first);
          return;
        }
      }
      const photos = PHOTO_SLOTS.filter((sl) => photoState[sl]?.path).map((sl) => ({
        kind: sl.startsWith("applicant") ? "applicant" : sl.startsWith("dish") ? "dish" : "work",
        label: photoState[sl].label || "",
        path: photoState[sl].path,
      }));
      setPhase({ name: "processing", step: "submit", pct: 100 });
      const res = await fetch(`/api/interview/${token}/session`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: "per-question", photos, attestation }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "提交失敗");
      stopStream();
      setPhase({ name: "submitted" });
    } catch (e) {
      const message = e instanceof Error ? e.message : "提交失敗，請稍後再試";
      setError(message);
      if (flowStateRef.current.memory.timedOut) {
        restartMemoryTest();
      } else if (info?.plan === "advanced" && flowStateRef.current.supplement.status !== "completed") {
        setPhase({ name: "supplement" });
      } else if (/必答題|延遲記憶|僱主|補充資料/.test(message)) {
        setPerqIndex(Math.max(0, perqList.length - 1));
        setPhase({ name: "perq" });
      } else {
        // 其他錯誤（上傳/網絡）：留在聲明頁讓用戶重試提交
        setPhase({ name: "attestation" });
      }
    } finally {
      setBusy(false);
    }
  };

  /** 切題（用戶手勢）：記錄到訪與時間線事件 */
  const gotoQuestion = (next: number) => {
    const q = questions[next];
    if (!q) return;
    setConfirmFinish(false);
    setQIndex(next);
    markVisit(q);
  };

  /** 逐題模式：DISC 選擇題——點選即提交，無需錄製 */
  const perqSubmitChoice = async (itemKey: string, choice: string) => {
    if (perqBusyRef.current) return;
    const item = currentPerq;
    if (!item || item.runtimeKey !== itemKey) return;
    perqBusyRef.current = true;
    setSavingPerq(true);
    setError("");
    try {
      const res = await fetch(`/api/interview/${token}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionId: item.qid,
          runtimeKey: item.runtimeKey,
          attempt: item.attempt,
          choice,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "提交失敗，請重試");
      if (data.flowState) applyFlowState(data.flowState);
      await advanceAfterAnswer(item);
      setSavingPerq(false);
    } catch {
      setSavingPerq(false);
      setError("提交失敗，請重試");
    } finally {
      perqBusyRef.current = false;
    }
  };

  /** 停止錄製並攞到整段影片 blob */
  const stopSessionRecording = (): Promise<Blob | null> =>
    new Promise((resolve) => {
      const recorder = recorderRef.current;
      if (!recorder || recorder.state !== "recording") {
        resolve(chunksRef.current.length ? new Blob(chunksRef.current, { type: "video/webm" }) : null);
        return;
      }
      recorder.onstop = () => {
        resolve(new Blob(chunksRef.current, { type: recorder.mimeType || "video/webm" }));
      };
      recorder.stop();
    });

  /** 完成面試：停止錄製 → 整段影片 + 音頻上傳 → 後端統一轉寫切分 → 生成報告 */
  const submitSession = async (attestation: AttestationPayload) => {
    setBusy(true);
    setError("");
    try {
      const videoBlob = await stopSessionRecording();
      if (!videoBlob || videoBlob.size === 0) throw new Error("錄製失敗，請重新開始面試");

      // 1) 攞整場影片嘅簽名上傳 URL
      const urlRes = await fetch(`/api/interview/${token}/upload-url`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "session",
          size: videoBlob.size,
          contentType: videoBlob.type || "video/webm",
        }),
      });
      const urlData = await urlRes.json();
      if (!urlRes.ok) throw new Error(urlData.error || "上傳初始化失敗");

      // 2) PUT 直傳（真實進度）
      setPhase({ name: "processing", step: "upload", pct: 0 });
      await uploadWithProgress(urlData.signedUrl, videoBlob, (pct) =>
        setPhase({ name: "processing", step: "upload", pct })
      );

      // 2b) 提取純音頻（16kHz mono WAV）並上傳（盡力而為：STT 唔吃影片容器；失敗唔阻流程，服務端回落影片轉寫）
      let audioPath: string | undefined;
      try {
        const wav = await blobToWav(videoBlob);
        const audioUrlRes = await fetch(`/api/interview/${token}/upload-url`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind: "session", size: wav.size, contentType: "audio/wav" }),
        });
        if (audioUrlRes.ok) {
          const audioUrlData = await audioUrlRes.json();
          await uploadWithProgress(audioUrlData.signedUrl, wav, () => {});
          audioPath = audioUrlData.path;
        }
      } catch {
        /* 冇音頻都照提交（服務端用舊影片轉寫鏈） */
      }

      // 3) 提交後台任務（秒回）：AI 轉寫切分 + 報告改喺後台慢慢跑，唔使喺頁面等
      setPhase({ name: "processing", step: "submit", pct: 100 });
      const res = await fetch(`/api/interview/${token}/session`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ videoPath: urlData.path, audioPath, events: eventsRef.current, attestation }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "提交失敗");
      if (data.warning) setWarning(data.warning);
      stopStream();
      // 已提交：AI 後台解析中，用戶可以即刻閂頁
      setPhase({ name: "submitted" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "提交失敗，請稍後再試");
      setPhase({ name: "attestation" });
    } finally {
      setBusy(false);
    }
  };

  /** 提交面試結尾聲明：上傳簽名 PNG 及即時自拍 JPG，再按模式觸發最終提交 */
  const submitAttestation = async () => {
    if (busy) return;
    if (!selfie) {
      setError(t("attestationNeedSelfie"));
      return;
    }
    if (!signatureInk || !signatureCanvasRef.current) {
      setError(t("attestationNeedSign"));
      return;
    }
    if (!declarationChecked) {
      setError(t("attestationNeedConsent"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const canvas = signatureCanvasRef.current;
      const signatureBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!signatureBlob || signatureBlob.size === 0) throw new Error(t("attestationUploadFailed"));
      const uploadOne = async (key: "signature" | "selfie", blob: Blob): Promise<string> => {
        const res = await fetch(`/api/interview/${token}/upload-url`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            kind: "attestation",
            attestationKey: key,
            size: blob.size,
            contentType: blob.type || (key === "signature" ? "image/png" : "image/jpeg"),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || t("attestationUploadFailed"));
        await uploadWithProgress(data.signedUrl, blob, () => {});
        return data.path as string;
      };
      const [signaturePath, selfiePath] = await Promise.all([
        uploadOne("signature", signatureBlob),
        uploadOne("selfie", selfie.blob),
      ]);
      const payload: AttestationPayload = { signaturePath, selfiePath, declarationAccepted: true, lang };
      if (isPerq) await submitPerqSession(payload);
      else await submitSession(payload);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("attestationUploadFailed"));
      setBusy(false);
    }
  };

  // 服務端 answeredAt 驅動倒計時；刷新後不依賴本地計時器残值。
  useEffect(() => {
    if (!isPerq || !flowState.memory.answeredAt || flowState.memory.status === "completed") return;
    const id = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [flowState.memory.answeredAt, flowState.memory.status, isPerq]);

  const openMemoryRecall = useCallback(() => {
    setRecallActive(true);
    setPhase({ name: "perq" });
    void persistFlow({ currentIndex: perqIndex, step: "perq" }).catch((e) => {
      setError(e instanceof Error ? e.message : "進度保存失敗");
    });
  }, [perqIndex, persistFlow]);

  // 600 秒到：非錄製狀態立即插入；錄製/保存中由 advanceAfterAnswer 在提交後插入。
  useEffect(() => {
    if (!isPerq || recallActive || !memoryItems.recall || !memoryTiming || recording || savingPerq) return;
    const id = window.setTimeout(() => {
      if (memoryTiming.status === "ready" && (phase.name === "perq" || phase.name === "memoryWait")) {
        openMemoryRecall();
      } else if (memoryTiming.status === "timeout" && phase.name === "perq") {
        setPhase({ name: "memoryWait" });
        void persistFlow({ currentIndex: perqIndex, step: "memoryWait" }).catch((e) => {
          setError(e instanceof Error ? e.message : "進度保存失敗");
        });
      }
    }, 0);
    return () => window.clearTimeout(id);
  }, [
    isPerq,
    memoryItems.recall,
    memoryTiming,
    openMemoryRecall,
    perqIndex,
    persistFlow,
    phase.name,
    recallActive,
    recording,
    savingPerq,
  ]);

  const restartMemoryTest = () => {
    const index = perqList.findIndex((item) => item.role === "memory-instruction");
    if (index < 0 || perqBusyRef.current) return;
    // 若在超時回憶錄製中選擇重做，丟棄該段而不觸發舊題自動提交。
    clearTimeout(perqAutoStopRef.current);
    const activeRecorder = recorderRef.current;
    if (activeRecorder?.state === "recording") {
      activeRecorder.ondataavailable = null;
      activeRecorder.onstop = null;
      activeRecorder.stop();
    }
    recorderRef.current = null;
    chunksRef.current = [];
    setRecording(false);
    // 本地先停止 timeout 自動插入；服務端仍會在重交立即複述時才正式重設 answeredAt。
    const next = restoreFlowState({
      ...flowStateRef.current,
      memory: {
        ...flowStateRef.current.memory,
        answeredAt: null,
        completedAt: null,
        delaySeconds: null,
        timedOut: false,
        status: "idle",
      },
    });
    flowStateRef.current = next;
    setFlowState(next);
    setRecallActive(false);
    setPerqIndex(index);
    setPhase({ name: "perq" });
    void persistFlow({ currentIndex: index, step: "perq" }).catch((e) => {
      setError(e instanceof Error ? e.message : "進度保存失敗");
    });
  };

  const updateSupplement = (data: SupplementFormData) => {
    const supplement = {
      ...flowStateRef.current.supplement,
      status: "in_progress" as const,
      data: data as unknown as Record<string, unknown>,
    };
    const next = restoreFlowState({ ...flowStateRef.current, supplement });
    flowStateRef.current = next;
    setFlowState(next);
    clearTimeout(supplementSaveRef.current);
    supplementSaveRef.current = window.setTimeout(() => {
      void persistFlow({ supplement: next.supplement }).catch((e) => {
        setError(e instanceof Error ? e.message : "補充資料保存失敗");
      });
    }, 700);
  };

  /** 補充資料完成後沿用同一路由；只有選中實務作品照片分類才進入照片步驟。 */
  const completeSupplement = async () => {
    clearTimeout(supplementSaveRef.current);
    try {
      await persistFlow({
        step: "perq",
        supplement: { ...flowStateRef.current.supplement, status: "completed" },
      });
      await continuePerqAt(perqIndex);
    } catch (e) {
      setError(e instanceof Error ? e.message : "進度保存失敗，請重試");
    }
  };

  // ---------- 各階段 ----------
  let body: React.ReactNode;

  if (phase.name === "loading") {
    body = (
      <div className="flex flex-col items-center gap-3 py-10 text-center">
        <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-[#e9f5f0] border-t-[#35a07a]" />
        <p className="text-[13.5px] text-[#5d6b85]">{t("loading")}</p>
      </div>
    );
  } else if (phase.name === "error") {
    body = (
      <div className="flex flex-col items-center gap-4 py-8 text-center">
        <TriangleAlert size={36} className="text-[#d64545]" aria-hidden="true" />
        <p className="text-[14px] leading-[1.8] text-[#3d4763]">{phase.message}</p>
        <button type="button" onClick={() => window.location.reload()} className={BTN_OUTLINE}>
          {t("reload")}
        </button>
      </div>
    );
  } else if (phase.name === "finished") {
    body = (
      <div className="flex flex-col items-center gap-4 py-8 text-center">
        <CircleCheck size={44} className="text-[#35a07a]" aria-hidden="true" />
        <h1 className="text-[20px] font-bold text-[#161b2e]">{t("finished")}</h1>
        <p className="max-w-[42ch] text-[14px] leading-[1.9] text-[#3d4763]">
          {t("finishedDesc", { name: info?.workerName || "" })}
        </p>
        {warning && (
          <p className="max-w-[46ch] rounded-xl border border-[#f0d79a] bg-[#fdf6e3] px-4 py-3 text-left text-[12.5px] leading-[1.7] text-[#8a6d1a]">
            {warning}
          </p>
        )}
        <p className="text-[12.5px] text-[#8b95ad]">{t("finishedClose")}</p>
      </div>
    );
  } else if (phase.name === "consent") {
    body = (
      <>
        <LangSelector lang={lang} onChange={changeLang} label={t("langLabel")} />
        <h1 className="text-[20px] font-bold text-[#161b2e]">{t("title")}</h1>
        <p className="mt-1 text-[15px] font-semibold text-[#35a07a]">
          {t("hello", { name: info?.workerName || "" })}
        </p>
        <p className="mt-4 text-[14px] leading-[1.9] text-[#3d4763]">{t("welcome")}</p>
        {hasResumeProgress && (
          <p className="mt-4 rounded-xl border border-[#35a07a]/30 bg-[#e9f5f0] px-4 py-3 text-[13px] font-semibold leading-[1.8] text-[#2a8163]">
            {t("resumeBanner", { n: answeredCount })}
          </p>
        )}
        <ul className="mt-4 space-y-2.5">
          {(
            isPerq
              ? (["ruleCount", "perqRule", "ruleResume", "ruleEnv"] as const)
              : (["ruleCount", "ruleRecord", "ruleNav", "ruleEnv"] as const)
          ).map((k) => (
            <li key={k} className="flex gap-2.5 text-[13.5px] leading-[1.8] text-[#3d4763]">
              <span className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#35a07a]" aria-hidden="true" />
              <span>{k === "ruleCount" ? t(k, { n: questions.length }) : t(k)}</span>
            </li>
          ))}
        </ul>

        {/* 題目結構：共幾個系列、每個系列幾題 */}
        {sections.length > 0 && (
          <div className="mt-5 rounded-xl border border-[#e6e9f2] px-4 py-4">
            <p className="text-[13px] font-bold text-[#161b2e]">
              {t("sectionsTitle", { s: sections.length, n: questions.length })}
            </p>
            <ul className="mt-2.5 flex flex-col gap-1.5">
              {sections.map((s, i) => (
                <li
                  key={s.key}
                  className="flex items-center justify-between gap-3 text-[12.5px] leading-[1.6] text-[#5d6b85]"
                >
                  <span className="flex items-center gap-2">
                    <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-[#e9f5f0] text-[10px] font-bold text-[#2a8163]">
                      {i + 1}
                    </span>
                    {sectionName(s.key)}
                  </span>
                  <span className="shrink-0 font-mono text-[11.5px] text-[#8b95ad]">
                    {t("sectionCount", { n: s.count })}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="mt-4 rounded-xl bg-[#f4f6fb] px-4 py-3 text-[12.5px] leading-[1.8] text-[#5d6b85]">
          {t("privacy")}
        </p>
        <button type="button" onClick={() => setPhase({ name: "setup" })} className={`${BTN_PRIMARY} mt-6`}>
          {hasResumeProgress ? t("agreeContinue") : t("agreeStart")}
        </button>
      </>
    );
  } else if (phase.name === "setup") {
    body = (
      <>
        <LangSelector lang={lang} onChange={changeLang} label={t("langLabel")} />
        <h1 className="text-[20px] font-bold text-[#161b2e]">{t("setupTitle")}</h1>
        <p className="mt-2 text-[13.5px] leading-[1.8] text-[#5d6b85]">{t("setupDesc")}</p>

        {/* 鏡頭預覽（豎屏取景：99% 用戶手機錄製） */}
        <div className="relative mt-5 overflow-hidden rounded-2xl border border-[#e6e9f2] bg-black">
          <video ref={setupVideoRef} playsInline muted className="aspect-[3/4] max-h-[44vh] w-full object-cover" />
          {setupState !== "ready" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-[#161b2e]/85 px-6 text-center">
              {setupState === "asking" ? (
                <>
                  <span className="h-7 w-7 animate-spin rounded-full border-[3px] border-white/20 border-t-white" />
                  <p className="text-[13px] leading-[1.7] text-white/85">{t("setupRequesting")}</p>
                </>
              ) : (
                <>
                  <Video size={28} className="text-white/70" aria-hidden="true" />
                  <p className="text-[13px] leading-[1.8] text-white/85">{t("setupDenied")}</p>
                  <button type="button" onClick={requestDevices} className={`${BTN_OUTLINE} !py-2 text-[13px]`}>
                    {t("setupRetry")}
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* 咪高峰測試：實時音量條 + 3 秒試錄回放 */}
        {setupState === "ready" && (
          <div className="mt-4 rounded-2xl border border-[#e6e9f2] bg-[#f8f9fc] p-4">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[#3d4763]">
              <Mic size={15} className="text-[#35a07a]" aria-hidden="true" />
              {t("micTestTitle")}
            </div>
            <p className="mt-1.5 text-[12.5px] leading-[1.7] text-[#5d6b85]">{t("micTestHint")}</p>
            <div className="mt-3">
              <MicLevelBar stream={streamReady} className="block h-2.5 w-full overflow-hidden rounded-full bg-[#e6e9f2]" />
            </div>
            <div className="mt-3 flex items-center gap-3">
              <button
                type="button"
                onClick={micTest}
                className={`${BTN_OUTLINE} !py-2 text-[13px]`}
                disabled={micTestState === "recording" || micTestState === "playing"}
              >
                {micTestState === "recording"
                  ? t("micRecording")
                  : micTestState === "playing"
                    ? t("micPlaying")
                    : micTestUrl
                      ? t("micPlay")
                      : t("micRecord")}
              </button>
              {micTestState === "recording" && (
                <span className="flex items-center gap-1.5 text-[12px] font-semibold text-[#d64545]">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-[#d64545]" aria-hidden="true" />
                  {t("micRecordingHint")}
                </span>
              )}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={startSession}
          disabled={setupState !== "ready"}
          className={`${BTN_PRIMARY} mt-6`}
        >
          {hasResumeProgress ? t("setupContinue") : t("setupStart")}
        </button>
      </>
    );
  } else if (phase.name === "processing") {
    const isUpload = phase.step === "upload";
    body = (
      <div className="flex flex-col items-center gap-5 py-8 text-center">
        <span className="h-9 w-9 animate-spin rounded-full border-[3px] border-[#e9f5f0] border-t-[#35a07a]" />
        <h2 className="text-[17px] font-bold text-[#161b2e]">
          {isUpload ? t("stepUpload") : t("stepSubmit")}
        </h2>
        <div className="w-full max-w-[420px] space-y-3">
          <div>
            <div className="mb-1.5 flex justify-between text-[12px] font-semibold">
              <span className={isUpload ? "text-[#2a8163]" : "text-[#161b2e]"}>{t("stepUpload")}</span>
              <span className="text-[#8b95ad]">{isUpload ? `${phase.pct}%` : "100%"}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[#e6e9f2]">
              <div
                className="h-full rounded-full bg-[#35a07a] transition-[width] duration-300"
                style={{ width: `${isUpload ? phase.pct : 100}%` }}
              />
            </div>
          </div>
          <div>
            <div className="mb-1.5 flex justify-between text-[12px] font-semibold">
              <span className={!isUpload ? "text-[#2a8163]" : "text-[#8b95ad]"}>{t("stepSubmit")}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[#e6e9f2]">
              <div className={`h-full rounded-full bg-[#35a07a] ${isUpload ? "w-0" : "w-full animate-pulse"}`} />
            </div>
          </div>
        </div>
        {/* 堵頁提示：上傳未完唔可以閂頁；解析喺後台，唔使等 */}
        <p className="max-w-[46ch] rounded-xl border border-[#f0d79a] bg-[#fdf6e3] px-4 py-3 text-[13px] font-semibold leading-[1.8] text-[#8a6d1a]">
          {t("uploadBlockHint")}
        </p>
      </div>
    );
  } else if (phase.name === "submitted") {
    // 已提交：AI 後台解析中，可以即刻閂頁；之後重開連結可睇狀態
    body = (
      <div className="flex flex-col items-center gap-4 py-8 text-center">
        <CircleCheck size={44} className="text-[#35a07a]" aria-hidden="true" />
        <h1 className="text-[20px] font-bold text-[#161b2e]">{t("submitted")}</h1>
        <p className="max-w-[44ch] text-[14px] leading-[1.9] text-[#3d4763]">{t("submittedDesc")}</p>
        {warning && (
          <p className="max-w-[46ch] rounded-xl border border-[#f0d79a] bg-[#fdf6e3] px-4 py-3 text-left text-[12.5px] leading-[1.7] text-[#8a6d1a]">
            {warning}
          </p>
        )}
        <button type="button" onClick={() => void load()} className={BTN_OUTLINE}>
          {t("submittedRefresh")}
        </button>
      </div>
    );
  } else if (phase.name === "perq") {
    // 實時逐題：錄一題傳一題，唔可以返回上一題
    body = (
      <>
        <LangSelector lang={lang} onChange={changeLang} label={t("langLabel")} />
        {/* 大畫面預覽（錄製中顯示狀態徽標） */}
        <div className="relative mb-4 overflow-hidden rounded-2xl border border-[#e6e9f2] bg-black">
          <video ref={liveVideoRef} playsInline muted className="aspect-[3/4] max-h-[40vh] w-full object-cover" />
          {recording && (
            <span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-bold text-white">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#ff4d4d]" aria-hidden="true" />
              {t("recOn")} <RecTimer active={recording} />
            </span>
          )}
        </div>

        {/* 進度 */}
        <div className="mb-3">
          <div className="flex items-center justify-between text-[12px] font-semibold text-[#8b95ad]">
            <span>{recallActive ? "Delayed memory recall" : t("progressOf", { x: Math.min(perqIndex + 1, perqList.length), n: perqList.length })}</span>
            <span className="flex items-center gap-1.5" aria-label={t("micTestTitle")}>
              <Mic size={12} className="text-[#35a07a]" aria-hidden="true" />
              <MicLevelBar stream={streamReady} />
            </span>
          </div>
          <div className="mt-1.5 flex gap-1">
            {perqList.map((q, i) => (
              <span
                key={q.runtimeKey}
                aria-hidden="true"
                className={`h-1 flex-1 rounded-full ${i <= perqIndex ? "bg-[#35a07a]" : "bg-[#e6e9f2]"}`}
              />
            ))}
          </div>
          <p className="mt-2 text-[11.5px] leading-[1.6] text-[#8b95ad]">{t("autoSaveHint")}</p>
        </div>

        {/* 當前所屬系列 / 僱主徽標 */}
        {currentPerq && (
          <div className="mb-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e9f5f0] px-3 py-1 text-[11.5px] font-bold text-[#2a8163]">
              {recallActive ? "Memory check" : currentPerq.employerLabel || sectionName(currentPerq.category || "custom")}
            </span>
          </div>
        )}

        {/* 題目卡 */}
        {currentPerq && (
          <div className="rounded-2xl border border-[#e6e9f2] bg-[#f8f9fc] p-5">
            <div className="flex items-start justify-between gap-3">
              <p className="text-[16px] font-semibold leading-[1.7] text-[#161b2e]">
                {localizedText(currentPerq.display, currentPerq.displayTrans, lang)}
              </p>
              <button
                type="button"
                onClick={() => playPerqQuestion(currentPerq)}
                disabled={playing}
                aria-label={t("replayQuestion")}
                className="shrink-0 cursor-pointer rounded-full border border-[#e6e9f2] bg-white p-2 text-[#35a07a] transition-colors hover:border-[#35a07a]/50 disabled:opacity-50"
              >
                <Volume2 size={17} aria-hidden="true" />
              </button>
            </div>
            <p className="mt-2 text-[12.5px] leading-[1.7] text-[#8b95ad]">
              {currentPerq.rubric?.kind === "choice" ? t("choiceHint") : t("answerHintPerq")}
            </p>
          </div>
        )}

        {recallActive && memoryTiming?.status === "timeout" && (
          <div className="mt-3 rounded-xl border border-[#f0d79a] bg-[#fdf6e3] px-4 py-3 text-[12.5px] leading-[1.7] text-[#8a6d1a]">
            <p>十五分鐘時限已過，請重新完成整個記憶測試，方可取得有效結果。</p>
            <button type="button" onClick={restartMemoryTest} className={`${BTN_OUTLINE} mt-3`}>重新開始記憶測試</button>
          </div>
        )}

        {/* DISC 選擇題：A/B/C/D 按鈕，點選即提交（無需錄製） */}
        {currentPerq?.rubric?.kind === "choice" && (
          <div className="mt-4 grid gap-2.5">
            {(currentPerq.rubric.options || []).map((opt) => (
              <button
                key={opt.key}
                type="button"
                disabled={savingPerq}
                onClick={() => void perqSubmitChoice(currentPerq.runtimeKey, opt.key)}
                className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[#e6e9f2] bg-white px-4 py-3.5 text-left transition-colors hover:border-[#35a07a]/50 hover:bg-[#e9f5f0] disabled:opacity-60"
              >
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#e9f5f0] text-[12px] font-bold text-[#2a8163]">
                  {CHOICE_LABELS[opt.key] || opt.key}
                </span>
                <span className="text-[14px] leading-[1.7] text-[#3d4763]">
                  {opt.text?.[lang] || opt.text?.yue || opt.text?.zh || "未有中文選項"}
                </span>
              </button>
            ))}
          </div>
        )}

        {error && (
          <p className="mt-4 rounded-xl border border-[#f2caca] bg-[#fdf0f0] px-4 py-3 text-[13px] leading-[1.7] text-[#b03a3a]">
            {error}
          </p>
        )}

        {/* 錄製 / 提交控制（選擇題除外） */}
        {currentPerq?.rubric?.kind !== "choice" && (
        <div className="mt-6">
          {savingPerq ? (
            <div className="flex items-center justify-center gap-2 rounded-full bg-[#f4f6fb] px-6 py-3 text-[14px] font-semibold text-[#5d6b85]">
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-[#e9f5f0] border-t-[#35a07a]" />
              {t("perqSaving")}
            </div>
          ) : recording ? (
            <button type="button" onClick={() => void perqStopAndSubmit()} className={BTN_PRIMARY}>
              <Send size={15} aria-hidden="true" />
              {t("stopSubmit")}
            </button>
          ) : (
            <button type="button" onClick={perqStartRecording} className={BTN_PRIMARY}>
              <Video size={16} aria-hidden="true" />
              {t("startAnswer")}
            </button>
          )}
        </div>
        )}
      </>
    );
  } else if (phase.name === "employerCount") {
    // 前僱主迴圈：確認前僱主總數（甲方劇本 Q28 規則：0 跳過 / 1–4 逐位追問）
    body = (
      <>
        <LangSelector lang={lang} onChange={changeLang} label={t("langLabel")} />
        <h1 className="text-[19px] font-bold text-[#161b2e]">{t("employerCountTitle")}</h1>
        <p className="mt-3 text-[13.5px] leading-[1.8] text-[#5d6b85]">{t("employerCountHint")}</p>
        <div className="mt-6 grid grid-cols-5 gap-2">
          {Array.from({ length: maxEmployersForPlan(info?.plan === "advanced" ? "advanced" : "basic") + 1 }, (_, n) => (
            <button
              key={n}
              type="button"
              onClick={() => void pickEmployerCount(n)}
              className="cursor-pointer rounded-2xl border border-[#e6e9f2] bg-white py-4 text-[18px] font-bold text-[#3d4763] transition-colors hover:border-[#35a07a]/50 hover:bg-[#e9f5f0] hover:text-[#2a8163]"
            >
              {n}
            </button>
          ))}
        </div>
      </>
    );
  } else if (phase.name === "memoryWait") {
    const remaining = memoryTiming?.remainingSeconds ?? 0;
    const minutes = Math.floor(remaining / 60);
    const seconds = String(remaining % 60).padStart(2, "0");
    const timedOut = memoryTiming?.status === "timeout";
    body = (
      <div className="flex flex-col items-center gap-4 py-8 text-center">
        <Languages size={34} className={timedOut ? "text-[#d64545]" : "text-[#35a07a]"} aria-hidden="true" />
        <h1 className="text-[19px] font-bold text-[#161b2e]">
          {timedOut ? "Memory recall timed out" : "Delayed memory check"}
        </h1>
        {timedOut ? (
          <>
            <p className="max-w-[46ch] text-[13.5px] leading-[1.8] text-[#5d6b85]">
              More than 15 minutes have passed since the instruction. Restart the complete memory test so recall can be measured within 10–15 minutes.
            </p>
            <button type="button" onClick={restartMemoryTest} className={BTN_PRIMARY}>
              Restart memory test
            </button>
          </>
        ) : (
          <>
            <p className="max-w-[46ch] text-[13.5px] leading-[1.8] text-[#5d6b85]">
              Please wait for the recall question. This required step cannot be skipped.
            </p>
            <p className="font-mono text-[28px] font-bold text-[#2a8163]" aria-live="polite">
              {minutes}:{seconds}
            </p>
          </>
        )}
        {error && <p className="text-[13px] text-[#b03a3a]">{error}</p>}
      </div>
    );
  } else if (phase.name === "supplement") {
    const supplementData = (flowState.supplement.data || {}) as SupplementFormData;
    body = (
      <>
        <LangSelector lang={lang} onChange={changeLang} label={t("langLabel")} />
        <TemplateSupplementForm
          value={{ maidNo: info?.maidNo || "", ...supplementData }}
          onChange={updateSupplement}
          onComplete={() => void completeSupplement()}
          employerCount={employerCount || 0}
          includePetType={questions.some((q) => q.category === "pet-care")}
          lang={lang}
          busy={busy}
        />
        {error && <p className="mt-4 text-[13px] text-[#b03a3a]">{error}</p>}
      </>
    );
  } else if (phase.name === "photos") {
    // 面試後作品照片：2–3 張煮菜照 + 1–2 張工作照（可跳過）
    const groups: { title: string; slots: PhotoSlot[] }[] = [
      { title: t("applicantPhoto"), slots: ["applicant-1"] },
      { title: t("dishPhotos"), slots: ["dish-1", "dish-2", "dish-3"] },
      { title: t("workPhotos"), slots: ["work-1", "work-2"] },
    ];
    body = (
      <>
        <LangSelector lang={lang} onChange={changeLang} label={t("langLabel")} />
        <h1 className="text-[19px] font-bold text-[#161b2e]">{t("photosTitle")}</h1>
        <p className="mt-3 text-[13.5px] leading-[1.8] text-[#5d6b85]">{t("photosDesc")}</p>
        {groups.map((g) => (
          <div key={g.title} className="mt-5">
            <p className="text-[13px] font-bold text-[#161b2e]">{g.title}</p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {g.slots.map((slot) => {
                const entry = photoState[slot];
                return entry?.path ? (
                  <div key={slot} className="flex flex-col gap-1.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={entry.preview}
                      alt={entry.label || slot}
                      className="h-24 w-full rounded-xl border border-[#e6e9f2] object-cover"
                    />
                    <input
                      type="text"
                      value={entry.label}
                      maxLength={60}
                      placeholder={t("photoLabelPlaceholder")}
                      onChange={(e) =>
                        setPhotoState((s) => ({
                          ...s,
                          [slot]: { ...s[slot], label: e.target.value },
                        }))
                      }
                      onBlur={() => void persistPhotoMetadata(photoState).catch((e) => setError(e instanceof Error ? e.message : "照片說明保存失敗"))}
                      className="w-full rounded-lg border border-[#e6e9f2] px-2 py-1.5 text-[11.5px] text-[#3d4763] outline-none focus:border-[#35a07a]/50"
                    />
                  </div>
                ) : (
                  <label
                    key={slot}
                    className={`flex h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-[#c8cfdd] bg-[#f8f9fc] text-[11.5px] font-semibold text-[#8b95ad] transition-colors hover:border-[#35a07a]/50 hover:text-[#2a8163] ${entry?.uploading ? "pointer-events-none opacity-60" : ""}`}
                  >
                    <input
                      type="file"
                      accept="image/jpeg,image/png"
                      className="hidden"
                      disabled={entry?.uploading}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void uploadPhoto(slot, f);
                        e.target.value = "";
                      }}
                    />
                    {entry?.uploading ? (
                      <span className="flex items-center gap-1.5">
                        <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[#e9f5f0] border-t-[#35a07a]" />
                        {t("photoUploading")}
                      </span>
                    ) : (
                      <>
                        <ImagePlus size={18} aria-hidden="true" />
                        {t("addPhoto")}
                      </>
                    )}
                  </label>
                );
              })}
            </div>
          </div>
        ))}
        {error && (
          <p className="mt-4 rounded-xl border border-[#f2caca] bg-[#fdf0f0] px-4 py-3 text-[13px] leading-[1.7] text-[#b03a3a]">
            {error}
          </p>
        )}
        <div className="mt-6 flex flex-col gap-2.5">
          <button type="button" onClick={() => void goToAttestation()} disabled={busy} className={BTN_PRIMARY}>
            <Send size={15} aria-hidden="true" />
            {t("submitFinal")}
          </button>
          <button type="button" onClick={() => void goToAttestation()} disabled={busy} className={BTN_OUTLINE}>
            {t("skipPhotos")}
          </button>
        </div>
      </>
    );
  } else if (phase.name === "attestation") {
    // 面試結尾：即時自拍 + 手寫簽名 + 自願參與及回答真實聲明（全部必填）
    const canSubmit = Boolean(selfie) && signatureInk && declarationChecked && !busy;
    body = (
      <>
        <LangSelector lang={lang} onChange={changeLang} label={t("langLabel")} />
        <h1 className="text-[19px] font-bold text-[#161b2e]">{t("attestationTitle")}</h1>
        <p className="mt-3 text-[13.5px] leading-[1.8] text-[#5d6b85]">{t("attestationDesc")}</p>

        {/* 即時自拍：必須由實時鏡頭拍下，不提供檔案上傳 */}
        <div className="mt-5">
          <p className="text-[13px] font-bold text-[#161b2e]">{t("selfieTitle")}</p>
          <div className="relative mt-2 overflow-hidden rounded-2xl border border-[#e6e9f2] bg-black">
            {selfie ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={selfie.preview}
                alt={t("selfieTitle")}
                className="aspect-[3/4] max-h-[36vh] w-full object-cover"
              />
            ) : (
              <video
                ref={selfieVideoRef}
                playsInline
                muted
                className="aspect-[3/4] max-h-[36vh] w-full -scale-x-100 object-cover"
              />
            )}
          </div>
          <button
            type="button"
            onClick={() => (selfie ? retakeSelfie() : void captureSelfie())}
            disabled={busy}
            className={`${BTN_OUTLINE} mt-2.5 !py-2.5`}
          >
            <Camera size={15} aria-hidden="true" />
            {selfie ? t("selfieRetake") : t("selfieCapture")}
          </button>
        </div>

        {/* 手寫簽名 */}
        <div className="mt-5">
          <div className="flex items-center justify-between">
            <p className="text-[13px] font-bold text-[#161b2e]">{t("signatureTitle")}</p>
            <button
              type="button"
              onClick={clearSignature}
              disabled={busy || !signatureInk}
              className="cursor-pointer text-[12px] font-semibold text-[#5d6b85] underline underline-offset-2 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {t("signatureClear")}
            </button>
          </div>
          <p className="mt-1 text-[12px] text-[#8b95ad]">{t("signatureHint")}</p>
          <div className="mt-2 overflow-hidden rounded-2xl border border-dashed border-[#c8cfdd] bg-white">
            <canvas
              ref={signatureCanvasRef}
              aria-label={t("signatureTitle")}
              className="block h-[180px] w-full touch-none cursor-crosshair"
              onPointerDown={onSignatureDown}
              onPointerMove={onSignatureMove}
              onPointerUp={onSignatureUp}
              onPointerCancel={onSignatureUp}
            />
          </div>
        </div>

        {/* 自願參與及回答真實聲明 */}
        <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-2xl border border-[#e6e9f2] bg-[#f8f9fc] p-4">
          <input
            type="checkbox"
            checked={declarationChecked}
            onChange={(e) => setDeclarationChecked(e.target.checked)}
            disabled={busy}
            className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-[#35a07a]"
          />
          <span className="text-[13px] font-semibold leading-[1.8] text-[#3d4763]">
            {t("declarationLabel")}
          </span>
        </label>

        {error && (
          <p className="mt-4 rounded-xl border border-[#f2caca] bg-[#fdf0f0] px-4 py-3 text-[13px] leading-[1.7] text-[#b03a3a]">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={() => void submitAttestation()}
          disabled={!canSubmit}
          className={`${BTN_PRIMARY} mt-6`}
        >
          {busy ? (
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
          ) : (
            <Send size={15} aria-hidden="true" />
          )}
          {t("submitFinal")}
        </button>
      </>
    );
  } else {
    body = (
      <>
        <LangSelector lang={lang} onChange={changeLang} label={t("langLabel")} />
        {/* 大畫面預覽（豎屏手機錄製為主：3:4 全寬大圖，鏡頭全程開著） */}
        <div className="relative mb-4 overflow-hidden rounded-2xl border border-[#e6e9f2] bg-black">
          <video ref={liveVideoRef} playsInline muted className="aspect-[3/4] max-h-[46vh] w-full object-cover" />
          <span className="absolute left-2 top-2 flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-bold text-white">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#ff4d4d]" aria-hidden="true" />
            {t("recOn")}
          </span>
        </div>

        {/* 進度 + 咪高峰實時音量（緊湊一行，作答全程可見） */}
        <div className="mb-3">
          <div className="flex items-center justify-between text-[12px] font-semibold text-[#8b95ad]">
            <span>{t("progressOf", { x: qIndex + 1, n: questions.length })}</span>
            <span className="flex items-center gap-1.5" aria-label={t("micTestTitle")}>
              <Mic size={12} className="text-[#35a07a]" aria-hidden="true" />
              <MicLevelBar stream={streamReady} />
            </span>
          </div>
          <div className="mt-1.5 flex gap-1">
            {questions.map((q, i) => (
              <span
                key={q.id}
                aria-hidden="true"
                className={`h-1 flex-1 rounded-full ${i <= qIndex ? "bg-[#35a07a]" : "bg-[#e6e9f2]"}`}
              />
            ))}
          </div>
        </div>

        {/* 當前所屬系列 */}
        {currentSectionIdx > 0 && (
          <div className="mb-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#e9f5f0] px-3 py-1 text-[11.5px] font-bold text-[#2a8163]">
              {t("sectionOf", {
                x: currentSectionIdx,
                s: sections.length,
                name: sectionName(currentQ?.category || "custom"),
              })}
            </span>
          </div>
        )}

        {/* 題目卡 */}
        {currentQ && (
          <div className="rounded-2xl border border-[#e6e9f2] bg-[#f8f9fc] p-5">
            <div className="flex items-start justify-between gap-3">
              <p className="text-[16px] font-semibold leading-[1.7] text-[#161b2e]">
                {localizedText(currentQ.question, currentQ.translations, lang)}
              </p>
              <button
                type="button"
                onClick={() => playQuestion(currentQ)}
                disabled={playing}
                aria-label={t("replayQuestion")}
                className="shrink-0 cursor-pointer rounded-full border border-[#e6e9f2] bg-white p-2 text-[#35a07a] transition-colors hover:border-[#35a07a]/50 disabled:opacity-50"
              >
                <Volume2 size={17} aria-hidden="true" />
              </button>
            </div>
            <p className="mt-2 text-[12.5px] leading-[1.7] text-[#8b95ad]">{t("answerHint")}</p>
          </div>
        )}

        {error && (
          <p className="mt-4 rounded-xl border border-[#f2caca] bg-[#fdf0f0] px-4 py-3 text-[13px] leading-[1.7] text-[#b03a3a]">
            {error}
          </p>
        )}

        {/* 未作答確認提示 */}
        {confirmFinish && unansweredCount > 0 && (
          <p className="mt-4 rounded-xl border border-[#f0d79a] bg-[#fdf6e3] px-4 py-3 text-[13px] leading-[1.7] text-[#8a6d1a]">
            {t("unansweredWarn", { n: unansweredCount })}
          </p>
        )}

        {/* 導航：自由上一題 / 下一題；最後一題提交整場 */}
        <div className="mt-6 flex items-center gap-3">
          <button
            type="button"
            onClick={() => gotoQuestion(qIndex - 1)}
            disabled={qIndex === 0 || busy}
            className={`${BTN_OUTLINE} flex-1`}
          >
            {t("prevQuestion")}
          </button>
          {isLast ? (
            <button
              type="button"
              onClick={() => {
                if (unansweredCount > 0 && !confirmFinish) {
                  setConfirmFinish(true);
                  return;
                }
                setError("");
                setPhase({ name: "attestation" });
              }}
              disabled={busy}
              className={`${BTN_PRIMARY} flex-1`}
            >
              <Send size={15} aria-hidden="true" />
              {confirmFinish && unansweredCount > 0 ? t("confirmFinish") : t("finishNow")}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => gotoQuestion(qIndex + 1)}
              disabled={busy}
              className={`${BTN_PRIMARY} flex-1`}
            >
              {t("nextQuestion")}
            </button>
          )}
        </div>
      </>
    );
  }

  // 後台同步徽標：答題中途任何階段可見（loading/error/consent/submitted/finished 除外）
  const showQueueBadge =
    (queueSnap.active > 0 || queueSnap.errors.length > 0) &&
    !["loading", "error", "consent", "submitted", "finished"].includes(phase.name);

  return (
    <Shell lang={lang} footerText={t("footer")}>
      {body}
      {showQueueBadge && (
        <div className="fixed bottom-4 left-4 z-50 flex max-w-[calc(100vw-2rem)] flex-col gap-2">
          {queueSnap.active > 0 && (
            <span className="inline-flex w-fit items-center gap-2 rounded-full border border-[#e6e9f2] bg-white/95 px-3.5 py-2 text-[12px] font-semibold text-[#5d6b85] shadow-md backdrop-blur">
              <span className="h-3 w-3 animate-spin rounded-full border-2 border-[#e9f5f0] border-t-[#35a07a]" />
              {t("queueSyncing", { n: queueSnap.active })}
            </span>
          )}
          {queueSnap.errors.length > 0 && (
            <div className="rounded-2xl border border-[#f0d79a] bg-[#fdf6e3] px-4 py-3 shadow-md">
              <p className="text-[12px] font-bold text-[#8a6d1a]">
                {t("queueErrorTitle", { n: queueSnap.errors.length })}
              </p>
              <div className="mt-2 flex flex-col gap-1.5">
                {queueSnap.errors.map((err) => {
                  const idx = perqList.findIndex((it) => it.runtimeKey === err.runtimeKey);
                  return (
                    <button
                      key={err.runtimeKey}
                      type="button"
                      onClick={() =>
                        err.blank ? void startFixError(err) : queueRef.current?.retryErrors()
                      }
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[12px] font-bold text-[#8a6d1a] transition-colors hover:bg-[#f5e9c8]"
                    >
                      <Video size={12} aria-hidden="true" />
                      {err.blank
                        ? t("queueFixBlank", { n: idx >= 0 ? idx + 1 : "?" })
                        : t("queueFixRetry", { n: idx >= 0 ? idx + 1 : "?" })}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </Shell>
  );
}
