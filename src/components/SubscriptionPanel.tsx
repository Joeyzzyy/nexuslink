"use client";

import { useCallback, useEffect, useState } from "react";
import { Check } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { useLanguage } from "@/lib/i18n";
import { INTERVIEW_PLANS } from "@/lib/interview/plans";

interface SubscriptionInfo {
  id: string;
  plan: "basic" | "advanced";
  status: "active" | "canceling" | "canceled";
  currentPeriodEnd: string;
  createdAt: string;
}

const PLAN_KEYS = ["basic", "advanced"] as const;
const DATE_TIME_FORMATTER = new Intl.DateTimeFormat("zh-HK", {
  timeZone: "Asia/Hong_Kong",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

function formatDateTime(value: string) {
  return DATE_TIME_FORMATTER.format(new Date(value));
}

/** AI 面試訂閱面板：無訂閱顯示方案卡片，有訂閱顯示狀態 + 升級/取消 */
export default function SubscriptionPanel({ onChanged }: { onChanged?: () => void }) {
  const { t } = useLanguage();
  const ts = t.workspace.subscription;
  const [sub, setSub] = useState<SubscriptionInfo | null>(null);
  const [history, setHistory] = useState<SubscriptionInfo[]>([]);
  const [loadedAt, setLoadedAt] = useState(0);
  const [active, setActive] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [flash, setFlash] = useState<"success" | "cancelled" | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/subscription", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setSub(data.subscription || null);
        setHistory(Array.isArray(data.subscriptions) ? data.subscriptions : []);
        setLoadedAt(Date.now());
        setActive(Boolean(data.active));
      }
    } catch {
      /* 忽略 */
    } finally {
      setLoading(false);
    }
  }, []);

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    void load();
    // Stripe 訂閱付款回跳提示
    const params = new URLSearchParams(window.location.search);
    const q = params.get("sub");
    if (q === "success" || q === "cancelled") {
      setFlash(q);
      window.history.replaceState(null, "", window.location.pathname + (window.location.search.replace(/[?&]sub=(success|cancelled)/, "").replace("?&", "?")));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  const subscribe = async (plan: "basic" | "advanced") => {
    setBusy(`sub-${plan}`);
    setError("");
    try {
      const res = await fetch("/api/subscription/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || ts.error);
        return;
      }
      window.location.assign(data.url); // 跳轉 Stripe 付款頁
    } catch {
      setError(ts.error);
    } finally {
      setBusy(null);
    }
  };

  const cancel = async () => {
    if (!window.confirm(ts.cancelConfirm)) return;
    setBusy("cancel");
    setError("");
    try {
      const res = await fetch("/api/subscription", { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || ts.error);
        return;
      }
      await load();
      onChanged?.();
    } catch {
      setError(ts.error);
    } finally {
      setBusy(null);
    }
  };

  if (loading) {
    return <p className="rounded-2xl border border-black/[0.06] bg-white px-5 py-8 text-center text-[13px] text-[#8b95ad]">{ts.loading}</p>;
  }

  const currentExpired = sub ? new Date(sub.currentPeriodEnd).getTime() <= loadedAt : false;
  const currentActive = Boolean(sub && active && !currentExpired);
  const currentCanceling = Boolean(sub?.status === "canceling" && !currentExpired);
  const currentStatusLabel = sub?.status === "canceled"
    ? ts.statusCanceled
    : currentExpired
      ? ts.statusExpired
      : currentCanceling
        ? ts.statusCanceling
        : ts.statusActive;

  return (
    <div>
      {flash && (
        <p
          className={`mb-5 rounded-xl px-4 py-3 text-[13px] font-semibold ${
            flash === "success" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-600"
          }`}
        >
          {flash === "success" ? ts.successFlash : ts.cancelledFlash}
        </p>
      )}
      {error && (
        <p className="mb-5 rounded-xl bg-red-50 px-4 py-3 text-[13px] font-semibold text-red-600">{error}</p>
      )}

      {/* 當前訂閱狀態 */}
      {sub && (
        <div className={`mb-6 rounded-2xl border px-5 py-4 ${currentActive ? "border-[#35a07a]/30 bg-gradient-to-r from-[#e9f5f0] to-white" : "border-black/[0.08] bg-black/[0.025]"}`}>
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <p className="text-[11px] font-semibold text-[#8b95ad]">{ts.currentPlan}</p>
              <strong className="mt-1 block text-[15px] text-[#161b2e]">
                {sub.plan === "advanced" ? ts.advancedName : ts.basicName}
              </strong>
            </div>
            <Badge variant={currentActive ? "green" : currentCanceling ? "amber" : "gray"}>{currentStatusLabel}</Badge>
            {currentActive && sub.status === "active" && (
              <Button variant="outline" size="sm" className="ml-auto" loading={busy === "cancel"} onClick={() => void cancel()}>
                {ts.cancel}
              </Button>
            )}
          </div>
          <p className="mt-3 text-[13px] leading-[1.7] text-[#3d4763]">
            {currentActive ? ts.renewAt(formatDateTime(sub.currentPeriodEnd)) : `${ts.periodEnd}：${formatDateTime(sub.currentPeriodEnd)}`}
            {currentCanceling ? `（${ts.canceling}）` : ""}
          </p>
        </div>
      )}

      <p className="mb-5 max-w-[720px] text-[13px] leading-[1.85] text-[#5d6b85]">{ts.subtitle}</p>

      {/* 方案卡片 */}
      <div className="grid gap-4 sm:grid-cols-2">
        {PLAN_KEYS.map((key) => {
          const isCurrent = sub && active && sub.plan === key;
          const isDowngrade = sub && active && sub.plan === "advanced" && key === "basic";
          const features = key === "advanced" ? ts.advancedFeatures : ts.basicFeatures;
          return (
            <div
              key={key}
              className={`flex flex-col rounded-2xl border p-6 ${
                isCurrent ? "border-[#35a07a]/40 bg-gradient-to-b from-[#e9f5f0]/70 to-white" : "border-[#e6e9f2] bg-white"
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <strong className="text-[16px] text-[#161b2e]">
                  {key === "advanced" ? ts.advancedName : ts.basicName}
                </strong>
                <span className="text-[12px] font-semibold text-[#8b95ad]">
                  {key === "advanced" ? ts.advancedTagline : ts.basicTagline}
                </span>
              </div>
              <p className="mt-2 text-[22px] font-extrabold text-[#2a8163]">
                港幣 {INTERVIEW_PLANS[key].priceHkd} 元
                <span className="ml-1 text-[13px] font-semibold text-[#8b95ad]">{ts.perMonth}</span>
              </p>
              <ul className="mt-4 flex flex-col gap-2">
                {features.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-[13px] leading-[1.7] text-[#5d6b85]">
                    <Check size={14} className="mt-1 shrink-0 text-[#35a07a]" aria-hidden="true" />
                    {f}
                  </li>
                ))}
              </ul>
              <div className="mt-auto pt-5">
                {isCurrent ? (
                  <span className="block rounded-xl bg-black/[0.04] py-2.5 text-center text-[13px] font-bold text-[#8b95ad]">
                    {ts.current}
                  </span>
                ) : (
                  <Button
                    className="w-full"
                    variant={key === "advanced" ? "primary" : "outline"}
                    loading={busy === `sub-${key}`}
                    disabled={Boolean(isDowngrade)}
                    onClick={() => void subscribe(key)}
                  >
                    {sub && active ? ts.upgrade : ts.subscribe}
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      {sub && active && sub.plan === "basic" && (
        <p className="mt-4 text-[12.5px] text-[#8b95ad]">{ts.basicOnlyHint}</p>
      )}

      <section className="mt-8 border-t border-black/[0.06] pt-6" aria-labelledby="subscription-history-title">
        <h3 id="subscription-history-title" className="text-[16px] font-bold text-[#161b2e]">
          {ts.historyTitle}
        </h3>
        {history.length === 0 ? (
          <p className="mt-4 rounded-xl bg-black/[0.025] px-4 py-5 text-center text-[13px] text-[#8b95ad]">
            {ts.historyEmpty}
          </p>
        ) : (
          <div className="mt-4 divide-y divide-black/[0.06] overflow-hidden rounded-2xl border border-black/[0.06] bg-white">
            {history.map((record) => {
              const expired = new Date(record.currentPeriodEnd).getTime() <= loadedAt;
              const isActive = record.status === "active" && !expired;
              const isCanceling = record.status === "canceling" && !expired;
              const statusLabel = record.status === "canceled"
                ? ts.statusCanceled
                : expired
                  ? ts.statusExpired
                  : isCanceling
                    ? ts.statusCanceling
                    : ts.statusActive;
              return (
                <div key={record.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <strong className="text-[14px] text-[#161b2e]">
                        {record.plan === "advanced" ? ts.advancedName : ts.basicName}
                      </strong>
                      <Badge variant={isActive ? "green" : isCanceling ? "amber" : "gray"}>{statusLabel}</Badge>
                    </div>
                    <p className="mt-1.5 text-[12px] text-[#8b95ad]">
                      {ts.subscribedAt}：{formatDateTime(record.createdAt)}
                    </p>
                  </div>
                  <div className="sm:text-right">
                    <p className="text-[11px] font-semibold text-[#8b95ad]">{ts.periodEnd}</p>
                    <p className="mt-1 text-[13px] font-medium text-[#3d4763]">{formatDateTime(record.currentPeriodEnd)}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
