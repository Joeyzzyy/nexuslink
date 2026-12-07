import { describe, expect, it } from "vitest";
import {
  AnswerQueue,
  HttpError,
  type AnswerQueueDeps,
  type StoredTask,
  type TaskStore,
} from "./answer-queue";

/** 可控假依賴：putBlob / postAnswer 可手動阻塞或失敗 */
function makeDeps(overrides: Partial<AnswerQueueDeps> = {}) {
  const calls = {
    uploadUrls: [] as { runtimeKey: string; contentType: string }[],
    puts: [] as string[],
    posts: [] as { runtimeKey: string; videoPath: string; audioPath?: string }[],
  };
  const deps: AnswerQueueDeps = {
    requestUploadUrl: async (args) => {
      calls.uploadUrls.push({ runtimeKey: args.runtimeKey, contentType: args.contentType });
      return {
        signedUrl: `https://upload.test/${args.runtimeKey}/${args.contentType}`,
        path: `videos/iv1/q/${args.runtimeKey}-a${args.attempt}.${args.contentType.includes("wav") ? "wav" : "webm"}`,
      };
    },
    putBlob: async (url) => {
      calls.puts.push(url);
    },
    postAnswer: async (body) => {
      calls.posts.push({ runtimeKey: body.runtimeKey, videoPath: body.videoPath, audioPath: body.audioPath });
    },
    toWav: async () => new Blob(["wav"], { type: "audio/wav" }),
    backoffMs: () => 0,
    ...overrides,
  };
  return { deps, calls };
}

const payload = (runtimeKey: string): { questionId: string; runtimeKey: string; attempt: number; blob: Blob } => ({
  questionId: `q-${runtimeKey}`,
  runtimeKey,
  attempt: 1,
  blob: new Blob(["video-bytes"], { type: "video/webm" }),
});

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("AnswerQueue", () => {
  it("processes enqueued answers: uploads video + wav in parallel, then posts", async () => {
    const { deps, calls } = makeDeps();
    const q = new AnswerQueue("tok1", deps);
    q.enqueue(payload("rk1"));
    await q.waitForDrain();

    expect(calls.posts).toHaveLength(1);
    expect(calls.posts[0].runtimeKey).toBe("rk1");
    expect(calls.posts[0].videoPath).toContain("rk1");
    expect(calls.posts[0].audioPath).toContain(".wav");
    // 影片 + 音頻各一次簽名 + 上傳
    const types = calls.uploadUrls.map((u) => u.contentType);
    expect(types).toContain("video/webm");
    expect(types).toContain("audio/wav");
    expect(q.snapshot().active).toBe(0);
    expect(q.hasUnresolved()).toBe(false);
  });

  it("still posts when wav conversion fails (server falls back to video)", async () => {
    const { deps, calls } = makeDeps({
      toWav: async () => {
        throw new Error("decode failed");
      },
    });
    const q = new AnswerQueue("tok1", deps);
    q.enqueue(payload("rk1"));
    await q.waitForDrain();

    expect(calls.posts).toHaveLength(1);
    expect(calls.posts[0].audioPath).toBeUndefined();
    expect(q.hasUnresolved()).toBe(false);
  });

  it("supersedes an in-flight task when the same question is re-recorded", async () => {
    let blocked = true;
    const resolvers: (() => void)[] = [];
    const { deps, calls } = makeDeps({
      putBlob: async (url) => {
        // 只阻塞第一次影片上傳；第二次（重新錄製版本）直接放行
        if (blocked && url.includes("/video")) {
          blocked = false;
          await new Promise<void>((r) => {
            resolvers.push(r);
          });
        }
      },
    });
    const q = new AnswerQueue("tok1", deps);
    q.enqueue(payload("rk1"));
    await tick(); // pump 開始處理 rk1（阻塞喺 putBlob）
    q.enqueue(payload("rk1")); // 重新錄製：舊任務應被作廢
    resolvers[0]?.();
    await q.waitForDrain();

    // 只有新版本提交，舊版本上傳完成但唔落庫
    expect(calls.posts).toHaveLength(1);
    expect(q.snapshot().active).toBe(0);
  });

  it("retries transient failures with backoff, then succeeds", async () => {
    let attempts = 0;
    const { deps, calls } = makeDeps({
      postAnswer: async (body) => {
        attempts += 1;
        if (attempts < 3) throw new Error("network down");
        calls.posts.push({ runtimeKey: body.runtimeKey, videoPath: body.videoPath, audioPath: body.audioPath });
      },
    });
    // 注意：makeDeps 嘅 postAnswer 已被覆蓋，呢度直接用自訂實現
    const q = new AnswerQueue("tok1", deps);
    q.enqueue(payload("rk1"));
    await q.waitForDrain();

    expect(attempts).toBe(3);
    expect(calls.posts).toHaveLength(1);
    expect(q.hasUnresolved()).toBe(false);
  });

  it("marks 422 as blank error without retrying", async () => {
    let attempts = 0;
    const { deps } = makeDeps({
      postAnswer: async () => {
        attempts += 1;
        throw new HttpError(422, "未能識別到有效回答");
      },
    });
    const q = new AnswerQueue("tok1", deps);
    q.enqueue(payload("rk1"));
    await q.waitForDrain();

    expect(attempts).toBe(1);
    expect(q.hasUnresolved()).toBe(true);
    expect(q.snapshot().errors).toEqual([{ runtimeKey: "rk1", questionId: "q-rk1", blank: true }]);
  });

  it("drops tasks when the interview was already submitted (409)", async () => {
    const { deps } = makeDeps({
      postAnswer: async () => {
        throw new HttpError(409, "面試已提交");
      },
    });
    const q = new AnswerQueue("tok1", deps);
    q.enqueue(payload("rk1"));
    await q.waitForDrain();

    expect(q.snapshot().active).toBe(0);
    expect(q.hasUnresolved()).toBe(false);
  });

  it("re-recording after a blank error replaces the failed task", async () => {
    let fail = true;
    const { deps, calls } = makeDeps({
      postAnswer: async (body) => {
        if (fail) throw new HttpError(422, "blank");
        calls.posts.push({ runtimeKey: body.runtimeKey, videoPath: body.videoPath, audioPath: body.audioPath });
      },
    });
    const q = new AnswerQueue("tok1", deps);
    q.enqueue(payload("rk1"));
    await q.waitForDrain();
    expect(q.hasUnresolved()).toBe(true);

    fail = false;
    q.enqueue(payload("rk1")); // 重錄頂替
    await q.waitForDrain();

    expect(calls.posts).toHaveLength(1);
    expect(q.hasUnresolved()).toBe(false);
    expect(q.snapshot().active).toBe(0);
  });

  it("restores unfinished tasks from the store on init", async () => {
    const rows: StoredTask[] = [
      {
        token: "tok1",
        runtimeKey: "rk9",
        questionId: "q-rk9",
        attempt: 1,
        blob: new Blob(["x"], { type: "video/webm" }),
        createdAt: Date.now(),
      },
    ];
    const store: TaskStore = {
      put: async () => {},
      remove: async () => {},
      all: async (token) => rows.filter((r) => r.token === token),
    };
    const { deps, calls } = makeDeps({ store });
    const q = new AnswerQueue("tok1", deps);
    await q.init();
    await q.waitForDrain();

    expect(calls.posts).toHaveLength(1);
    expect(calls.posts[0].runtimeKey).toBe("rk9");
  });

  it("notifies snapshot changes", async () => {
    const snaps: number[] = [];
    const { deps } = makeDeps({
      onChange: (snap) => snaps.push(snap.active),
    });
    const q = new AnswerQueue("tok1", deps);
    q.enqueue(payload("rk1"));
    await q.waitForDrain();

    expect(snaps).toContain(1);
    expect(snaps[snaps.length - 1]).toBe(0);
  });
});
