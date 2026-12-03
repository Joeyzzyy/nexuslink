"use client";

import Image from "next/image";
import SectionHeader from "@/components/brand/SectionHeader";
import Reveal from "@/components/brand/Reveal";
import { useLanguage } from "@/lib/i18n";

/** 服務流程：四步預約圖解 */
export default function ProcessSection() {
  const { t } = useLanguage();

  return (
    <section id="process" className="bg-[#f8f9fc] px-6 py-20 sm:px-10 sm:py-28">
      <div className="mx-auto max-w-[1100px]">
        <SectionHeader
          eyebrow={t.process.eyebrow}
          title={t.process.title}
          subtitle={t.process.subtitle}
        />

        <Reveal delay={0.05}>
          <div className="overflow-hidden rounded-3xl border border-[#eee5cf] bg-[#fffaf0] p-2 shadow-[0_12px_36px_rgba(70,58,25,0.08)] sm:p-4">
            <Image
              src="/assets/四部完成预约.webp"
              alt="四步完成預約：註冊或登入、購買套票、提交預約、專人確認跟進"
              width={1600}
              height={893}
              sizes="(min-width: 1152px) 1068px, calc(100vw - 64px)"
              className="h-auto w-full rounded-2xl"
            />
          </div>
        </Reveal>
      </div>
    </section>
  );
}
