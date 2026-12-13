import type { RecommendedProduct } from "../../services/aiService";
export interface ChatMessage {
  id: number;
  role: "user" | "assistant";
  content: string;
  includeInHistory?: boolean;
  products?: RecommendedProduct[];
}

interface ChatSession {
  isOpen: boolean;
  isLoading: boolean;
  draft: string;
  messages: ChatMessage[];
}

let nextMessageId = 2;
export const nextId = () => nextMessageId++;
export const freshSession = (): ChatSession => ({
  isOpen: false,
  isLoading: false,
  draft: "",
  messages: [
    {
      id: 1,
      role: "assistant",
      content:
        "Xin chào! Mình là trợ lý thời trang EVA AI. Bạn đang muốn tìm trang phục cho dịp nào? Mình có thể giúp bạn chọn phong cách phù hợp nhé!",
      includeInHistory: false,
    },
  ],
});
export let chatSession = freshSession();
export let owner = "initial";
export let chatCredential: string | null = null;
export let generation = 0;
export let pending: AbortController | null = null;
export function switchOwner(next: string, credential: string | null = null) {
  if (owner === next && chatCredential === credential) return;
  chatCredential = credential;
  owner = next; generation++; pending?.abort(); pending = null;
  chatSession = freshSession();
  chatListeners.forEach(listener => listener());
}
const chatListeners = new Set<() => void>();

export function subscribeToChat(listener: () => void) {
  chatListeners.add(listener);
  return () => {
    chatListeners.delete(listener);
  };
}

export function getChatSession() {
  return chatSession;
}

export function updateChatSession(update: Partial<ChatSession>) {
  chatSession = { ...chatSession, ...update };
  chatListeners.forEach((listener) => listener());
}

export function setPending(value: AbortController | null) { pending = value; }
