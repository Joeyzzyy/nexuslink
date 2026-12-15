"use client";

import Link from "next/link";
import { Modal } from "@/components/ui";
import LoginForm from "./LoginForm";

/** 登入 / 註冊彈窗 */
export default function LoginDialog({
  open,
  next,
  onClose,
}: {
  open: boolean;
  next?: string;
  onClose: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title="登入 / 註冊" widthClassName="max-w-[440px]">
      <p className="mb-4 text-[13px] leading-[1.8] text-[#5d6b85]">
        選擇一種方式取得 6 位驗證碼，首次登入即自動建立賬戶。
      </p>
      <p className="mb-5 rounded-xl bg-[#fdf8ec] px-3.5 py-2.5 text-[12px] leading-[1.8] text-[#7a6420]">
        首次登記機構資料及提交審核前，須閱讀並同意
        <Link
          href="/declaration"
          target="_blank"
          rel="noopener noreferrer"
          className="font-bold text-[#2a8163] underline underline-offset-2 hover:text-[#35a07a]"
        >
          《服務使用聲明》
        </Link>
        。
      </p>
      <LoginForm next={next} onSuccess={onClose} />
    </Modal>
  );
}
