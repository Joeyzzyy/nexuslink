/**
 * 逐題作答後台上傳隊列：
 * 錄完一題即刻進入下一題；影片上傳 / WAV 轉碼上傳 / 提交轉寫全部後台串行執行，
 * 唔再阻塞答題主線（每題慳返 STT 轉寫嘅 3–15 秒等候）。
 *
 * 設計要點：
 * - 任務落 IndexedDB（盡力而為）：刷新 / 意外關閉後恢復，繼續上傳未完成的作答。
 * - 串行 pump：手機弱網下唔會多路上傳搶帶寬；每題內部「影片上傳」同「WAV 轉碼+上傳」並行。
 * - supersede：同一 runtimeKey 重新錄製時作廢舊任務，保證最後錄製版本生效。
 * - 重試：網絡 / 5xx 指數退避重試（預設 3 次）；422（空白回答）標記 blank，交畀用戶重錄。
 * - 409（面試已提交）直接丟棄；其他 4xx 視為永久錯誤唔重試。
 */

export interface AnswerPayload {
  questionId: string;
  runtimeKey: string;
  attempt: number;
  blob: Blob;
}

export interface QueueErrorInfo {
  runtimeKey: string;
  questionId: string;
  /** 服務端 422：未識別到有效回答，需要重新錄製 */
  blank: boolean;
}

export interface QueueSnapshot {
  /** 排隊中 + 上傳/提交中的題數 */
  active: number;
  errors: QueueErrorInfo[];
}

/** 帶 HTTP 狀態嘅錯誤（重試 / 永久失敗判定用） */
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
    this.name = "HttpError";
  }
}

/** IDB 存儲適配（注入用；瀏覽器實現喺下方 createIdbTaskStore） */
export interface TaskStore {
  put(task: StoredTask): Promise<void>;
  remove(token: string, runtimeKey: string): Promise<void>;
  all(token: string): Promise<StoredTask[]>;
}

export interface StoredTask {
  token: string;
  runtimeKey: string;
  questionId: string;
  attempt: number;
  blob: Blob;
  createdAt: number;
}

export interface AnswerQueueDeps {
  requestUploadUrl(args: {
    kind: "question";
    questionId: string;
    runtimeKey: string;
    attempt: number;
    size: number;
    contentType: string;
  }): Promise<{ signedUrl: string; path: string }>;
  putBlob(signedUrl: string, blob: Blob): Promise<void>;
  postAnswer(body: {
    questionId: string;
    runtimeKey: string;
    videoPath: string;
    audioPath?: string;
    attempt: number;
  }): Promise<void>;
  toWav(blob: Blob): Promise<Blob>;
  store?: TaskStore;
  maxRetries?: number;
  backoffMs?: (retry: number) => number;
  onChange?: (snap: QueueSnapshot) => void;
}

type TaskStatus = "queued" | "working" | "error";

interface Task extends AnswerPayload {
  status: TaskStatus;
  /** 已被更新錄製版本取代：上傳可以完成，但唔好提交落庫 */
  stale: boolean;
  retries: number;
  blank: boolean;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class AnswerQueue {
  private tasks: Task[] = [];
  private pumping = false;
  private drainWaiters: (() => void)[] = [];
  private destroyed = false;

  constructor(
    private token: string,
    private deps: AnswerQueueDeps
  ) {}

  /** 從 IDB 恢復未完成任務（刷新 / 意外關閉後調用） */
  async init(): Promise<void> {
    if (!this.deps.store) return;
    try {
      const rows = await this.deps.store.all(this.token);
      for (const row of rows.sort((a, b) => a.createdAt - b.createdAt)) {
        this.tasks.push({
          questionId: row.questionId,
          runtimeKey: row.runtimeKey,
          attempt: row.attempt,
          blob: row.blob,
          status: "queued",
          stale: false,
          retries: 0,
          blank: false,
        });
      }
      if (this.tasks.length) {
        this.emit();
        void this.pump();
      }
    } catch {
      /* IDB 恢復失敗唔阻主流程 */
    }
  }

  /** 錄完一題即刻調用：入隊後可馬上前進下一題 */
  enqueue(payload: AnswerPayload): void {
    if (this.destroyed) return;
    // 作廢同題舊任務：queued 直接移除；working 標記 stale（提交前停低）；error 畀新任務頂替
    for (const t of this.tasks) {
      if (t.runtimeKey !== payload.runtimeKey) continue;
      if (t.status === "working") t.stale = true;
      else this.tasks = this.tasks.filter((x) => x !== t);
      void this.deps.store?.remove(this.token, t.runtimeKey).catch(() => {});
    }
    const task: Task = { ...payload, status: "queued", stale: false, retries: 0, blank: false };
    this.tasks.push(task);
    void this.deps.store
      ?.put({
        token: this.token,
        runtimeKey: task.runtimeKey,
        questionId: task.questionId,
        attempt: task.attempt,
        blob: task.blob,
        createdAt: Date.now(),
      })
      .catch(() => {});
    this.emit();
    void this.pump();
  }

  /** 用戶主動重試全部失敗任務（空白題重錄後會經 enqueue 頂替，唔使呢度處理） */
  retryErrors(): void {
    let kicked = false;
    for (const t of this.tasks) {
      if (t.status === "error" && !t.blank) {
        t.status = "queued";
        t.retries = 0;
        kicked = true;
      }
    }
    if (kicked) {
      this.emit();
      void this.pump();
    }
  }

  /** 等所有排隊/進行中任務完成（失敗項留低由用戶處理） */
  waitForDrain(): Promise<void> {
    if (!this.tasks.some((t) => t.status !== "error")) return Promise.resolve();
    return new Promise((resolve) => this.drainWaiters.push(resolve));
  }

  hasUnresolved(): boolean {
    return this.tasks.some((t) => t.status === "error");
  }

  snapshot(): QueueSnapshot {
    return {
      active: this.tasks.filter((t) => t.status !== "error").length,
      errors: this.tasks
        .filter((t) => t.status === "error")
        .map((t) => ({ runtimeKey: t.runtimeKey, questionId: t.questionId, blank: t.blank })),
    };
  }

  destroy(): void {
    this.destroyed = true;
    this.drainWaiters = [];
  }

  private emit(): void {
    this.deps.onChange?.(this.snapshot());
  }

  private checkDrain(): void {
    if (this.destroyed) return;
    if (this.tasks.some((t) => t.status !== "error")) return;
    const waiters = this.drainWaiters;
    this.drainWaiters = [];
    for (const resolve of waiters) resolve();
  }

  private async pump(): Promise<void> {
    if (this.pumping || this.destroyed) return;
    this.pumping = true;
    try {
      for (;;) {
        const task = this.tasks.find((t) => t.status === "queued" && !t.stale);
        if (!task || this.destroyed) break;
        task.status = "working";
        this.emit();
        await this.process(task);
      }
    } finally {
      this.pumping = false;
      this.emit();
      this.checkDrain();
    }
  }

  private async process(task: Task): Promise<void> {
    try {
      // 並行：影片簽名上傳 ｜ WAV 轉碼 → 簽名上傳（音頻失敗唔阻提交，服務端回落影片轉寫）
      const videoPathP = (async () => {
        const { signedUrl, path } = await this.deps.requestUploadUrl({
          kind: "question",
          questionId: task.questionId,
          runtimeKey: task.runtimeKey,
          attempt: task.attempt,
          size: task.blob.size,
          contentType: task.blob.type || "video/webm",
        });
        await this.deps.putBlob(signedUrl, task.blob);
        return path;
      })();
      const audioPathP = (async (): Promise<string | undefined> => {
        try {
          const wav = await this.deps.toWav(task.blob);
          const { signedUrl, path } = await this.deps.requestUploadUrl({
            kind: "question",
            questionId: task.questionId,
            runtimeKey: task.runtimeKey,
            attempt: task.attempt,
            size: wav.size,
            contentType: "audio/wav",
          });
          await this.deps.putBlob(signedUrl, wav);
          return path;
        } catch {
          return undefined;
        }
      })();
      const [videoPath, audioPath] = await Promise.all([videoPathP, audioPathP]);

      if (task.stale) {
        // 已有更新錄製版本頂替：上傳完成但唔提交，避免舊版本覆蓋新版本
        await this.discard(task);
        return;
      }
      await this.deps.postAnswer({
        questionId: task.questionId,
        runtimeKey: task.runtimeKey,
        videoPath,
        audioPath,
        attempt: task.attempt,
      });
      await this.discard(task);
    } catch (e) {
      if (task.stale) {
        await this.discard(task);
        return;
      }
      const status = e instanceof HttpError ? e.status : 0;
      if (status === 409) {
        // 面試已提交 / 狀態衝突：作答已無處可去，丟棄
        await this.discard(task);
        return;
      }
      const permanent = status === 422 || (status >= 400 && status < 500);
      if (!permanent && task.retries < (this.deps.maxRetries ?? 3)) {
        task.retries += 1;
        task.status = "queued";
        this.emit();
        await sleep(this.deps.backoffMs?.(task.retries) ?? 1000 * 3 ** (task.retries - 1));
        return;
      }
      task.status = "error";
      task.blank = status === 422;
      // 空白題要重錄，blob 冇用；網絡錯誤保留 IDB 行，刷新後可自動重試
      if (task.blank) void this.deps.store?.remove(this.token, task.runtimeKey).catch(() => {});
      this.emit();
    }
  }

  /** 任務終態移除（完成 / 被頂替 / 面試已提交） */
  private async discard(task: Task): Promise<void> {
    this.tasks = this.tasks.filter((t) => t !== task);
    void this.deps.store?.remove(this.token, task.runtimeKey).catch(() => {});
    this.emit();
  }
}

/** 瀏覽器 IndexedDB 實現（無依賴；IDB 唔可用時返回 null，隊列退化为內存模式） */
export function createIdbTaskStore(): TaskStore | null {
  if (typeof indexedDB === "undefined") return null;
  const DB_NAME = "nexuslink-interview";
  const STORE = "pending-answers";

  const open = (): Promise<IDBDatabase> =>
    new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: ["token", "runtimeKey"] });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });

  const run = <T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> =>
    open().then(
      (db) =>
        new Promise<T>((resolve, reject) => {
          const tx = db.transaction(STORE, mode);
          const req = fn(tx.objectStore(STORE));
          req.onsuccess = () => {
            db.close();
            resolve(req.result);
          };
          req.onerror = () => {
            db.close();
            reject(req.error);
          };
        })
    );

  return {
    put: (task) => run("readwrite", (s) => s.put(task)).then(() => {}),
    remove: (token, runtimeKey) => run("readwrite", (s) => s.delete([token, runtimeKey])).then(() => {}),
    all: (token) =>
      run("readonly", (s) => s.getAll()).then((rows) =>
        (rows as StoredTask[]).filter((r) => r.token === token)
      ),
  };
}
