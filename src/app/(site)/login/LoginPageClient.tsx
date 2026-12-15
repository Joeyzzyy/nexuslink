"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import LoginForm from "@/components/auth/LoginForm";

/** 獨立登入頁（與彈窗共用同一套表單；主要作為深鏈回退） */
export default function LoginPageClient() {
  const params = useSearchParams();
  const next = params.get("next") || "/booking";
  return (
    <div className="flex flex-1 items-center justify-center bg-[#f8f9fc] px-6 py-16 sm:py-24">
      <div className="w-full max-w-[440px]">
        {/* B2B 機構專用提示 */}
        <div className="mb-5 flex items-start gap-3 rounded-2xl border border-[#f0e2c0] bg-[#fdf8ec] p-4">
          <ShieldAlert size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-[#b8860b]" />
          <p className="text-[12.5px] leading-[1.8] text-[#7a6420]">
            <strong>機構專用提示：</strong>本平台僅限<strong>香港持牌僱傭中心</strong>使用，
            <strong>恕不接受個人僱主註冊</strong>。首次開戶後需上傳有效《職業介紹所牌照》作資格核實。
            使用本平台即表示你已閱讀並同意
            <Link href="/declaration" className="font-bold text-[#2a8163] underline underline-offset-2 hover:text-[#35a07a]">
              《服務使用聲明》
            </Link>
            、
            <Link href="/terms" className="font-bold text-[#2a8163] underline underline-offset-2 hover:text-[#35a07a]">
              《服務條款》
            </Link>
            及
            <Link href="/privacy" className="font-bold text-[#2a8163] underline underline-offset-2 hover:text-[#35a07a]">
              《私隱政策》
            </Link>
            。
          </p>
        </div>

        <div className="card w-full p-8 sm:p-10">
          <h1 className="text-[20px] font-bold text-[#161b2e]">登入 / 註冊</h1>
          <p className="mt-2 mb-6 text-[13px] leading-[1.8] text-[#5d6b85]">
            選擇一種方式取得 6 位驗證碼，首次登入即自動建立賬戶。
          </p>
          <LoginForm next={next} />
        </div>
      </div>
    </div>
  );
}
