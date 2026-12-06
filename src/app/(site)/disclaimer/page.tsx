import type { Metadata } from "next";
import LegalDoc from "@/components/legal/LegalDoc";

export const metadata: Metadata = {
  title: "免責聲明｜傭易做 NexusLink",
  description:
    "傭易做免責聲明：外傭個人行為免責、醫療體檢免責，以及 AI 視像面試與 CV 測評報告僅供參考之聲明。",
};

export default function DisclaimerPage() {
  return <LegalDoc doc="disclaimer" />;
}
