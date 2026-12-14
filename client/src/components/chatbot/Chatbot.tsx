/**
 * [File]: Chatbot.tsx
 * [Khu vực]: Component AI
 * [Mô tả]: Widget Chatbot AI nổi ở góc dưới phải màn hình, gửi câu hỏi + 10 tin nhắn lịch sử gần nhất
 * [Hàm / Thành phần chính]: Chatbot, messagesEndRef, handleSendMessage, content, history, response, handleKeyDown
 */

import { useEffect, useRef, useState, type KeyboardEvent,} from "react";
import { MessageCircle, X, Send, Bot, User } from "lucide-react";

import aiService from "../../services/aiService";
import "./chatbot.css";

interface ChatMessage {
  id: number;
  role: "user" | "assistant";
  content: string;
  includeInHistory?: boolean;
}

const Chatbot = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 1,
      role: "assistant",
      content:
        "Xin chào! Mình là trợ lý thời trang EVA AI. Bạn đang muốn tìm trang phục cho dịp nào? Mình có thể giúp bạn chọn phong cách phù hợp nhé!",
      includeInHistory: false,
    },
  ]);

  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth",
    });
  }, [messages, isLoading]);

  
const handleSendMessage = async () => {
  const content = message.trim();

  if (!content || isLoading) return;

  
  const history = messages
    .filter((item) => item.includeInHistory !== false)
    .slice(-10)
    .map((item) => ({
      role: item.role === "user"
        ? ("user" as const)
        : ("model" as const),
      text: item.content,
    }));

  const userMessage: ChatMessage = {
    id: Date.now(),
    role: "user",
    content,
  };

  setMessages((previous) => [...previous, userMessage]);
  setMessage("");
  setIsLoading(true);

  try {
    const response = await aiService.sendMessage(
      content,
      history
    );

    const botMessage: ChatMessage = {
      id: Date.now() + 1,
      role: "assistant",
      content: response.reply,
    };

    setMessages((previous) => [...previous, botMessage]);
  } catch (error) {
    console.error("Lỗi chatbot:", error);

    if (
      error &&
      typeof error === "object" &&
      "response" in error
    ) {
      console.error(
        "API Response:",
        (
          error as {
            response?: {
              status?: number;
              data?: unknown;
            };
          }
        ).response
      );
    }

    setMessages((previous) => [
      ...previous,
      {
        id: Date.now() + 1,
        role: "assistant",
        content:
          "Xin lỗi, hiện tại mình chưa thể kết nối với hệ thống AI. Bạn thử lại sau nhé!",
        includeInHistory: false,
      },
    ]);
  } finally {
    setIsLoading(false);
  }
};


  const handleKeyDown = (
  event: KeyboardEvent<HTMLTextAreaElement>
  ) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void handleSendMessage();
    }
  };

  return (
    <div className="eva-chatbot">
      {isOpen && (
        <div className="chatbot-window">
          <div className="chatbot-header">
            <div className="chatbot-header-info">
              <div className="chatbot-avatar">
                <Bot size={21} />
              </div>

              <div>
                <h3>EVA AI</h3>
                <span>Trợ lý tư vấn thời trang</span>
              </div>
            </div>

            <button
              className="chatbot-close"
              onClick={() => setIsOpen(false)}
              aria-label="Đóng trò chuyện"
            >
              <X size={21} />
            </button>
          </div>

          <div className="chatbot-messages">
            {messages.map((item) => (
              <div
                key={item.id}
                className={`chatbot-message ${item.role}`}
              >
                <div className="chatbot-message-avatar">
                  {item.role === "assistant" ? (
                    <Bot size={16} />
                  ) : (
                    <User size={16} />
                  )}
                </div>

                <div className="chatbot-message-content">
                  {item.content}
                </div>
              </div>
            ))}

            {isLoading && (
              <div className="chatbot-message assistant">
                <div className="chatbot-message-avatar">
                  <Bot size={16} />
                </div>

                <div className="chatbot-typing">
                  EVA đang soạn câu trả lời...
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          <div className="chatbot-input-area">
            <textarea
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Nhập câu hỏi tư vấn thời trang..."
              rows={1}
              disabled={isLoading}
            />

            <button
              className="chatbot-send"
              onClick={() => void handleSendMessage()}
              disabled={!message.trim() || isLoading}
              aria-label="Gửi tin nhắn"
            >
              <Send size={18} />
            </button>
          </div>

          <div className="chatbot-footer">
            EVA AI · Tư vấn phong cách cùng bạn
          </div>
        </div>
      )}

      <button
        className={`chatbot-toggle ${isOpen ? "active" : ""}`}
        onClick={() => setIsOpen((previous) => !previous)}
        aria-label={isOpen ? "Đóng trò chuyện" : "Mở trò chuyện"}
      >
        {isOpen ? <X size={25} /> : <MessageCircle size={25} />}
      </button>
    </div>
  );
};

export default Chatbot;
