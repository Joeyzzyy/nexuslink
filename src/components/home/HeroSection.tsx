"use client";

import { ArrowRight, Ticket, ClipboardCheck, ShieldCheck, MessagesSquare } from "lucide-react";
import AuthGatedLink from "@/components/auth/AuthGatedLink";
import { useLanguage } from "@/lib/i18n";

const HIGHLIGHT_ICONS = [Ticket, ClipboardCheck, ShieldCheck, MessagesSquare] as const;

export default function HeroSection() {
  const { t } = useLanguage();

  return (
    <section className="relative overflow-hidden bg-gradient-to-b from-white via-[#f8fafc]/70 to-[#f8fafc] px-6 pb-16 pt-28 sm:px-10 sm:pb-24 sm:pt-36">
      <div className="mx-auto w-full max-w-[1200px]">
        <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-8">
          <div className="text-left lg:col-span-7">
            <p className="hero-in inline-flex items-center gap-2 rounded-full border border-[#99f6e4] bg-[#f0fdfa] px-3.5 py-1.5 text-xs font-semibold text-[#0f766e] sm:text-sm">
              <span className="h-2 w-2 animate-pulse rounded-full bg-[#0d9488]" />
              {t.hero.badge}
            </p>

            <h1
              className="hero-in mt-6 text-[#0f172a]"
              style={{
                fontSize: "clamp(32px, 4.5vw, 52px)",
                fontWeight: 700,
                letterSpacing: "-0.025em",
                lineHeight: 1.2,
                animationDelay: "0.12s",
              }}
            >
              {t.hero.title1}
              <span className="mt-1 block bg-gradient-to-r from-[#1e3a8a] to-[#0d9488] bg-clip-text text-transparent">
                {t.hero.title2}
              </span>
            </h1>

            <p
              className="hero-in mt-5 max-w-2xl text-base leading-[1.85] text-[#475569] sm:text-lg"
              style={{ animationDelay: "0.22s" }}
            >
              {t.hero.subtitle}
            </p>

            <div className="hero-in mt-8 flex flex-wrap items-center gap-3.5" style={{ animationDelay: "0.32s" }}>
              <AuthGatedLink
                href="/booking"
                className="btn-primary inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0d9488] px-6 py-3.5 text-base font-semibold text-white shadow-[0_8px_20px_rgba(13,148,136,0.2)] hover:bg-[#0f766e] sm:w-auto"
              >
                {t.hero.ctaBook}
                <ArrowRight size={19} aria-hidden="true" />
              </AuthGatedLink>
              <a
                href="#services"
                className="inline-flex w-full items-center justify-center rounded-xl border border-[#e2e8f0] bg-white px-6 py-3.5 text-center text-base font-semibold text-[#0f172a] shadow-sm transition-colors hover:bg-[#f1f5f9] sm:w-auto"
              >
                {t.hero.ctaServices}
              </a>
            </div>
          </div>

          <div className="hero-in lg:col-span-5" style={{ animationDelay: "0.2s" }}>
            <div className="relative rounded-3xl border border-[#f1f5f9] bg-white p-6 shadow-[0_20px_45px_rgba(148,163,184,0.2)] sm:p-8">
              <svg viewBox="0 0 420 320" className="h-auto w-full" fill="none" aria-hidden="true">
                <circle cx="210" cy="160" r="130" fill="#F0FDFA" />
                <circle cx="210" cy="160" r="95" stroke="#CCFBF1" strokeWidth="2" strokeDasharray="6 6" />
                <path d="M95 95C150 95 165 160 210 160" stroke="#0D9488" strokeWidth="3" strokeLinecap="round" />
                <path d="M95 225C150 225 165 160 210 160" stroke="#1E3A8A" strokeWidth="3" strokeLinecap="round" />
                <path d="M210 160C260 160 275 110 325 110" stroke="#0D9488" strokeWidth="3" strokeLinecap="round" />
                <path d="M210 160C260 160 275 215 325 215" stroke="#1E3A8A" strokeWidth="3" strokeLinecap="round" />
                <rect x="165" y="120" width="90" height="80" rx="18" fill="#0F172A" />
                <circle cx="210" cy="150" r="14" fill="#14B8A6" />
                <path d="M204 150L208 154L217 145" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                <rect x="183" y="174" width="54" height="8" rx="4" fill="#334155" />
                <rect x="193" y="186" width="34" height="5" rx="2.5" fill="#14B8A6" />
                <rect x="35" y="60" width="75" height="65" rx="14" fill="white" stroke="#E2E8F0" strokeWidth="2" />
                <circle cx="72" cy="84" r="12" fill="#CCFBF1" />
                <path d="M67 84H77M72 79V89" stroke="#0D9488" strokeWidth="2" strokeLinecap="round" />
                <rect x="50" y="104" width="45" height="7" rx="3.5" fill="#0F172A" />
                <rect x="35" y="195" width="75" height="65" rx="14" fill="white" stroke="#E2E8F0" strokeWidth="2" />
                <circle cx="72" cy="219" r="12" fill="#DBEAFE" />
                <path d="M68 219L71 222L77 216" stroke="#1E3A8A" strokeWidth="2" strokeLinecap="round" />
                <rect x="50" y="239" width="45" height="7" rx="3.5" fill="#0F172A" />
                <rect x="310" y="75" width="75" height="65" rx="14" fill="white" stroke="#E2E8F0" strokeWidth="2" />
                <rect x="333" y="88" width="28" height="20" rx="4" fill="#0D9488" />
                <path d="M344 94L351 98L344 102Z" fill="white" />
                <rect x="325" y="118" width="45" height="7" rx="3.5" fill="#0F172A" />
                <rect x="310" y="185" width="75" height="65" rx="14" fill="white" stroke="#E2E8F0" strokeWidth="2" />
                <circle cx="347" cy="209" r="12" fill="#DCFCE7" />
                <path d="M342 209L346 213L353 205" stroke="#16A34A" strokeWidth="2" strokeLinecap="round" />
                <rect x="325" y="229" width="45" height="7" rx="3.5" fill="#0F172A" />
              </svg>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e2e8f0] bg-[#f8fafc] px-4 py-2.5 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-[#475569]">
                  <span className="h-2 w-2 rounded-full bg-[#10b981]" />
                  {t.hero.syncStatus}
                </span>
                <span className="font-semibold text-[#0f172a]">{t.hero.syncFlow}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-14 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {t.hero.highlights.map((item, index) => {
            const Icon = HIGHLIGHT_ICONS[index];
            return (
              <div
                key={item.title}
                className="hero-in rounded-2xl border border-[#e2e8f0] bg-white p-5 shadow-sm transition-shadow hover:shadow-md"
                style={{ animationDelay: `${0.38 + index * 0.06}s` }}
              >
                <span className={`mb-3.5 inline-flex h-10 w-10 items-center justify-center rounded-xl ${index % 2 === 0 ? "bg-[#f0fdfa] text-[#0d9488]" : "bg-[#eff6ff] text-[#1e3a8a]"}`}>
                  <Icon size={20} aria-hidden="true" />
                </span>
                <h2 className="text-base font-bold text-[#0f172a]">{item.title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-[#64748b]">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
