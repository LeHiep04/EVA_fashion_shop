export function foldVietnamese(value) {
  return String(value ?? "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");
}

export function normalizeProductText(value) {
  return foldVietnamese(value).replace(/[^a-z0-9]+/g, " ").trim();
}

export function findProductMention(text, products) {
  const normalized = normalizeProductText(text);
  const ids = new Set([...normalized.matchAll(/\b(?:ma san pham|ma sp|ma|id)\s*(\d+)\b|\b(?:san pham|sp)\s+(\d+)\b/g)]
    .map(match => (match[1] ?? match[2]).replace(/^0+(?=\d)/, "")));
  if (ids.size > 1) return { status: "ambiguous", product: null };
  if (ids.size) {
    const product = products.find(item => ids.has(String(item.ma_sp)));
    return product ? { status: "found", product } : { status: "not_found", product: null };
  }

  const matches = products.map(product => ({ product, name: normalizeProductText(product.ten_sp) }))
    .filter(({ name }) => name.length >= 7 && (` ${normalized} `).includes(` ${name} `));
  // A shorter catalog name contained wholly in a more specific name is not a second mention.
  const specific = matches.filter(item => !matches.some(other =>
    other.name.length > item.name.length && (` ${other.name} `).includes(` ${item.name} `) &&
    !(` ${normalized.replaceAll(other.name, " ")} `).includes(` ${item.name} `)));
  if (specific.length === 1) return { status: "found", product: specific[0].product };
  return specific.length > 1 ? { status: "ambiguous", product: null } : null;
}
