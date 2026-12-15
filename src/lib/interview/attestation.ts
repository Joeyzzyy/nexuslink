/**
 * 面試結尾合規聲明（手寫簽名 + 實時自拍 + 自願參與及回答真實聲明）共用常量與校驗。
 * 純函數，供 upload-url / session API 及單元測試共用。
 */

export type AttestationKey = "signature" | "selfie";
export const ATTESTATION_KEYS: AttestationKey[] = ["signature", "selfie"];
/** 聲明版本：日後修訂聲明文案時遞增，方便審計 */
export const ATTESTATION_DECLARATION_VERSION = "2026-12-interview-consent";
/** 簽名 PNG / 自拍 JPG 直傳上限 */
export const MAX_ATTESTATION_SIZE = 5 * 1024 * 1024;

export function attestationPath(
  interviewId: string,
  key: AttestationKey,
  ext: "png" | "jpg"
): string {
  return `attestation/${interviewId}/${key}.${ext}`;
}

const ATTESTATION_PATH_RE = /^attestation\/([A-Za-z0-9_-]+)\/(signature|selfie)\.(png|jpg)$/;

export interface AttestationInput {
  signaturePath: string;
  selfiePath: string;
  declarationAccepted: true;
  lang: string | null;
}

/** 驗證工人端提交的聲明負載：必須有本人簽名、自拍路徑且明確勾選聲明。 */
export function parseAttestationInput(value: unknown, interviewId: string): AttestationInput | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (raw.declarationAccepted !== true) return null;
  const signaturePath = typeof raw.signaturePath === "string" ? raw.signaturePath : "";
  const selfiePath = typeof raw.selfiePath === "string" ? raw.selfiePath : "";
  const sig = ATTESTATION_PATH_RE.exec(signaturePath);
  const self = ATTESTATION_PATH_RE.exec(selfiePath);
  if (!sig || !self) return null;
  if (sig[1] !== interviewId || self[1] !== interviewId) return null;
  if (sig[2] !== "signature" || self[2] !== "selfie") return null;
  if (signaturePath === selfiePath) return null;
  const lang = typeof raw.lang === "string" && /^[a-z]{2,3}$/.test(raw.lang) ? raw.lang : null;
  return { signaturePath, selfiePath, declarationAccepted: true, lang };
}

export interface StoredAttestation {
  signaturePath: string;
  selfiePath: string;
  declarationAccepted: true;
  declarationVersion: string;
  acceptedAt: string;
  lang: string | null;
}

/** 服務端落庫的聲明記錄：時間由服務端生成，不接受客戶端指定。 */
export function buildStoredAttestation(input: AttestationInput, acceptedAt = new Date()): StoredAttestation {
  return {
    signaturePath: input.signaturePath,
    selfiePath: input.selfiePath,
    declarationAccepted: true,
    declarationVersion: ATTESTATION_DECLARATION_VERSION,
    acceptedAt: acceptedAt.toISOString(),
    lang: input.lang,
  };
}
