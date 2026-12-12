import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { readOrderId } from "./order-id.js";
import { ShippingAddressError } from "./shipping-address-error.js";

const invalid = () => new ShippingAddressError(400, "SEPAY_PAYLOAD_INVALID", "Invalid webhook payload.");
export function verifySepaySignature(body, timestamp, signature, secret) {
  if (!/^\d{10}$/.test(timestamp ?? "") || Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > 300) {
    throw new ShippingAddressError(401, "SEPAY_TIMESTAMP_INVALID", "Invalid webhook timestamp.");
  }
  const match = /^sha256=([a-f0-9]{64})$/i.exec(signature ?? "");
  if (!match || !Buffer.isBuffer(body) || !timingSafeEqual(Buffer.from(match[1], "hex"),
    createHmac("sha256", secret).update(timestamp + ".").update(body).digest())) {
    throw new ShippingAddressError(401, "SEPAY_SIGNATURE_INVALID", "Invalid webhook signature.");
  }
}

export function parseSepayTransaction(bytes) {
  try {
    const raw = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const stack = [];
    for (const token of raw.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}\[\]]/gs)) {
      const value = token[0];
      if (value === "{" || value === "[") stack.push(new Set());
      else if (value === "}" || value === "]") stack.pop();
      else if (value.endsWith(":")) {
        const key = JSON.parse(value.slice(0, -1));
        const keys = stack.at(-1);
        if (!keys || keys.has(key)) throw invalid();
        keys.add(key);
      }
    }
    const body = JSON.parse(raw, (key, value, context) => {
      if (key !== "id" && key !== "transferAmount") return value;
      return typeof value === "number" ? readOrderId(context?.source) : null;
    });
    const { id, transferAmount: amount, transactionDate, transferType, content, code, gateway,
      accountNumber: account, subAccount: rawSubAccount, referenceCode = "" } = body ?? {};
    // Keep the legacy fingerprint for deliveries without a virtual account.
    const subAccount = rawSubAccount ?? "";
    if (!id || !amount || !["in", "out"].includes(transferType)
      || !/^[A-Za-z0-9 _-]{1,32}$/.test(typeof gateway === "string" ? gateway : "")
      || !/^[A-Za-z0-9]{1,32}$/.test(typeof account === "string" ? account : "")
      || typeof subAccount !== "string" || !/^[A-Za-z0-9]{0,32}$/.test(subAccount)
      || typeof referenceCode !== "string" || referenceCode.length > 150
      || typeof content !== "string" || content.length > 4096
      || !(code === null || (typeof code === "string" && code.length <= 64))
      || typeof transactionDate !== "string" || !/^[1-9]\d{3}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(transactionDate)) throw invalid();
    const iso = transactionDate.replace(" ", "T");
    const local = new Date(iso + "Z");
    if (!Number.isFinite(+local) || local.toISOString().slice(0, 19) !== iso || +local < Date.UTC(1000, 0, 1, 7)) throw invalid();
    const bankTime = new Date(+local - 7 * 3600000).toISOString().slice(0, 19).replace("T", " ");
    const memoTokens = [...content.matchAll(/[\p{L}\p{N}_]+/gu)].map(match => match[0]);
    const tokens = memoTokens.filter(value => /^EVA[0-9A-F]{20}$/.test(value));
    const memoCode = tokens.length === 1 ? tokens[0] : null;
    const transferCode = memoCode === code ? memoCode : null;
    const digest = createHash("sha256").update(JSON.stringify([
      id, amount, bankTime, transferType, gateway.toUpperCase(), account, subAccount, referenceCode, code, content,
    ])).digest();
    return { id, amount, bankTime, direction: transferType.toUpperCase(), gateway, account, subAccount,
      reference: /^[A-Za-z0-9_.:/-]{1,150}$/.test(referenceCode) ? referenceCode : null,
      transferCode, reviewMemoCode: code === null ? memoCode : null, ambiguousCode: tokens.length > 0, memoTokens, digest };
  } catch {
    throw invalid();
  }
}
