import type { TryOnCategory } from "../types/tryOn";

export function inferTryOnCategory(
  categoryName?: string,
  productName = ""
): TryOnCategory {
  const normalize = (value: string) =>
    value.normalize("NFC").trim().toLocaleLowerCase("vi");

  const category = normalize(categoryName ?? "");
  const name = normalize(productName);

  const categories: Record<string, TryOnCategory> = {
    "áo": "tops",
    "áo thun": "tops",
    "áo khoác": "tops",
    "blazer": "tops",
    "quần": "bottoms",
    "chân váy": "bottoms",
    "váy liền": "one-pieces",
    "đầm": "one-pieces",
  };

  if (Object.hasOwn(categories, category)) {
    return categories[category];
  }

  if (category === "váy" || !category) {
    if (/^chân váy(?:\s|$)/u.test(name)) {
      return "bottoms";
    }

    if (/^(váy liền|đầm)(?:\s|$)/u.test(name)) {
      return "one-pieces";
    }
  }

  if (!category) {
    if (/^(áo|hoodie|blazer)(?:\s|$)/u.test(name)) {
      return "tops";
    }

    if (/^quần(?:\s|$)/u.test(name)) {
      return "bottoms";
    }
  }

  return "auto";
}