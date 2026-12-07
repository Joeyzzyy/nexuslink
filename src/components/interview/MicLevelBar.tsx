"use client";

import { useEffect, useRef, useState } from "react";

/**
 * 咪高峰實時音量條：自含 AudioContext + AnalyserNode rAF，
 * 5% 桶降頻先寫 state、頁面隱藏時跳過分析——唔再觸發上層組件每秒重渲染。
 */
export default function MicLevelBar({
  stream,
  className,
}: {
  stream: MediaStream | null;
  /** 軌道容器 class（預設細條；setup 頁用 block 大條） */
  className?: string;
}) {
  const [level, setLevel] = useState(0);
  const lastRef = useRef(-1);

  useEffect(() => {
    if (!stream) return;
    let closed = false;
    let raf = 0;
    try {
      const w = window as unknown as {
        AudioContext?: typeof AudioContext;
        webkitAudioContext?: typeof AudioContext;
      };
      const Ctor = w.AudioContext || w.webkitAudioContext;
      if (!Ctor) return;
      const ctx = new Ctor();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      src.connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);
      const loop = () => {
        if (closed) return;
        if (!document.hidden) {
          analyser.getByteTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) {
            const v = (buf[i] - 128) / 128;
            sum += v * v;
          }
          const next = Math.min(1, Math.sqrt(sum / buf.length) * 3);
          const bucket = Math.round(next * 20) / 20;
          if (bucket !== lastRef.current) {
            lastRef.current = bucket;
            setLevel(bucket);
          }
        }
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
      return () => {
        closed = true;
        cancelAnimationFrame(raf);
        src.disconnect();
        void ctx.close().catch(() => {});
      };
    } catch {
      /* 音量條失敗唔阻流程 */
    }
  }, [stream]);

  // 無流時歸零顯示（唔喺 effect 同步 setState，避免級聯渲染）
  const shown = stream ? level : 0;

  return (
    <span className={className ?? "inline-block h-1.5 w-20 overflow-hidden rounded-full bg-[#e6e9f2]"}>
      <span
        className={`block h-full rounded-full transition-[width] duration-75 ${
          shown > 0.5 ? "bg-[#35a07a]" : "bg-[#8fd3b8]"
        }`}
        style={{ width: `${Math.round(shown * 100)}%` }}
      />
    </span>
  );
}
