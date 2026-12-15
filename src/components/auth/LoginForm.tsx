"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Mail, ArrowLeft } from "lucide-react";
import { Button, Field, Input } from "@/components/ui";
import { useLanguage } from "@/lib/i18n";
import { apiErrorText } from "@/lib/i18n/api-errors";

/**
 * 登入 / 註冊表單（可嵌入彈窗或頁面）：
 * 電郵驗證碼，首次登入即自動開戶。
 */
export default function LoginForm({
  next,
  onSuccess,
}: {
  /** 登入成功後跳轉（不傳則留在當前頁，僅通知登入態更新） */
  next?: string;
  onSuccess?: () => void;
}) {
  const router = useRouter();
  const { t } = useLanguage();

  const [identifier, setIdentifier] = useState("");
  const [code, setCode] = useState("");
  const [step, setStep] = useState<"input" | "code">("input");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [devCode, setDevCode] = useState("");
  const [countdown, setCountdown] = useState(0);
  const [agreed, setAgreed] = useState(true);

  useEffect(() => {
    if (countdown <= 0) return;
    const t = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [countdown]);

  const sendCode = async () => {
    if (!agreed) {
      setError("請先閱讀並同意《服務使用聲明》");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/auth/send-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel: "email", identifier }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(apiErrorText(data, t) || "發送失敗");
        return;
      }
      setStep("code");
      setCountdown(60);
      if (data.devCode) setDevCode(data.devCode);
    } catch {
      setError("網絡錯誤，請稍後再試");
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    if (!agreed) {
      setError("請先閱讀並同意《服務使用聲明》");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel: "email", identifier, code }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(apiErrorText(data, t) || "驗證失敗");
        return;
      }
      window.dispatchEvent(new Event("nl-auth-changed"));
      onSuccess?.();
      if (next) {
        router.push(next);
        router.refresh();
      }
    } catch {
      setError("網絡錯誤，請稍後再試");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (step === "input") void sendCode();
        else void verify();
      }}
    >
      <Field label="電郵地址" required>
        <Input
          type="email"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          disabled={step === "code"}
          required
          placeholder="請輸入電郵地址"
          icon={<Mail size={15} />}
        />
      </Field>

      {step === "code" && (
        <>
          <Field label="驗證碼" required>
            <Input
              inputMode="numeric"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              required
              autoFocus
              placeholder="6 位數字"
            />
          </Field>
          {devCode && (
            <p className="rounded-xl bg-[#e9f5f0] px-4 py-2.5 text-[12.5px] text-[#2a8163]">
              開發模式：驗證碼為 <strong className="tracking-widest">{devCode}</strong>（未配置發送服務）
            </p>
          )}
        </>
      )}

      <label className="flex cursor-pointer items-start gap-2.5 rounded-xl bg-[#f8f9fc] px-3.5 py-2.5 text-[12px] leading-[1.8] text-[#5d6b85]">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => {
            setAgreed(e.target.checked);
            setError("");
          }}
          className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer accent-[#35a07a]"
        />
        <span>
          本人已閱讀並同意
          <Link href="/declaration" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#2a8163] underline underline-offset-2 hover:text-[#35a07a]">
            《服務使用聲明》
          </Link>
          、
          <Link href="/terms" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#2a8163] underline underline-offset-2 hover:text-[#35a07a]">
            《服務條款》
          </Link>
          及
          <Link href="/privacy" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#2a8163] underline underline-offset-2 hover:text-[#35a07a]">
            《私隱政策》
          </Link>
          。
        </span>
      </label>

      {error && <p className="text-[13px] font-medium text-red-600">{error}</p>}

      <Button type="submit" size="lg" loading={busy} disabled={!agreed} className="w-full">
        {step === "input" ? "發送驗證碼" : "登入"}
      </Button>

      {step === "code" && (
        <div className="flex items-center justify-between text-[12.5px]">
          <button
            type="button"
            onClick={() => {
              setStep("input");
              setCode("");
              setDevCode("");
              setError("");
            }}
            className="inline-flex cursor-pointer items-center gap-1 font-semibold text-[#5d6b85] hover:text-[#161b2e]"
          >
            <ArrowLeft size={13} aria-hidden="true" />
            換一個電郵
          </button>
          <button
            type="button"
            disabled={countdown > 0 || busy || !agreed}
            onClick={() => void sendCode()}
            className="cursor-pointer font-semibold text-[#35a07a] disabled:cursor-not-allowed disabled:text-[#8b95ad]"
          >
            {countdown > 0 ? `${countdown} 秒後可重發` : "重新發送"}
          </button>
        </div>
      )}
    </form>
  );
}
