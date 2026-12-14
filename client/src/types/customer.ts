/**
 * [File]: customer.ts
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module customer.ts trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: Module cấu hình / kiểu dữ liệu
 */

export interface Customer {
  ma_kh: number;
  ma_tk?: number;
  ho_ten: string;
  so_dien_thoai: string | null;
  gioi_tinh: string | null;
  ngay_sinh: string | null;
  tong_don: number;
}

export interface CustomerAddress {
  ma_dia_chi: number;
  nguoi_nhan: string;
  so_dien_thoai: string;
  dia_chi_chi_tiet: string;
  phuong_xa: string;
  quan_huyen: string;
  tinh_thanh: string;
  mac_dinh: number | boolean;
}

export interface CustomerOrder {
  ma_dh: number;
  ngay_dat: string;
  tam_tinh: number | string;
  tien_giam: number | string;
  phi_van_chuyen: number | string;
  tong_tien: number | string;
  trang_thai: string;
}

export interface CustomerDetail extends Customer {
  dia_chi: CustomerAddress[];
  don_hang: CustomerOrder[];
}

export interface CustomerStats {
  tong_khach_hang: number;
}
