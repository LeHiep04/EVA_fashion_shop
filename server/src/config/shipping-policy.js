export const freeShippingThreshold = 500_000;

export function freeShippingProgress(netCents) {
  const thresholdCents = freeShippingThreshold * 100;
  return {
    threshold: freeShippingThreshold,
    remaining: netCents >= thresholdCents ? 0 : (thresholdCents - Number(netCents)) / 100,
  };
}
