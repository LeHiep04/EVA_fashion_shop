export type TryOnState = "RESERVED" | "SUBMITTING" | "PROCESSING" | "UNKNOWN" | "STORING" | "SUCCEEDED" | "FAILED" | "STORAGE_FAILED";

export interface TryOnJob {
  id: string;
  state: TryOnState;
  quotaState: "HELD" | "COUNTED" | "RELEASED";
  quotaDay: string;
  createdAt: string;
  updatedAt: string;
  pollAfterMs: number | null;
  errorCode: string | null;
  historyId: string | null;
}

interface QuotaCounter {
  limit: number;
  held: number;
  counted: number;
  remaining: number;
}

export interface TryOnQuota {
  quotaDay: string;
  resetsAt: string;
  customer: QuotaCounter;
  global: QuotaCounter;
  customerBusy: boolean;
  globalBusy: boolean;
  canSubmit: boolean;
  consentVersion?: string;
}

export interface TryOnHistoryItem {
  id: string;
  createdAt: string;
  expiresAt: string;
  imageState: "READY" | "EXPIRED" | "MISSING";
  product: { id: string | null; name: string | null; available: boolean };
  imagePath: string | null;
}

export interface TryOnHistoryPage {
  items: TryOnHistoryItem[];
  nextCursor: string | null;
}

export type TryOnCategory =
  | "auto"
  | "tops"
  | "bottoms"
  | "one-pieces";

export type TryOnGarmentPhotoType =
  | "auto"
  | "flat-lay"
  | "model";

export interface TryOnProduct {
  id: string;
  name: string;
  imageId?: string;
  imageUrl: string | null;
  variantId?: string;
  categoryName?: string;
}

export interface TryOnOptions {
  category: TryOnCategory;
  garmentPhotoType: TryOnGarmentPhotoType;
}
