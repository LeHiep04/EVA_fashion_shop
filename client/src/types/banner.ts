export interface Banner {
  id: number;
  image_url: string;
  title: string;
  eyebrow: string;
  description: string;
  button: string;
  link: string;
}

export type BannerVisibility = "VISIBLE" | "HIDDEN";

export interface AdminBanner extends Banner {
  thu_tu: number;
  trang_thai: BannerVisibility;
}
export const MAX_BANNER_ORDER = 4_294_967_295;

