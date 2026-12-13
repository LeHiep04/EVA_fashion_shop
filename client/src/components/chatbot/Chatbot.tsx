import { useContext, useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { Bot, ImageOff, MessageCircle, Send, User, X } from "lucide-react";
import { isAxiosError } from "axios";
import { AuthContext } from "../../contexts/authContext";
import { Link } from "react-router-dom";

import aiService, { type RecommendedProduct } from "../../services/aiService";
import { formatPrice, resolveProductImageUrl } from "../../services/productService";
import "./chatbot.css";
import { currentAdminToken } from "../../services/api";

import { freshSession, chatSession, owner, generation, setPending, nextId, chatCredential, subscribeToChat, getChatSession, updateChatSession, type ChatMessage } from "./chatSession";

function ChatbotProductCard({ product }: { product: RecommendedProduct }) {
  const [imageFailed, setImageFailed] = useState(false);
  const imageUrl = product.hinh_anh ? resolveProductImageUrl(product.hinh_anh) : null;
  const salePrice = product.gia_khuyen_mai !== null &&
    Number(product.gia_khuyen_mai) < Number(product.gia) ? product.gia_khuyen_mai : null;

  return (
    <li className="chatbot-product-item">
      <Link className="chatbot-product-card" to={product.url}>
        <span className="chatbot-product-image">
          {imageUrl && !imageFailed ? (
            <img
              src={imageUrl}
              alt=""
              loading="lazy"
              decoding="async"
              onError={() => setImageFailed(true)}
            />
          ) : (
            <ImageOff size={24} aria-hidden="true" />
          )}
        </span>
        <span className="chatbot-product-info">
          <strong className="chatbot-product-name">{product.ten_sp}</strong>
          <span className="chatbot-product-price">
            <strong>{formatPrice(salePrice ?? product.gia)}</strong>
            {salePrice !== null && <del>{formatPrice(product.gia)}</del>}
          </span>
          <span className="chatbot-product-details">Xem chi tiết</span>
        </span>
      </Link>
    </li>
  );
}

const Chatbot = () => {
  const auth = useContext(AuthContext);
  const key = auth?.loading ? "loading" : auth?.user ? `account:${auth.user.ma_tk}` : "guest";
  const snapshot = useSyncExternalStore(subscribeToChat, getChatSession);
  const { isOpen, isLoading, draft, messages } = owner === key ? snapshot : freshSession();
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth",
    });
  }, [isOpen, messages, isLoading]);

  const handleSendMessage = async () => {
    const content = chatSession.draft.trim();
    if (!content || content.length > 1000 || chatSession.isLoading || owner !== key || auth?.loading) return;
    const credential = currentAdminToken() ?? localStorage.getItem("eva_token");
    if (credential !== chatCredential) return;
    const epoch = generation;
    const controller = new AbortController();
    setPending(controller);

    const history = chatSession.messages
      .filter((item) => item.includeInHistory !== false)
      .slice(-10)
      .map((item) => ({
        role: item.role === "user" ? ("user" as const) : ("model" as const),
        text: item.content.slice(0, 2000),
      }));

    updateChatSession({
      messages: [...chatSession.messages, { id: nextId(), role: "user", content }],
      isLoading: true,
      draft: "",
    });

    let reply: ChatMessage;
    try {
      const response = await aiService.sendMessage(content, history, controller.signal, credential);
      reply = {
        id: nextId(),
        role: "assistant",
        content: response.reply,
        products: response.products,
      };
    } catch (error) {
      if (controller.signal.aborted || generation !== epoch) return;
      const limited = isAxiosError(error) && error.response?.status === 429;

      reply = {
        id: nextId(),
        role: "assistant",
        content:
          limited ? "Bạn đã gửi quá nhiều yêu cầu hoặc EVA AI đã hết lượt hôm nay. Vui lòng thử lại sau." : "Xin lỗi, hiện tại mình chưa thể kết nối với hệ thống AI. Bạn thử lại sau nhé!",
        includeInHistory: false,
      };
    }

    if (generation !== epoch || controller.signal.aborted || credential !== (currentAdminToken() ?? localStorage.getItem("eva_token"))) return;
    setPending(null);
    updateChatSession({ messages: [...chatSession.messages, reply], isLoading: false });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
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
              onClick={() => updateChatSession({ isOpen: false })}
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

                <div className="chatbot-message-body">
                  <div className="chatbot-message-content">{item.content}</div>
                  {!!item.products?.length && (
                    <ul className="chatbot-product-list" aria-label="Sản phẩm EVA gợi ý">
                      {item.products.map((product) => (
                        <ChatbotProductCard key={product.ma_sp} product={product} />
                      ))}
                    </ul>
                  )}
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
              value={draft}
              onChange={(event) => updateChatSession({ draft: event.target.value })}
              onKeyDown={handleKeyDown}
              placeholder="Nhập câu hỏi tư vấn thời trang..."
              rows={1}
              maxLength={1000}
              disabled={isLoading || auth?.loading}
            />

            <button
              className="chatbot-send"
              onClick={() => void handleSendMessage()}
              disabled={!draft.trim() || isLoading}
              aria-label="Gửi tin nhắn"
            >
              <Send size={18} />
            </button>
          </div>

          <div className="chatbot-footer">
            EVA AI · Không gửi mật khẩu, OTP hay thông tin cá nhân
          </div>
        </div>
      )}

      <button
        className={`chatbot-toggle ${isOpen ? "active" : ""}`}
        onClick={() => updateChatSession({ isOpen: !chatSession.isOpen })}
        aria-label={isOpen ? "Đóng trò chuyện" : "Mở trò chuyện"}
      >
        {isOpen ? <X size={25} /> : <MessageCircle size={25} />}
      </button>
    </div>
  );
};

export default Chatbot;
