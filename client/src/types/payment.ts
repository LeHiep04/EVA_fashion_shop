export interface ExactPricing {
  tam_tinh: string;
  tien_giam: string;
  phi_van_chuyen: string;
  tong_tien: string;
  chi_tiet: { ma_bien_the: string; so_luong: number; don_gia: string; ma_flash_sale: string | null }[];
}

export interface BankingDraft {
  phuong_thuc: "BANKING";
  ma_dia_chi: number;
  ma_voucher: number | null;
  items: { ma_bien_the: number; so_luong: number }[];
  ghi_chu: string;
  quote_id: string;
  expected_pricing: ExactPricing;
}

export interface PaymentSnapshot {
  orderId: string;
  requestId: string;
  amount: string;
  state: string;
  orderStatus: string;
  paymentStatus: string;
  serverTime: number;
  expiresAt: number;
  instructions?: { bank: string; beneficiary: string; account: string; content: string; image: string | null; live: boolean };
}
