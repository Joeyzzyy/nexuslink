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

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {t.process.steps.map((step, i) => (
            <Reveal key={step.title} delay={i * 0.06} className="h-full">
              <div className="card flex h-full flex-col gap-2.5 p-6">
                <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#35a07a] text-[15px] font-bold text-white">
                  {i + 1}
                </span>
                <h3 className="text-[16px] font-bold text-[#161b2e]">{step.title}</h3>
                <p className="text-[13px] leading-[1.8] text-[#5d6b85]">{step.desc}</p>
              </div>
            </Reveal>
          ))}
        </div>

        <Reveal delay={0.1}>
          <div className="mt-10 overflow-hidden rounded-3xl border border-[#eee5cf] bg-[#fffaf0] p-2 shadow-[0_12px_36px_rgba(70,58,25,0.08)] sm:p-4">
            <Image
              src="/assets/四部完成预约.webp"
              alt="四步極速落單：驗證碼註冊及核實、購買預付套票、30 秒提交預約、專人執行與匯報"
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
