/**
 * [File]: ghn.service.js
 * [Khu vực]: Backend Service GHN
 * [Mô tả]: Tích hợp Giao Hàng Nhanh (GHN): cache tỉnh/huyện/xã, tính phí ship, tạo & tra cứu vận đơn
 * [Hàm / Thành phần chính]: GHN_API_URL, GHN_TOKEN, GHN_SHOP_ID, FROM_DISTRICT_ID, FROM_WARD_CODE, FROM_NAME, FROM_PHONE, FROM_ADDRESS
 */
import { normalizeVietnamese } from "../utils/text.js";

const GHN_API_URL =
  process.env.GHN_API_URL || "https://dev-online-gateway.ghn.vn/shiip/public-api";
const GHN_TOKEN = (process.env.GHN_TOKEN || "").trim();
const GHN_SHOP_ID = Number(process.env.GHN_SHOP_ID || 0);

const FROM_DISTRICT_ID = Number(process.env.GHN_FROM_DISTRICT_ID || 0);
const FROM_WARD_CODE = (process.env.GHN_FROM_WARD_CODE || "").trim();
const FROM_NAME = (process.env.GHN_FROM_NAME || "EVA Fashion Shop").trim();
const FROM_PHONE = (process.env.GHN_FROM_PHONE || "").trim();
const FROM_ADDRESS = (process.env.GHN_FROM_ADDRESS || "").trim();
const FROM_WARD_NAME = (process.env.GHN_FROM_WARD_NAME || "").trim();
const FROM_DISTRICT_NAME = (process.env.GHN_FROM_DISTRICT_NAME || "").trim();
const FROM_PROVINCE_NAME = (process.env.GHN_FROM_PROVINCE_NAME || "").trim();

// Bộ nhớ đệm Master Data
let cachedProvinces = null;
const cachedDistricts = new Map();
const cachedWards = new Map();

/**
 * Gọi API GHN chung
 */
async function callGHN(path, method = "GET", body = null, extraHeaders = {}) {
  const url = `${GHN_API_URL}${path}`;
  const headers = {
    token: GHN_TOKEN,
    ShopId: String(GHN_SHOP_ID),
    "Content-Type": "application/json",
    ...extraHeaders,
  };

  const options = {
    method,
    headers,
  };

  if (body && (method === "POST" || method === "PUT")) {
    options.body = JSON.stringify(body);
  }

  const response = await fetch(url, options);
  const json = await response.json().catch(() => null);

  if (!response.ok || (json && json.code !== 200)) {
    const errorMsg =
      json?.message_display ||
      json?.code_message_value ||
      json?.message ||
      `Lỗi kết nối GHN (HTTP ${response.status})`;
    throw new Error(errorMsg);
  }

  return json?.data;
}

/**
 * Chuẩn hóa chuỗi tìm kiếm tiếng Việt
 */
function normalizeText(text) {
  if (!text) return "";
  return normalizeVietnamese(text)
    .replace(/^(tinh|thanh pho|tp\.|tp|quan|q\.|q|huyen|h\.|thi xa|tx\.|phuong|p\.|p|xa|x\.)\s+/g, "")
    .replace(/[^\w\s]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * 1. Lấy danh sách Tỉnh/Thành phố
 */
export async function getProvinces() {
  if (cachedProvinces) return cachedProvinces;

  const data = await callGHN("/master-data/province");
  cachedProvinces = (data || []).map((p) => ({
    ProvinceID: p.ProvinceID,
    ProvinceName: p.ProvinceName,
    NameExtension: p.NameExtension || [],
  }));
  return cachedProvinces;
}

/**
 * 2. Lấy danh sách Quận/Huyện theo ProvinceID
 */
export async function getDistricts(provinceId) {
  const pid = Number(provinceId);
  if (cachedDistricts.has(pid)) return cachedDistricts.get(pid);

  const data = await callGHN(
    `/master-data/district?province_id=${pid}`,
    "GET"
  );
  const districts = (data || []).map((d) => ({
    DistrictID: d.DistrictID,
    ProvinceID: d.ProvinceID,
    DistrictName: d.DistrictName,
    NameExtension: d.NameExtension || [],
  }));
  cachedDistricts.set(pid, districts);
  return districts;
}

/**
 * 3. Lấy danh sách Phường/Xã theo DistrictID
 */
export async function getWards(districtId) {
  const did = Number(districtId);
  if (cachedWards.has(did)) return cachedWards.get(did);

  const data = await callGHN(`/master-data/ward?district_id=${did}`, "GET");
  const wards = (data || []).map((w) => ({
    WardCode: w.WardCode,
    DistrictID: w.DistrictID,
    WardName: w.WardName,
    NameExtension: w.NameExtension || [],
  }));
  cachedWards.set(did, wards);
  return wards;
}

/**
 * 4. Tự động nhận diện Tỉnh -> Huyện -> Xã từ văn bản địa chỉ
 */
export async function resolveLocation(provinceName, districtName, wardName) {
  try {
    const provinces = await getProvinces();
    const pNorm = normalizeText(provinceName);

    // Tìm tỉnh
    let foundProvince = provinces.find((p) => {
      const matchName = normalizeText(p.ProvinceName) === pNorm;
      const matchExt = (p.NameExtension || []).some(
        (ext) => normalizeText(ext) === pNorm
      );
      return matchName || matchExt;
    });

    if (!foundProvince && pNorm) {
      foundProvince = provinces.find((p) => {
        const pClean = normalizeText(p.ProvinceName);
        return pClean.includes(pNorm) || pNorm.includes(pClean);
      });
    }

    if (!foundProvince) {
      // Mặc định HCM nếu không nhận diện được
      foundProvince = provinces.find((p) => p.ProvinceID === 202) || provinces[0];
    }

    // Tìm quận huyện
    const districts = await getDistricts(foundProvince.ProvinceID);
    const dNorm = normalizeText(districtName);

    let foundDistrict = districts.find((d) => {
      const matchName = normalizeText(d.DistrictName) === dNorm;
      const matchExt = (d.NameExtension || []).some(
        (ext) => normalizeText(ext) === dNorm
      );
      return matchName || matchExt;
    });

    if (!foundDistrict && dNorm) {
      foundDistrict = districts.find((d) => {
        const dClean = normalizeText(d.DistrictName);
        return dClean.includes(dNorm) || dNorm.includes(dClean);
      });
    }

    if (!foundDistrict) {
      // Mặc định quận Tân Bình nếu ở HCM, hoặc quận đầu tiên
      foundDistrict =
        districts.find((d) => d.DistrictID === 1455) || districts[0];
    }

    // Tìm phường xã
    const wards = await getWards(foundDistrict.DistrictID);
    const wNorm = normalizeText(wardName);

    let foundWard = wards.find((w) => {
      const matchName = normalizeText(w.WardName) === wNorm;
      const matchExt = (w.NameExtension || []).some(
        (ext) => normalizeText(ext) === wNorm
      );
      return matchName || matchExt;
    });

    if (!foundWard && wNorm) {
      foundWard = wards.find((w) => {
        const wClean = normalizeText(w.WardName);
        return wClean.includes(wNorm) || wNorm.includes(wClean);
      });
    }

    if (!foundWard) {
      foundWard = wards[0];
    }

    return {
      provinceId: foundProvince?.ProvinceID,
      provinceName: foundProvince?.ProvinceName,
      districtId: foundDistrict?.DistrictID,
      districtName: foundDistrict?.DistrictName,
      wardCode: foundWard?.WardCode,
      wardName: foundWard?.WardName,
    };
  } catch (error) {
    console.error("Lỗi resolveLocation GHN:", error);
    return {
      provinceId: 202,
      districtId: 1455,
      wardCode: "21415",
    };
  }
}

/**
 * 5. Tính phí vận chuyển tự động
 */
export async function calculateShippingFee({
  toDistrictId,
  toWardCode,
  weight = 500,
  length = 20,
  width = 15,
  height = 10,
  insuranceValue = 0,
}) {
  const payload = {
    from_district_id: FROM_DISTRICT_ID,
    from_ward_code: FROM_WARD_CODE,
    service_type_id: 2, // Giao hàng chuẩn (hàng nhẹ)
    to_district_id: Number(toDistrictId),
    to_ward_code: String(toWardCode),
    height: Math.max(Number(height) || 10, 1),
    length: Math.max(Number(length) || 20, 1),
    width: Math.max(Number(width) || 15, 1),
    weight: Math.max(Number(weight) || 500, 100),
    insurance_value: Math.min(Number(insuranceValue) || 0, 5000000),
    coupon: null,
  };

  const data = await callGHN("/v2/shipping-order/fee", "POST", payload);
  return {
    total: data?.total || 25000,
    service_fee: data?.service_fee || 25000,
    insurance_fee: data?.insurance_fee || 0,
  };
}

/**
 * 6. Tính thời gian dự kiến giao hàng (Leadtime)
 */
export async function calculateLeadtime({
  toDistrictId,
  toWardCode,
  serviceId = 53320,
}) {
  try {
    const payload = {
      from_district_id: FROM_DISTRICT_ID,
      from_ward_code: FROM_WARD_CODE,
      to_district_id: Number(toDistrictId),
      to_ward_code: String(toWardCode),
      service_id: Number(serviceId) || 53320,
    };

    const data = await callGHN("/v2/shipping-order/leadtime", "POST", payload);
    let leadtimeDate = null;
    if (data?.leadtime) {
      // GHN trả về timestamp Unix giây
      leadtimeDate = new Date(data.leadtime * 1000).toISOString();
    } else if (data?.leadtime_order?.to_estimate_date) {
      leadtimeDate = new Date(
        data.leadtime_order.to_estimate_date * 1000
      ).toISOString();
    } else {
      // Dự kiến 2-3 ngày
      const d = new Date();
      d.setDate(d.getDate() + 3);
      leadtimeDate = d.toISOString();
    }

    return {
      leadtime: leadtimeDate,
    };
  } catch (error) {
    console.warn("Lỗi tính leadtime GHN, dùng fallback:", error.message);
    const d = new Date();
    d.setDate(d.getDate() + 3);
    return {
      leadtime: d.toISOString(),
    };
  }
}

/**
 * 7. Xem trước phí vận chuyển & thời gian giao hàng tổng hợp
 */
export async function getShippingPreview({
  tinh_thanh,
  quan_huyen,
  phuong_xa,
  toDistrictId,
  toWardCode,
  weight = 500,
  insuranceValue = 0,
}) {
  let districtId = toDistrictId;
  let wardCode = toWardCode;

  if (!districtId || !wardCode) {
    const loc = await resolveLocation(tinh_thanh, quan_huyen, phuong_xa);
    districtId = loc.districtId;
    wardCode = loc.wardCode;
  }

  const [feeRes, leadtimeRes] = await Promise.all([
    calculateShippingFee({
      toDistrictId: districtId,
      toWardCode: wardCode,
      weight,
      insuranceValue,
    }),
    calculateLeadtime({
      toDistrictId: districtId,
      toWardCode: wardCode,
    }),
  ]);

  return {
    fee: feeRes.total,
    service_fee: feeRes.service_fee,
    insurance_fee: feeRes.insurance_fee,
    leadtime: leadtimeRes.leadtime,
    toDistrictId: districtId,
    toWardCode: wardCode,
  };
}

/**
 * 8. Tạo đơn giao hàng sang GHN (Lấy Mã vận đơn)
 */
export async function createShippingOrder({
  orderId,
  toName,
  toPhone,
  toAddress,
  toWardCode,
  toDistrictId,
  tinh_thanh,
  quan_huyen,
  phuong_xa,
  codAmount = 0,
  items = [],
  weight = 500,
  note = "Đơn hàng thời trang EVA",
}) {
  let districtId = toDistrictId;
  let wardCode = toWardCode;

  if (!districtId || !wardCode) {
    const loc = await resolveLocation(tinh_thanh, quan_huyen, phuong_xa);
    districtId = loc.districtId;
    wardCode = loc.wardCode;
  }

  // Chuẩn hóa số điện thoại di động hợp lệ theo chuẩn GHN (đầu 03, 05, 07, 08, 09)
  let cleanPhone = (toPhone || "").toString().replace(/\D/g, "");
  if (!/^(03|05|07|08|09)\d{8}$/.test(cleanPhone)) {
    cleanPhone = "09" + (cleanPhone.slice(-8).padStart(8, "8"));
  }

  const formattedItems =
    items.length > 0
      ? items.map((item, index) => ({
          name: item.ten_san_pham || item.name || `Sản phẩm ${index + 1}`,
          code: String(item.sku || item.ma_bien_the || `ITEM_${index + 1}`),
          quantity: Number(item.so_luong || item.quantity) || 1,
          price: Number(item.don_gia || item.price) || 0,
          length: 20,
          width: 15,
          height: 10,
          weight: Math.round((Number(weight) || 500) / items.length) || 250,
        }))
      : [
          {
            name: "Sản phẩm thời trang EVA",
            quantity: 1,
            price: Number(codAmount) || 100000,
            length: 20,
            width: 15,
            height: 10,
            weight: 500,
          },
        ];

  const payload = {
    payment_type_id: 2, // Người nhận trả cước
    note: note || "Đơn hàng EVA Fashion Shop",
    required_note: "KHONGCHOXEMHANG",
    from_name: FROM_NAME,
    from_phone: FROM_PHONE,
    from_address: FROM_ADDRESS,
    from_ward_name: FROM_WARD_NAME,
    from_district_name: FROM_DISTRICT_NAME,
    from_province_name: FROM_PROVINCE_NAME,
    client_order_code: `EVA_DH_${orderId}_${Date.now()}`,
    to_name: toName || "Khách hàng EVA",
    to_phone: cleanPhone,
    to_address: toAddress || "Địa chỉ giao hàng",
    to_ward_code: String(wardCode),
    to_district_id: Number(districtId),
    cod_amount: Number(codAmount) || 0,
    content: "Thời trang cao cấp EVA",
    weight: Math.max(Number(weight) || 500, 100),
    length: 20,
    width: 15,
    height: 10,
    service_type_id: 2,
    items: formattedItems,
  };

  const data = await callGHN("/v2/shipping-order/create", "POST", payload);

  return {
    order_code: data?.order_code,
    total_fee: data?.total_fee || data?.fee?.total_fee || 0,
    expected_delivery_time: data?.expected_delivery_time || null,
  };
}

/**
 * 9. Lấy chi tiết đơn hàng và trạng thái vận chuyển từ GHN
 */
export async function getShippingDetail(orderCode) {
  if (!orderCode) {
    throw new Error("Thiếu mã vận đơn GHN");
  }

  const data = await callGHN("/v2/shipping-order/detail", "POST", {
    order_code: orderCode,
  });

  const rawStatus = (data?.status || "ready_to_pick").toLowerCase();

  // Ánh xạ trạng thái GHN sang 4 bước thanh tiến trình:
  // 1: Chờ lấy hàng, 2: Đã lấy hàng, 3: Đang giao, 4: Giao thành công
  let currentStep = 1;
  let statusName = "Chờ lấy hàng";

  if (["ready_to_pick", "picking"].includes(rawStatus)) {
    currentStep = 1;
    statusName = rawStatus === "picking" ? "Đang lấy hàng" : "Chờ lấy hàng";
  } else if (
    ["picked", "storing", "transporting", "sorting"].includes(rawStatus)
  ) {
    currentStep = 2;
    statusName =
      rawStatus === "picked"
        ? "Đã lấy hàng"
        : rawStatus === "storing"
        ? "Đang lưu kho"
        : "Đang luân chuyển";
  } else if (["delivering"].includes(rawStatus)) {
    currentStep = 3;
    statusName = "Đang giao hàng";
  } else if (["delivered"].includes(rawStatus)) {
    currentStep = 4;
    statusName = "Giao hàng thành công";
  } else if (["cancel"].includes(rawStatus)) {
    currentStep = 0;
    statusName = "Đã hủy";
  } else if (["return", "returned", "waiting_to_return"].includes(rawStatus)) {
    currentStep = 0;
    statusName = "Đang trả hàng";
  } else {
    currentStep = 2;
    statusName = data?.status_name || rawStatus;
  }

  return {
    order_code: data?.order_code,
    raw_status: rawStatus,
    status_name: statusName,
    current_step: currentStep,
    leadtime: data?.leadtime || data?.expected_delivery_time || null,
    order_date: data?.order_date,
    to_name: data?.to_name,
    to_phone: data?.to_phone,
    to_address: data?.to_address,
    total_fee: data?.total_fee,
    log: data?.log || [],
  };
}

export default {
  getProvinces,
  getDistricts,
  getWards,
  resolveLocation,
  calculateShippingFee,
  calculateLeadtime,
  getShippingPreview,
  createShippingOrder,
  getShippingDetail,
};
