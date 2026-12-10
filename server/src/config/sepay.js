import { createHash } from "node:crypto";
import { ShippingAddressError } from "../utils/shipping-address-error.js";

export const bankingUnavailable = () => new ShippingAddressError(
  503, "BANKING_UNAVAILABLE", "Thanh toán chuyển khoản hiện chưa khả dụng.",
);

export function readSepayProfile(env = process.env) {
  const mode = env.SEPAY_MODE;
  const merchant = env.SEPAY_MERCHANT;
  const bank = env.SEPAY_BANK_CODE;
  const bankName = env.SEPAY_BANK_NAME?.trim();
  const account = env.SEPAY_ACCOUNT_NUMBER;
  const beneficiary = env.SEPAY_ACCOUNT_NAME?.trim();
  const memoPrefix = env.SEPAY_MEMO_PREFIX ?? "";
  const gateway = env.SEPAY_WEBHOOK_GATEWAY || undefined;
  if (!["MOCK", "TEST", "LIVE"].includes(mode) || (mode === "MOCK" && env.NODE_ENV !== "test")
      || !/^[A-Z0-9_-]{1,32}$/.test(merchant ?? "") || !/^[A-Za-z0-9]{2,24}$/.test(bank ?? "")
      || !/^[A-Z0-9]{4,32}$/.test(account ?? "") || !/\d/.test(account)
      || !bankName || !beneficiary || [bankName, beneficiary].some(value => value.length > 100 || /[\p{Cc}\p{Cf}]/u.test(value))
      || !/^(?:SEVQR|TKP[A-Z0-9]{1,20})?$/.test(memoPrefix)
      || (gateway && !/^[A-Za-z0-9 _-]{1,32}$/.test(gateway))) return null;

  const environment = mode === "LIVE" ? "LIVE" : "TEST";
  // Any edit to the receiver configuration makes the old profile unavailable, even after restart.
  const version = "v1_" + createHash("sha256")
    .update(JSON.stringify([mode, merchant, bank, bankName, account, beneficiary, memoPrefix, ...(gateway ? [gateway] : [])])).digest("base64url");
  return { mode, environment, merchant, bank, bankName, account, beneficiary, memoPrefix, gateway, version };
}

export function requireSepayCheckout() {
  const profile = process.env.SEPAY_BANKING_ENABLED === "true" && readSepayProfile();
  if (!profile || process.env.GHN_SHIPPING_CHECKOUT_ENABLED !== "true") throw bankingUnavailable();
  return profile;
}
