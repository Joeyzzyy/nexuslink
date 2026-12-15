import { describe, expect, it } from "vitest";
import {
  ATTESTATION_DECLARATION_VERSION,
  attestationPath,
  buildStoredAttestation,
  parseAttestationInput,
} from "./attestation";
import { restoreFlowState } from "./flow";

describe("interview attestation", () => {
  const id = "11111111-2222-3333-4444-555555555555";

  it("builds storage paths under the interview's attestation folder", () => {
    expect(attestationPath(id, "signature", "png")).toBe(`attestation/${id}/signature.png`);
    expect(attestationPath(id, "selfie", "jpg")).toBe(`attestation/${id}/selfie.jpg`);
  });

  it("accepts a complete declaration with matching paths", () => {
    const parsed = parseAttestationInput(
      {
        signaturePath: attestationPath(id, "signature", "png"),
        selfiePath: attestationPath(id, "selfie", "jpg"),
        declarationAccepted: true,
        lang: "yue",
      },
      id
    );
    expect(parsed).toEqual({
      signaturePath: `attestation/${id}/signature.png`,
      selfiePath: `attestation/${id}/selfie.jpg`,
      declarationAccepted: true,
      lang: "yue",
    });
  });

  it("rejects missing declaration, wrong interview, swapped keys and duplicate paths", () => {
    const signaturePath = attestationPath(id, "signature", "png");
    const selfiePath = attestationPath(id, "selfie", "jpg");
    expect(parseAttestationInput({ signaturePath, selfiePath, declarationAccepted: false }, id)).toBeNull();
    expect(parseAttestationInput({ signaturePath, selfiePath }, id)).toBeNull();
    expect(parseAttestationInput({
      signaturePath: attestationPath("other", "signature", "png"),
      selfiePath,
      declarationAccepted: true,
    }, id)).toBeNull();
    expect(parseAttestationInput({
      signaturePath: selfiePath,
      selfiePath: signaturePath,
      declarationAccepted: true,
    }, id)).toBeNull();
    expect(parseAttestationInput({
      signaturePath,
      selfiePath: signaturePath,
      declarationAccepted: true,
    }, id)).toBeNull();
  });

  it("stores a server-timestamped attestation record", () => {
    const record = buildStoredAttestation({
      signaturePath: attestationPath(id, "signature", "png"),
      selfiePath: attestationPath(id, "selfie", "jpg"),
      declarationAccepted: true,
      lang: "yue",
    }, new Date("2026-12-15T10:00:00.000Z"));
    expect(record).toEqual({
      signaturePath: `attestation/${id}/signature.png`,
      selfiePath: `attestation/${id}/selfie.jpg`,
      declarationAccepted: true,
      declarationVersion: ATTESTATION_DECLARATION_VERSION,
      acceptedAt: "2026-12-15T10:00:00.000Z",
      lang: "yue",
    });
  });

  it("restores the attestation flow step for resumable interviews", () => {
    expect(restoreFlowState({ step: "attestation", currentIndex: 10 }).step).toBe("attestation");
  });
});
