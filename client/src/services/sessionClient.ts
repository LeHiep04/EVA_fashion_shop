import axios, { CanceledError, isAxiosError } from "axios";
import type { AuthUser } from "./authService";

export const apiBase = import.meta.env.PROD
  ? "/api"
  : import.meta.env.VITE_API_URL || "http://localhost:3000/api";
export const browserHeaders = { "X-EVA-Session": "1" };
export const cookieAuthApi = axios.create({ baseURL: apiBase, withCredentials: true, timeout: 10000, headers: browserHeaders });
export const sessionEventKey = "eva_session_change";
const attemptKey = "eva_refresh_attempt";
const lockName = "eva-cookie-session";

export type SessionReply = { user: AuthUser; token: string; expiresIn: number; sessionId: string };
type MemorySession = SessionReply & { deadline: number };
type Attempt = { nonce: string; started: number };
let current: MemorySession | null = null;
let epoch = 0;
let lifetime = new AbortController();
let flight: { epoch: number; promise: Promise<MemorySession | null> } | null = null;
let attempt: Attempt | null = null;
const listeners = new Set<() => void>();

export const currentSession = () => current;
export const sessionEpoch = () => epoch;
export const sessionSignal = () => lifetime.signal;
export const watchSession = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export function setSession(reply: SessionReply | null) {
  if (reply && (typeof reply.token !== "string" || !/^[a-f0-9]{32}$/.test(reply.sessionId) ||
      !Number.isSafeInteger(reply.expiresIn) || reply.expiresIn < 1 || reply.expiresIn > 1800 ||
      !["CUSTOMER","ADMIN"].includes(reply.user?.vai_tro))) throw new Error("Phiên đăng nhập trả về không hợp lệ.");
  if (!reply || reply.sessionId !== current?.sessionId) {
    epoch++;
    lifetime.abort();
    lifetime = new AbortController();
  }
  current = reply && { ...reply, deadline: Date.now() + reply.expiresIn * 1000 };
  listeners.forEach(listener => listener());
}

export function sessionIs(expected: number) {
  if (expected !== epoch) throw new CanceledError("Phiên đăng nhập đã thay đổi.");
}

export function runBrowserAuth<T>(work: () => Promise<T>): Promise<T> {
  return navigator.locks ? navigator.locks.request(lockName, work) : work();
}

export function forgetRefreshAttempt() {
  attempt = null;
  try { sessionStorage.removeItem(attemptKey); } catch { /* Memory still handles retry in this tab. */ }
}

export function signalBrowserSession(change: "customer" | "logout") {
  try { localStorage.setItem(sessionEventKey, JSON.stringify({ change, event: crypto.randomUUID() })); }
  catch { /* The session still expires or revokes server-side. */ }
}

function makeAttempt(): Attempt {
  let saved = attempt;
  if (!saved) {
    try { saved = JSON.parse(sessionStorage.getItem(attemptKey) ?? "null") as Attempt | null; }
    catch { /* A missing marker starts a new refresh. */ }
  }
  if (saved && /^[A-Za-z0-9_-]{43}$/.test(saved.nonce) && Date.now() >= saved.started && Date.now() - saved.started < 60000) return saved;
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=/g,"");
  attempt = { nonce, started: Date.now() };
  try { sessionStorage.setItem(attemptKey,JSON.stringify(attempt)); } catch { /* The nonce is also in memory. */ }
  return attempt;
}

export function refreshCustomer(expected = epoch): Promise<MemorySession | null> {
  if (current?.user.vai_tro === "ADMIN" || expected !== epoch) return Promise.resolve(null);
  if (flight?.epoch === expected) return flight.promise;
  const promise = runBrowserAuth(async () => {
    sessionIs(expected);
    const { nonce } = makeAttempt();
    const send = () => cookieAuthApi.post<SessionReply>("/auth/session/refresh", null, {
      signal: lifetime.signal, headers: { "X-EVA-Refresh-Nonce": nonce },
    });
    try {
      let response;
      try { response = await send(); }
      catch (error) {
        sessionIs(expected);
        // One repeat of the same refresh intent recovers a lost acknowledgement.
        if (!isAxiosError(error) || axios.isCancel(error)) throw error;
        if (error.response?.status === 409) {
          await new Promise(resolve => setTimeout(resolve,150));
          sessionIs(expected);
        } else if (error.response && error.response.status < 500) throw error;
        response = await send();
      }
      sessionIs(expected);
      if (response.data.user?.vai_tro !== "CUSTOMER") throw new Error("Phiên khách hàng không hợp lệ.");
      setSession(response.data);
      forgetRefreshAttempt();
      return current;
    } catch (error) {
      if (expected !== epoch) return null;
      if (isAxiosError(error) && error.response && error.response.status < 500) forgetRefreshAttempt();
      setSession(null);
      return null;
    }
  }).catch(() => null).finally(() => { if (flight?.promise === promise) flight = null; });
  flight = { epoch: expected, promise };
  return promise;
}

export async function bearerForSession(expected = epoch) {
  sessionIs(expected);
  if (current && current.deadline - Date.now() < 15000 && current.user.vai_tro === "CUSTOMER") {
    await refreshCustomer(expected);
    sessionIs(expected);
  }
  return current?.token ?? null;
}
