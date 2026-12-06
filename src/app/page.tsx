import type { Metadata } from "next";
import HeroSection from "@/components/home/HeroSection";
import ServicesSection from "@/components/home/ServicesSection";
import RulesSection from "@/components/home/RulesSection";
import ProcessSection from "@/components/home/ProcessSection";
import InterviewSection from "@/components/home/InterviewSection";
import FAQSection from "@/components/home/FAQSection";
import AboutSection from "@/components/home/AboutSection";
import CTASection from "@/components/home/CTASection";
import SiteHeader from "@/components/brand/SiteHeader";
import SiteFooter from "@/components/brand/SiteFooter";

export const metadata: Metadata = {
  title: "傭易做 NexusLink｜香港持牌僱傭中心一站式外傭後勤支援平台",
  description:
    "專為香港持牌僱傭中心打造的一站式外傭後勤支援與 AI 視像面試平台。從機場接送、陪同驗身、短期住宿到上門培訓，網上 30 秒預約、專人實時跟進。純 B2B 機構專用，恕不接受個人僱主。",
};

export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <main>
        <HeroSection />
        <ServicesSection />
        <RulesSection />
        <InterviewSection />
        <ProcessSection />
        <FAQSection />
        <AboutSection />
        <CTASection />
      </main>
      <SiteFooter />
    </>
  );
}
