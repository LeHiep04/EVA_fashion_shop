import axios, { isAxiosError, type InternalAxiosRequestConfig } from "axios";
import { apiBase, bearerForSession, currentSession, refreshCustomer, sessionEpoch, sessionIs, sessionSignal, setSession } from "./sessionClient";

const api = axios.create({ baseURL: apiBase, timeout: 90000 });
export const publicAuthApi = axios.create({ baseURL: apiBase, timeout: 90000 });
export const publicApi = axios.create({
  baseURL: apiBase,
  timeout: 90000,
  withCredentials: false,
});

publicApi.interceptors.request.use(config => {
  config.headers.delete("Authorization");
  return config;
});
type ScopedRequest = InternalAxiosRequestConfig & { evaEpoch?: number; evaRetried?: boolean; evaAuthorized?: boolean };

api.interceptors.request.use(async (config: ScopedRequest) => {
  const expected = config.evaEpoch ?? sessionEpoch();
  config.evaEpoch = expected;
  const token = await bearerForSession(expected);
  sessionIs(expected);
  const accountSignal = sessionSignal();
  if (config.signal instanceof AbortSignal) {
    if (AbortSignal.any) config.signal = AbortSignal.any([config.signal, accountSignal]);
  } else if (!config.signal) config.signal = accountSignal;
  config.evaAuthorized = Boolean(token);
  if (token) config.headers.set("Authorization", "Bearer " + token);
  else config.headers.delete("Authorization");
  return config;
});

api.interceptors.response.use(response => {
  const expected = (response.config as ScopedRequest).evaEpoch;
  if (expected !== undefined) sessionIs(expected);
  return response;
}, async error => {
  if (!isAxiosError(error)) throw error;
  const config = error.config as ScopedRequest | undefined;
  const expected = config?.evaEpoch;
  if (expected === undefined) throw error;
  sessionIs(expected);
  if (error.response?.status !== 401 || !config?.evaAuthorized) throw error;
  if (currentSession()?.user.vai_tro === "ADMIN") {
    if (!["MFA_INVALID", "MFA_CODE_INVALID"].includes(error.response.data?.code)) setSession(null);
    throw error;
  }
  const rotated = currentSession()?.token && config.headers.get("Authorization") !== "Bearer " + currentSession()?.token;
  if (!config.evaRetried && ["get","head"].includes(config.method ?? "")) {
    const updated = rotated ? currentSession() : await refreshCustomer(expected);
    sessionIs(expected);
    if (updated) return api.request({ ...config, evaRetried: true } as ScopedRequest);
  } else if (!config.evaRetried && !rotated) {
    // Resolve authentication for the next deliberate action, without repeating the mutation.
    await refreshCustomer(expected);
  }
  throw error;
});

export default api;
