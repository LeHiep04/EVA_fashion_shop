const limits = {
  TRYON_DAILY_CUSTOMER_LIMIT: "3",
  TRYON_DAILY_GLOBAL_LIMIT: "20",
  TRYON_CUSTOMER_CONCURRENCY: "1",
  TRYON_GLOBAL_CONCURRENCY: "2",
  TRYON_RESULT_RETENTION_DAYS: "30",
};

export function readTryOnConfig(env = process.env) {
  if (env.TRYON_ENABLED === undefined || env.TRYON_ENABLED === "false") {
    return { state: "disabled" };
  }
  if (env.TRYON_ENABLED !== "true" ||
      Object.entries(limits).some(([key, value]) => env[key] !== value) ||
      env.TRYON_MODEL_ID !== "fal-ai/fashn/tryon/v1.6" ||
      !/^[A-Za-z0-9._-]{1,32}$/.test(env.TRYON_CONSENT_VERSION ?? "") ||
      !["mock", "live"].includes(env.TRYON_PROVIDER_MODE) ||
      (env.TRYON_PROVIDER_MODE === "mock" && env.NODE_ENV !== "test") ||
      (env.TRYON_PROVIDER_MODE === "live" && !/^\S+$/.test(env.FAL_KEY ?? ""))) {
    return { state: "unavailable" };
  }
  return {
    state: "validation-only",
    consentVersion: env.TRYON_CONSENT_VERSION,
    modelId: env.TRYON_MODEL_ID,
    outputs: 1,
  };
}
