import { findProductMention, foldVietnamese, normalizeProductText as normalized } from "./chat-product-text.js";

const decimal = value => Number(value.replace(",", "."));

function parseBodyMetrics(question) {
  const text = foldVietnamese(question);
  const heights = [...text.matchAll(/\b(?:([12])\s*m\s*(\d{1,2})|([12][.,]\d{1,2})\s*m|m\s*(\d{1,2})|(?:chieu cao|cao)\s*[:=]?\s*(\d{3}(?:[.,]\d+)?)(?:\s*cm)?|(\d{3}(?:[.,]\d+)?)\s*cm)\b/g)]
    .filter(match => !/\b(?:vong(?: nguc| eo| mong)?|nguc|eo|mong|dai|rong|vai|cap|size)\s*[:=]?\s*$/.test(text.slice(0, match.index)));
  const weights = [...text.matchAll(/\b(?:(?:can nang|nang)\s*[:=]?\s*(\d{2,3}(?:[.,]\d+)?)(?!\d|[.,]\d)\b(?!\s*(?:g|gram|lb)\b)|(\d{2,3}(?:[.,]\d+)?)\s*(?:kg|ki lo|ky lo|kilo|ki|ky|can)\b)/g)];
  const lastHeight = heights.at(-1);
  const lastWeight = weights.at(-1);
  let height = null;
  if (lastHeight) {
    const [, meters, centimeters, decimalMeters, shorthand, labeled, bare] = lastHeight;
    if (meters) height = Number(meters) * 100 + Number(centimeters.padEnd(2, "0"));
    else if (decimalMeters) height = Math.round(decimal(decimalMeters) * 100);
    else if (shorthand) height = 100 + Number(shorthand.padEnd(2, "0"));
    else height = decimal(labeled ?? bare);
  }
  const weight = lastWeight ? decimal(lastWeight[1] ?? lastWeight[2]) : null;
  return {
    height: height >= 100 && height <= 230 ? height : null,
    weight: weight >= 25 && weight <= 250 ? weight : null,
    hasHeight: Boolean(lastHeight),
    hasWeight: Boolean(lastWeight),
  };
}

export function readBodyMetrics(question) {
  const { height, weight } = parseBodyMetrics(question);
  return { height, weight };
}
const valid = x => x != null && x !== '' && Number.isFinite(Number(x)) && Number(x)>0;
const bounds = r => [r.chieu_cao_min,r.chieu_cao_max,r.can_nang_min,r.can_nang_max].every(valid) && Number(r.chieu_cao_min)<=Number(r.chieu_cao_max) && Number(r.can_nang_min)<=Number(r.can_nang_max);
const gap = (n,min,max) => n < Number(min) ? Number(min)-n : n > Number(max) ? n-Number(max) : 0;
const inStock = row => Number(row.available) === 1;
export function rankBodyMetrics(rows, {height,weight}) {
  if (height == null || weight == null) return [];
  return rows.filter(bounds).map(row => {
    const heightGap = gap(height,row.chieu_cao_min,row.chieu_cao_max);
    const weightGap = gap(weight,row.can_nang_min,row.can_nang_max);
    return {row,heightGap,weightGap,score:heightGap/5+weightGap/5};
  }).sort((a,b)=>a.score-b.score);
}
export function matchBodyMetrics(rows, metrics) {
  return rankBodyMetrics(rows,metrics).filter(x=>x.score===0).map(x=>x.row);
}
const sizeIntent = /\b(size|kich thuoc|chon co|mac co nao|vong nguc|vong eo|vong mong|so do)\b/;
const chooseSize = /\b(chon size|tu van size|size nao|size gi|mac co nao|mac size nao|size phu hop|bang size)\b/;
const otherIntent = /\b(gia|bao nhieu tien|phoi do|chat lieu|bao quan|so sanh|phong cach|van chuyen|thanh toan|don hang)\b/;
const alternative = /\b(?:mau|san pham|lua chon|cai)(?: nao)? khac\b/;
const newPerson = /\b(nguoi khac|ban (?:toi|minh|em)|ban trai|ban gai|me toi|bo toi|con toi|cho me|cho bo|cho con|cho ban (?:toi|minh)|cho chi)\b/;
const ownMeasurements = /^(?:(?:con|voi) )?(?:toi|minh|t|em|anh|chi) (?:cao|nang|thich mac|mac)\b/;
const freshContext = /\b(doi chu de|bo qua cau truoc|cau hoi khac|tu van cho nguoi khac)\b/;
const uncertain = /\b(khong biet|khong ro|chua biet|khong do duoc|khong co thuoc)\b/;
const detailIntent = /\b(bang size|khoang|thong so|chi tiet|lech bao nhieu)\b/;
const historyText = item => item.parts?.map(part => part.text ?? "").join(" ") ?? "";
const bodyFields = ["height", "weight"];

function readPreference(text) {
  const match = [...text.matchAll(/\b(?:thich (?:mac )?|mac |form )(rong|oversize|om|vua nguoi|vua van|vua)\b|\b(rong thoai mai|vua nguoi)\b/g)].at(-1);
  const value = match?.[1] ?? match?.[2];
  if (!value) return null;
  if (value === "om") return "snug";
  return ["rong", "oversize", "rong thoai mai"].includes(value) ? "loose" : "regular";
}

const categories = [
  ["accessory", "phụ kiện", /\b(phu kien|mu|non|tui|that lung|vi da|tat chan|khan|giay|dep sandal|dep quai)\b/, /^(phu kien|giay|dep)(?: |$)/],
  ["shirt", "áo sơ mi", /\b(ao so mi|so mi)\b/, /^ao so mi\b/],
  ["tshirt", "áo thun", /\b(ao thun|ao phong)\b/, /^ao (?:thun|phong)\b/],
  ["outerwear", "áo khoác", /\b(blazer|hoodie|cardigan|ao khoac)\b/, /^(?:ao khoac|blazer|hoodie|cardigan)\b/],
  ["trousers", "quần", /\bquan\b(?! (?:tam|ly|trong|diem)\b)/, /^quan\b/],
  ["dress", "váy", /\b(?:vay|dam)\b/, /^(?:vay|dam)\b/],
  ["top", "áo", /\bao\b/, /^ao\b/],
];
const generalCategoryIds = new Set(["top", "trousers", "dress", "accessory"]);

function categoryFor(text) {
  const entry = categories.find(([, , intent]) => intent.test(text));
  if (!entry) return null;
  const [key, label, , match] = entry;
  return { key, label, accepts: product => {
    const department = normalized(product.ten_dm);
    return match.test(department) || (!generalCategoryIds.has(key) && match.test(normalized(product.ten_sp)));
  } };
}

const accessory = product => /^(phu kien|giay|dep)(?: |$)/.test(normalized(product.ten_dm));

function nearOptions(ranked) {
  const close = ranked.filter(item => inStock(item.row) && item.heightGap <= 12 && item.weightGap <= 12);
  return [...new Set([close.find(item => item.weightGap === 0), close.find(item => item.heightGap === 0), ...close].filter(Boolean))]
    .slice(0, 2);
}

function inspectTurn(question, catalog) {
  const text = normalized(question);
  const metrics = parseBodyMetrics(question);
  const mentionsMetrics = metrics.hasHeight || metrics.hasWeight;
  const categoryText = normalized(question.normalize("NFC")
    .replace(/(?<!\p{L})(?:vậy|đậm)(?!\p{L})/giu, " ")
    .replace(/(?<!\p{L})dép(?!\p{L})/giu, " phụ kiện "))
    .replace(/^vay (?=(?:toi|minh|thi|con|ban|la|thich)\b)/, "");
  const refersBack = /\b(?:mau|ao|quan|vay|dam|san pham|cai) (?:nay|do|vua roi)\b/.test(categoryText);
  const category = refersBack ? null : categoryFor(categoryText);
  return {
    text, metrics, refersBack, fit: readPreference(text), category, target: findProductMention(question, catalog),
    ownPerson: ownMeasurements.test(text), otherPerson: newPerson.test(text), restart: freshContext.test(text),
    details: detailIntent.test(text), alternative: alternative.test(text), unableToMeasure: uncertain.test(text),
    explicit: mentionsMetrics || sizeIntent.test(text) || Boolean(category && /\b(voc dang|than hinh|dang nguoi|hop dang)\b/.test(text)),
    differentTopic: otherIntent.test(text) && !mentionsMetrics && !chooseSize.test(text),
  };
}

function advance(turn, previous) {
  const switched = turn.restart || turn.otherPerson || (turn.ownPerson && previous?.person === "other");
  const prior = switched ? null : previous;
  const continuing = prior?.active && (turn.fit || turn.target || turn.category || turn.alternative || turn.unableToMeasure || turn.refersBack);
  if (turn.differentTopic || (!turn.explicit && !continuing)) {
    // Keep the SKU for a subsequent size question, without carrying measurements across unrelated topics.
    return { active: false, target: turn.target };
  }

  const metrics = {
    height: turn.metrics.hasHeight ? turn.metrics.height : prior?.metrics?.height ?? null,
    weight: turn.metrics.hasWeight ? turn.metrics.weight : prior?.metrics?.weight ?? null,
  };
  const declined = new Set(prior?.declined ?? []);
  if (turn.unableToMeasure) {
    const namesHeight = /\b(cao|chieu cao)\b/.test(turn.text);
    const namesWeight = /\b(nang|can nang)\b/.test(turn.text);
    if (namesHeight || (!namesHeight && !namesWeight && !/\b(vong|eo|nguc|mong)\b/.test(turn.text) && metrics.height === null)) declined.add("height");
    if (namesWeight || (!namesHeight && !namesWeight && !/\b(vong|eo|nguc|mong)\b/.test(turn.text) && metrics.weight === null)) declined.add("weight");
  }
  const target = turn.target ?? (turn.category || turn.alternative ? null : prior?.target ?? null);
  const category = turn.category ?? (target?.product && categoryFor(normalized(target.product.ten_sp + " " + (target.product.ten_dm ?? ""))))
    ?? prior?.category ?? null;
  return {
    active: true, metrics, target, category, declined,
    person: turn.otherPerson ? "other" : prior?.person ?? "self",
    fit: turn.fit ?? prior?.fit ?? null,
    followUp: Boolean(prior?.active && !turn.target && !turn.category && !turn.alternative),
  };
}

export function hasSizeConversation(question, history = []) {
  const prior = history.filter(item => item.role === "user").slice(-10)
    .reduce((state, item) => advance(inspectTurn(historyText(item), []), state), null);
  return advance(inspectTurn(question, []), prior).active;
}

function preferredSize(entries, fit) {
  if (!fit || !entries.length) return null;
  if (entries.length === 1) return entries[0];
  if (fit === "regular") return entries.reduce((best, item) => item.score < best.score ? item : best);
  const orderedLabels = ["XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL"];
  const sizes = entries.map(entry => String(entry.row.ten_size).toUpperCase().replace(/^2XL$/, "XXL").replace(/^3XL$/, "XXXL"));
  const order = sizes.every(size => /^\d{1,3}$/.test(size)) ? sizes.map(Number) : sizes.map(size => orderedLabels.indexOf(size));
  if (order.includes(-1) || new Set(order).size !== sizes.length) return null;
  const chosen = fit === "loose" ? Math.max(...order) : Math.min(...order);
  return entries[order.indexOf(chosen)];
}

function productDecision(product, rows, decision) {
  const ranked = rankBodyMetrics(rows, decision.metrics);
  const exact = ranked.filter(item => item.score === 0);
  const available = exact.filter(item => inStock(item.row));
  const near = !exact.length ? nearOptions(ranked) : [];
  const facts = { ...decision, product, rows, exact, near, available,
    priority: preferredSize(available.length ? available : near, decision.fit) };
  if (accessory(product)) return { ...facts, kind: "accessory" };
  if (!rows.length) return { ...facts, kind: "no-guide" };
  if (rows.every(row => !inStock(row))) return { ...facts, kind: "sold-out" };
  if (!rows.some(bounds)) return { ...facts, kind: "incomplete-guide" };
  if (decision.missing.length) return { ...facts, kind: "missing" };
  if (available.length) return { ...facts, kind: "exact" };
  if (exact.length) return { ...facts, kind: "exact-unavailable" };
  return { ...facts, kind: near.length ? "near" : "no-near" };
}

export async function adviseSize({ question, history = [], catalog, readGuides, readBatch }) {
  const prior = history.filter(item => item.role === "user").slice(-10)
    .reduce((state, item) => advance(inspectTurn(historyText(item), catalog), state), null);
  const turn = inspectTurn(question, catalog);
  const context = advance(turn, prior);
  if (!context.active) return null;

  const { metrics, target, category } = context;
  const missing = bodyFields.filter(field => metrics[field] === null);
  const decision = { metrics, fit: context.fit, category, followUp: context.followUp, missing, details: turn.details,
    asksPrice: /\b(gia|bao nhieu tien)\b/.test(turn.text),
    declined: missing.filter(field => context.declined.has(field)), alternative: turn.alternative };
  if (target?.status === "found") {
    return productDecision(target.product, await readGuides(target.product.ma_sp), decision);
  }
  if (target) return { ...decision, kind: target.status };
  if (!category) return { ...decision, kind: "ask-product" };
  if (category.key === "accessory") return { ...decision, kind: "accessory" };
  if (missing.length) return { ...decision, kind: "missing" };

  const catalogMatches = catalog.filter(product => !accessory(product) && category.accepts(product));
  const candidates = catalogMatches.slice(0, 50);
  const rows = candidates.length ? await readBatch(candidates.map(product => product.ma_sp)) : [];
  const byProduct = new Map();
  for (const row of rows) {
    const id = String(row.ma_sp);
    if (!byProduct.has(id)) byProduct.set(id, []);
    byProduct.get(id).push(row);
  }
  const options = candidates.map(product => productDecision(product, byProduct.get(String(product.ma_sp)) ?? [], decision))
    .filter(item => ["near", "exact"].includes(item.kind))
    .sort((a, b) => Math.min(...(a.available.length ? a.available : a.near).map(item => item.score)) -
      Math.min(...(b.available.length ? b.available : b.near).map(item => item.score)));

  const mentions = history.filter(item => item.role === "model").slice(-2).map(item => ` ${normalized(historyText(item))} `);
  // Model history is used only as an exclusion hint, never as a source of size or stock facts.
  const unshown = turn.alternative ? options.filter(item =>
    String(item.product.ma_sp) !== String(prior?.target?.product?.ma_sp) &&
    !mentions.some(text => text.includes(` ${normalized(item.product.ten_sp)} `))) : options;
  const pool = unshown[0]?.kind === "exact" ? unshown.filter(item => item.kind === "exact") : unshown;
  return { ...decision, kind: pool.length ? "category" : "category-empty", suggestions: pool.slice(0, 3),
    limitedCatalog: catalogMatches.length > candidates.length, exhaustedAlternatives: turn.alternative && !pool.length && options.length > 0 };
}
