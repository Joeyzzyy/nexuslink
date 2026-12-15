import type { Metadata } from "next";
import LegalDoc from "@/components/legal/LegalDoc";

export const metadata: Metadata = {
  title: "免責聲明｜傭易做",
  description:
    "傭易做免責聲明：外傭個人行為免責、醫療體檢免責，以及人工智能視像面試與履歷測評報告僅供參考之聲明。",
};

export default function DisclaimerPage() {
  return <LegalDoc doc="disclaimer" />;
}
