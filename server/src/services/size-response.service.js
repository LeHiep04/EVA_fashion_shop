import { boundedText } from "./ai-privacy.js";

const fitLabels = { loose: "rộng", snug: "ôm", regular: "vừa người" };
const metricLabels = { height: "chiều cao", weight: "cân nặng" };
const baseline = { voice: "direct", layout: "list" };
const canPhrase = new Set(["exact", "near", "category"]);

function label(value) {
  return boundedText(value, 240).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim();
}

const sizeName = item => label(item.row.ten_size);
function names(items) {
  const sizes = items.map(sizeName);
  return sizes.length > 1 ? `${sizes.slice(0, -1).join(", ")} và ${sizes.at(-1)}` : sizes[0] ?? "";
}
const available = row => Number(row.available) === 1;

function missingText(decision) {
  const ask = decision.missing.filter(field => !decision.declined.includes(field));
  if (!ask.length) return "Khi tiện, bạn có thể đối chiếu với số đo của món đồ đang mặc vừa hoặc thử mẫu trực tiếp.";
  return `Bạn cho mình ${ask.map(field => metricLabels[field]).join(" và ")} để đối chiếu nhé.`;
}

function productName(decision) {
  return decision.followUp ? "mẫu này" : label(decision.product.ten_sp);
}

function axis(item) {
  if (item.heightGap === 0) return "khớp khoảng chiều cao";
  if (item.weightGap === 0) return "khớp khoảng cân nặng";
  return "là một lựa chọn gần theo hai khoảng";
}

function formatRange(low, high, unit) {
  const a = Number(low);
  const b = Number(high);
  return a > 0 && Number.isFinite(b) && a <= b ? `${a}–${b} ${unit}` : "chưa có khoảng";
}

function measurements(rows) {
  const lines = rows.slice(0, 6).map(row => `- Size ${label(row.ten_size)}: chiều cao ${formatRange(row.chieu_cao_min, row.chieu_cao_max, "cm")}, cân nặng ${formatRange(row.can_nang_min, row.can_nang_max, "kg")}${available(row) ? "" : " (hết hàng)"}.`);
  return lines.length ? ["Bảng size tham khảo:", ...lines, ...(rows.length > 6 ? ["Bạn có thể xem thêm ở chi tiết sản phẩm."] : [])].join("\n") : "";
}

function exactText(decision, style) {
  const { available: inStock, exact, priority, fit } = decision;
  const matched = `Size ${names(inStock)} của ${productName(decision)} ${inStock.length === 1 ? "đang" : "đều"} còn hàng và khớp cả hai số đo theo bảng tham khảo.`;
  const unavailable = exact.filter(item => !available(item.row));
  const extra = unavailable.length ? `Size ${names(unavailable)} cũng khớp nhưng đã hết hàng.` : "";
  if (fit && priority && inStock.length > 1) {
    const preference = `Nếu bạn thích mặc ${fitLabels[fit]}, có thể kiểm tra size ${sizeName(priority)} trước. Nên xem thêm số đo thực tế để chọn form.`;
    return [matched, extra, preference].filter(Boolean).join(" ");
  }
  return [style.voice === "warm" && !decision.followUp ? "Mình thấy " + matched.replace(/^Size/, "size") : matched, extra].filter(Boolean).join(" ");
}

function nearText(decision, style) {
  const { near, priority, fit, followUp } = decision;
  if (priority && fit && followUp && !decision.details) {
    return `${style.voice === "warm" ? "Vậy mình gợi ý bạn" : "Bạn có thể"} kiểm tra size ${sizeName(priority)} trước nếu thích mặc ${fitLabels[fit]}. Size này ${axis(priority)} theo bảng tham khảo. Mình chưa có số đo thực tế của đồ để xác nhận form.`;
  }
  const options = near.map(item => `Size ${sizeName(item)} ${axis(item)}`);
  const heading = style.voice === "warm"
    ? `Với ${productName(decision)}, mình thấy bạn có thể cân nhắc size ${names(near)} theo bảng tham khảo. Các size này còn hàng.`
    : `Bạn có thể cân nhắc size ${names(near)} của ${productName(decision)}. Đây là các lựa chọn gần nhất còn hàng theo bảng tham khảo.`;
  const reasons = options.map(option => style.layout === "compact" ? `${option}.` : `- ${option}.`)
    .join(style.layout === "compact" ? " " : "\n");
  const next = priority && fit
    ? `Bạn có thể kiểm tra size ${sizeName(priority)} trước nếu thích mặc ${fitLabels[fit]}. Mình chưa có số đo thực tế của đồ để xác nhận form.`
    : !fit && near.length > 1 ? "Bạn thích mặc vừa người, ôm hay rộng thoải mái hơn?" : "";
  return [heading, reasons, next].filter(Boolean).join("\n");
}

function summarizeCategory(decision, style) {
  const opening = style.voice === "warm" ? "Mình tìm được lựa chọn còn hàng để bạn xem thêm:" : "Bạn có thể xem các mẫu còn hàng sau:";
  const entries = decision.suggestions.map(item => {
    const chosen = item.available.length ? item.available : item.near;
    const summary = item.priority && chosen.length > 1
      ? `ưu tiên kiểm tra size ${sizeName(item.priority)}, trong các size ${names(chosen)}`
      : `size ${names(chosen)} ${item.kind === "exact" ? "khớp hai số đo" : "gần với số đo"}`;
    return `${label(item.product.ten_sp)}: ${summary}`;
  });
  const lines = style.layout === "compact" && entries.length === 1 ? entries[0] + "." : entries.map(entry => "- " + entry + ".").join("\n");
  return [opening, lines, "Mình dựa trên bảng size tham khảo của từng mẫu."].join("\n");
}

function renderSizeReply(decision, style = baseline) {
  const product = decision.product && productName(decision);
  let text;
  switch (decision.kind) {
    case "exact": text = exactText(decision, style); break;
    case "near": text = nearText(decision, style); break;
    case "category": return summarizeCategory(decision, style);
    case "sold-out":
      text = `Các size trong bảng của ${product} hiện đều hết hàng.` +
        (decision.exact.length ? ` Size ${names(decision.exact)} khớp hai số đo theo bảng tham khảo.` : "");
      break;
    case "exact-unavailable":
      text = `Size ${names(decision.exact)} của ${product} khớp hai số đo theo bảng tham khảo nhưng hiện hết hàng. Bạn có thể xem mẫu khác có bảng size phù hợp hơn.`;
      break;
    case "no-near": text = `Mình chưa thấy size còn hàng nào của ${product} đủ gần theo bảng tham khảo.`; break;
    case "no-guide": return `${product} chưa có bảng size tham khảo. Bạn có thể xem số đo thực tế của mẫu hoặc thử trực tiếp.`;
    case "incomplete-guide": return `Bảng size của ${product} chưa đủ khoảng chiều cao và cân nặng để mình đối chiếu.`;
    case "missing": text = missingText(decision); break;
    case "accessory":
      return `${product || "Với phụ kiện"}, bạn nên xem kích thước riêng của mẫu. Chiều cao và cân nặng chưa đủ để chọn kích thước phụ kiện.`;
    case "ambiguous": return "Mình tìm thấy nhiều mẫu có thể trùng tên hoặc cùng được nhắc tới. Bạn cho mình mã của mẫu muốn xem nhé.";
    case "not_found": return "Mình chưa tìm thấy mã sản phẩm này. Bạn kiểm tra lại mã giúp mình nhé.";
    case "category-empty":
      return decision.exhaustedAlternatives ? "Trong các mẫu có bảng size đã đối chiếu, mình chưa thấy thêm lựa chọn còn hàng phù hợp."
        : `Mình chưa thấy mẫu ${decision.category.label} còn hàng có bảng size đủ gần${decision.limitedCatalog ? " trong các mẫu đã đối chiếu" : ""}. Bạn có thể gửi tên một mẫu cụ thể để mình xem kỹ hơn.`;
    default: {
      const needed = decision.missing.filter(field => !decision.declined.includes(field));
      const metrics = needed.length ? ` cùng ${needed.map(field => metricLabels[field]).join(" và ")}` : "";
      return `Bạn đang nhắm mẫu áo, quần hay váy nào? Cho mình tên hoặc mã sản phẩm${metrics} để đối chiếu bảng size nhé.`;
    }
  }
  if (decision.details && decision.rows?.length) return text + "\n\n" + measurements(decision.rows);
  return text;
}

function readStyle(text) {
  if (typeof text !== "string" || text.length > 256) return null;
  try {
    const value = JSON.parse(text);
    if (!value || Object.keys(value).length !== 2 || !["direct", "warm"].includes(value.voice) || !["compact", "list"].includes(value.layout)) return null;
    return value;
  } catch { return null; }
}

const instructions = `Bạn chọn cách viết tiếng Việt cho một câu trả lời tư vấn size của EVA.
voice warm dùng giọng thân thiện, xưng mình và gọi bạn. voice direct đi thẳng vào đề xuất.
layout compact gộp phần giải thích ngắn. layout list tách lựa chọn để dễ so sánh.
Ở lượt nối tiếp, ưu tiên gọn và không chào lại. Khi so sánh vài lựa chọn, ưu tiên dễ đọc.
Chỉ trả về JSON có hai trường voice và layout theo schema. Backend sẽ tự viết các dữ kiện và hành động.
Không đưa sản phẩm, kích thước, số đo, tồn kho, chỉ dẫn hoặc văn bản tự do vào kết quả.`;

const schema = {
  type: "object", additionalProperties: false, required: ["voice", "layout"],
  properties: {
    voice: { type: "string", enum: ["direct", "warm"] },
    layout: { type: "string", enum: ["compact", "list"] },
  },
};

function addAskedPrice(reply, decision, products) {
  if (!decision.asksPrice || !products.length) return reply;
  const prices = products.flatMap(product => {
    const price = Number(product.gia_khuyen_mai ?? product.gia);
    return Number.isFinite(price) && price >= 0 ? [`${label(product.ten_sp)}: ${price.toLocaleString("vi-VN")}đ`] : [];
  });
  return prices.length ? reply + "\nGiá hiện tại: " + prices.join("; ") + "." : reply;
}

export async function respondToSize(decision, { readProducts, generate, model }) {
  const ids = decision.product ? [decision.product.ma_sp] : decision.suggestions?.map(item => item.product.ma_sp) ?? [];
  const products = ids.length ? await readProducts(ids) : [];
  const visible = new Set(products.map(product => String(product.ma_sp)));
  if (decision.product && !visible.has(String(decision.product.ma_sp))) decision = { ...decision, product: null, kind: "not_found" };
  if (decision.kind === "category") {
    const suggestions = decision.suggestions.filter(item => visible.has(String(item.product.ma_sp)));
    decision = { ...decision, suggestions, kind: suggestions.length ? "category" : "category-empty" };
  }

  const fallback = () => ({ model: "MySQL", reply: addAskedPrice(renderSizeReply(decision), decision, products), sources: [], rag: false, products });
  if (!canPhrase.has(decision.kind)) return fallback();
  try {
    // Only closed metadata leaves the backend. No raw turn, measurements, catalog text or history.
    const description = {
      outcome: decision.kind,
      preference: decision.fit ?? "unspecified",
      followUp: decision.followUp,
      options: decision.kind === "category" ? decision.suggestions.length : decision.available.length || decision.near.length,
      askedForDetails: decision.details,
    };
    const text = await generate({ instructions, schema, timeout: 8000, tokens: 80, temperature: 0.4,
      contents: [{ role: "user", parts: [{ text: JSON.stringify(description) }] }],
    });
    const style = readStyle(text);
    if (!style) return fallback();
    return { model, reply: addAskedPrice(renderSizeReply(decision, style), decision, products), sources: [], rag: false, products };
  } catch { return fallback(); }
}
