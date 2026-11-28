const DEVICE_LABEL_KEY = "noble.auditDeviceLabel";
export const DEVICE_LABEL_LIMIT = 60;

export function readAuditDeviceLabel(): string {
  if (typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(DEVICE_LABEL_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveAuditDeviceLabel(value: string): void {
  const label = value.trim();
  if (label.length > DEVICE_LABEL_LIMIT || /[\p{Cc}\p{Cf}\p{Cs}\uFFFD]/u.test(label)) {
    throw new Error("Use up to 60 characters without hidden or control characters.");
  }
  if (label) window.localStorage.setItem(DEVICE_LABEL_KEY, label);
  else window.localStorage.removeItem(DEVICE_LABEL_KEY);
}
