import api from "./api";
import type { AddressVersion } from "./checkoutService";

export interface AdministrativeOption<T extends string | number = string | number> {
  id: T;
  name: string;
}

async function getCatalog<T extends string | number>(
  path: string,
  signal: AbortSignal,
  params?: { version: AddressVersion; district_id?: string },
) {
  const { data } = await api.get<{ success: true; data: AdministrativeOption<T>[] }>(
    `/checkout/address-catalog${path}`, { signal, params },
  );
  return data.data;
}

export function getProvinces(version: AddressVersion, signal: AbortSignal) {
  return getCatalog<number>("/provinces", signal, { version });
}

export function getDistricts(provinceId: string, signal: AbortSignal) {
  return getCatalog<number>(`/provinces/${provinceId}/districts`, signal);
}

export function getWards(version: AddressVersion, provinceId: string, districtId: string, signal: AbortSignal) {
  return getCatalog(`/provinces/${provinceId}/wards`, signal, {
    version,
    district_id: version === 1 ? districtId : undefined,
  });
}
