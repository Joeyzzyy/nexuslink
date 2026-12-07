"use client";

import { useEffect, useState } from "react";

/** 錄製秒錶：自含 1s interval，避免上層整棵組件樹每秒重渲染。 */
export default function RecTimer({ active }: { active: boolean }) {
  const [sec, setSec] = useState(0);
  // 錄製停止時歸零：render 期按狀態調整（React 官方推薦嘅派生重置模式，唔使 effect）
  const [wasActive, setWasActive] = useState(false);
  if (active !== wasActive) {
    setWasActive(active);
    if (!active) setSec(0);
  }

  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => setSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [active]);

  return <>{sec}s</>;
}
