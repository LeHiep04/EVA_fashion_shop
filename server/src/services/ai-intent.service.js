/**
 * [File]: ai-intent.service.js
 * [Khu vực]: Backend Service AI
 * [Mô tả]: Phân loại ý định câu hỏi Chatbot bằng regex tiếng Việt (hỏi danh sách, lọc giá, hỏi size)
 * [Hàm / Thành phần chính]: formatVnd, isProductListQuestion, normalized, patterns, buildProductListReply, productList, price, originalPrice
 */
import {
  normalizeAlphanumeric,
  normalizeVietnamese,
} from "../utils/text.js";

const formatVnd = (value) => Number(value).toLocaleString("vi-VN") + "đ";

export function isProductListQuestion(question) {
  const normalized = normalizeVietnamese(question);

  const patterns = [
    /danh sach san pham/,
    /nhung san pham nao/,
    /cac san pham nao/,
    /shop co nhung gi/,
    /shop ban nhung gi/,
    /shop dang ban gi/,
    /cua hang co nhung gi/,
    /cua hang ban gi/,
    /shop co san pham nao/,
    /hien co san pham nao/,
  ];

  return patterns.some((pattern) => pattern.test(normalized));
}

export function buildProductListReply(products) {
  if (!products.length) {
    return "Hiện tại cửa hàng chưa có sản phẩm nào được mở bán. Bạn có thể quay lại sau để xem những mẫu mới nhé!";
  }

  const productList = products.map((product, index) => {
    const price = Number(product.gia_khuyen_mai ?? product.gia);
    const originalPrice = Number(product.gia);
    const priceText = formatVnd(price);

    const promotionText =
      product.gia_khuyen_mai !== null
        ? ` (Giá gốc: ${formatVnd(originalPrice)})`
        : "";

    return `${index + 1}. **${product.ten_sp}** – ${priceText}${promotionText}`;
  });

  return [
    `EVA hiện đang có ${products.length} sản phẩm:`,
    "",
    ...productList,
    "",
    "Bạn đang quan tâm đến phong cách nào? Mình có thể tư vấn thêm cách phối đồ phù hợp nhé!",
  ].join("\n");
}

function findProductMention(text, products) {
  const normalized = normalizeAlphanumeric(text);

  const idMatch = normalized.match(/\b(?:ma san pham|ma sp|ma|id)\s*(\d+)\b/);
  if (idMatch) {
    const product = products.find(
      (item) => Number(item.ma_sp) === Number(idMatch[1])
    );

    return product
      ? { status: "found", product }
      : { status: "not_found", product: null };
  }

  const matches = products.filter((product) => {
    const name = normalizeAlphanumeric(product.ten_sp);
    if (name.length < 7) return false;
    return ` ${normalized} `.includes(` ${name} `);
  });

  if (matches.length === 1) {
    return { status: "found", product: matches[0] };
  }

  if (matches.length > 1) {
    return { status: "ambiguous", product: null };
  }

  return null;
}

export function resolveSizeProduct(question, history, products) {
  const messages = [
    question,
    ...history
      .filter((item) => item.role === "user")
      .map(
        (item) => item.parts?.map((part) => part.text ?? "").join(" ") ?? ""
      )
      .reverse(),
  ];

  for (const text of messages) {
    const result = findProductMention(text, products);
    if (result) return result;
  }

  return { status: "unknown", product: null };
}

export function isSimplePriceQuestion(question) {
  const text = normalizeAlphanumeric(question);

  if (!/\b(gia|bao nhieu tien|bao nhieu dong)\b/.test(text)) {
    return false;
  }

  const otherIntents = [
    /\bchat lieu\b/,
    /\bbao quan\b/,
    /\bsize\b/,
    /\bkich thuoc\b/,
    /\bphoi do\b/,
    /\bgoi y\b/,
    /\btu van\b/,
    /\bso sanh\b/,
    /\bkhac nhau\b/,
    /\bvi sao\b/,
    /\btai sao\b/,
    /\bnhung\b/,
    /\bcac mau\b/,
    /\bduoi\b/,
    /\btren\b/,
    /\bre hon\b/,
    /\bdat hon\b/,
  ];

  return !otherIntents.some((pattern) => pattern.test(text));
}

export function buildDirectPriceReply(product) {
  const price = Number(product.gia);
  const salePrice =
    product.gia_khuyen_mai == null ? null : Number(product.gia_khuyen_mai);

  if (!Number.isFinite(price) || price < 0) {
    return null;
  }

  const hasSale =
    salePrice !== null &&
    Number.isFinite(salePrice) &&
    salePrice >= 0 &&
    salePrice < price;

  if (hasSale) {
    return `Chào bạn! Sản phẩm **${product.ten_sp} (mã ${product.ma_sp})** hiện có giá khuyến mãi **${formatVnd(salePrice)}**, giảm từ giá gốc **${formatVnd(price)}** nhé!

Bạn có muốn mình tư vấn thêm về sản phẩm này không?`;
  }

  return `Chào bạn! Sản phẩm **${product.ten_sp} (mã ${product.ma_sp})** hiện có giá **${formatVnd(price)}** nhé!

Bạn có muốn mình tư vấn thêm về sản phẩm này không?`;
}

export function isBroadProductQuestion(question) {
  const text = normalizeAlphanumeric(question);

  const patterns = [
    /\bso sanh\b/,
    /\bkhac nhau\b/,
    /\bgoi y\b/,
    /\btu van phoi do\b/,
    /\bphoi do\b/,
    /\bket hop\b/,
    /\bnhung san pham\b/,
    /\bcac san pham\b/,
    /\bnhung mau\b/,
    /\bcac mau\b/,
    /\bmau nao\b/,
    /\bsan pham nao\b/,
    /\bco ao nao\b/,
    /\bco quan nao\b/,
    /\bco vay nao\b/,
    /\bduoi \d+/,
    /\btren \d+/,
    /\bre hon\b/,
    /\bdat hon\b/,
    /\bkhuyen mai nao\b/,
    /\btim san pham\b/,
  ];

  return patterns.some((pattern) => pattern.test(text));
}

export function selectProductsForAI(question, products, sizeTarget) {
  if (isBroadProductQuestion(question)) {
    return products;
  }

  if (sizeTarget.status === "found" && sizeTarget.product) {
    return [sizeTarget.product];
  }

  return products;
}

export function parseSimplePriceFilter(question) {
  const text = normalizeAlphanumeric(question);

  const complexKeywords = [
    /\bphoi do\b/,
    /\btu van\b/,
    /\bso sanh\b/,
    /\bket hop\b/,
    /\bchat lieu\b/,
    /\bbao quan\b/,
    /\bsize\b/,
    /\bphu hop voi\b/,
    /\bnen chon\b/,
  ];

  if (complexKeywords.some((pattern) => pattern.test(text))) {
    return null;
  }

  let category = null;
  if (/\bphu kien\b/.test(text)) {
    category = "phu_kien";
  } else if (/\bao thun\b/.test(text)) {
    category = "ao_thun";
  } else if (/\bao\b/.test(text)) {
    category = "ao";
  } else if (/\bquan\b/.test(text)) {
    category = "quan";
  } else if (/\b(vay|dam)\b/.test(text)) {
    category = "vay";
  }

  if (!category) return null;

  const normalized = normalizeVietnamese(question);
  const match = normalized.match(
    /\bduoi\s+(\d[\d.,]*)\s*(k|nghin|ngan|trieu|d|dong)?\b/
  );
  if (!match) return null;

  const amount = Number(match[1].replace(/[.,]/g, ""));
  if (!Number.isFinite(amount) || amount <= 0) {
    return null;
  }

  const unit = match[2];
  const maxPrice =
    unit === "k" || unit === "nghin" || unit === "ngan"
      ? amount * 1000
      : unit === "trieu"
        ? amount * 1000000
        : amount;

  return { category, maxPrice };
}

export function buildFilteredProductReply(products, maxPrice) {
  if (!products.length) {
    return `Hiện tại EVA chưa có sản phẩm phù hợp với mức giá dưới ${formatVnd(maxPrice)}. Bạn muốn mình tìm ở mức giá khác không?`;
  }

  const lines = products.map(
    (product, index) =>
      `${index + 1}. **${product.ten_sp}** (mã ${product.ma_sp}): **${formatVnd(product.gia_ban)}**`
  );

  return [
    `EVA hiện có ${products.length} sản phẩm phù hợp với mức giá dưới ${formatVnd(maxPrice)}:`,
    "",
    ...lines,
    "",
    "Bạn muốn mình tư vấn thêm về mẫu nào không?",
  ].join("\n");
}

export function isSizeConsultationQuestion(question) {
  return /\b(size|kich thuoc|chieu cao|can nang|vong nguc|vong eo|so do|mac vua|chon co)\b/.test(
    normalizeAlphanumeric(question)
  );
}
