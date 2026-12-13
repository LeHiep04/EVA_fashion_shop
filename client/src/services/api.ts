import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "http://localhost:3000/api",
  timeout: 90000,
});

export const publicAuthApi = axios.create({
  baseURL: api.defaults.baseURL,
  timeout: 90_000,
});

let adminToken: string | null = null;
export const currentAdminToken = () => adminToken;
export function setAdminToken(token: string | null) { adminToken = token; }

api.interceptors.request.use((config) => {
  const token = adminToken ?? localStorage.getItem("eva_token");

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

api.interceptors.response.use(response => response, (error: unknown) => {
  if (axios.isAxiosError(error) && error.response?.status === 401 && adminToken &&
      !["MFA_INVALID", "MFA_CODE_INVALID"].includes(error.response.data?.code as string) &&
      error.config?.headers.get("Authorization") === "Bearer " + adminToken) {
    adminToken = null;
    window.dispatchEvent(new Event("eva-admin-session-expired"));
  }
  return Promise.reject(error);
});

export default api;
