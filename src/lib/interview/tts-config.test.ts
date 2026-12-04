import { describe, expect, it } from "vitest";
import { INTERVIEW_TTS_VOICES } from "./tts";

describe("natural interview voice configuration", () => {
  it("uses calm natural female voices instead of the expressive narrator", () => {
    expect(INTERVIEW_TTS_VOICES.en).toBe("English_CalmWoman");
    expect(INTERVIEW_TTS_VOICES.zh).toBe("Chinese (Mandarin)_Warm_Bestie");
    expect(INTERVIEW_TTS_VOICES.yue).toBe("Cantonese_GentleLady");
    expect(INTERVIEW_TTS_VOICES.id).toBe("Indonesian_GentleGirl");
    expect(INTERVIEW_TTS_VOICES.tl).toBe("English_CalmWoman");
    expect(Object.values(INTERVIEW_TTS_VOICES)).not.toContain("English_expressive_narrator");
  });
});
