/**
 * [File]: shipping.controller.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module shipping.controller.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: getProvinces, data, getDistricts, getWards, calculateFee, preview, trackOrder, detail
 */
import db from "../config/database.js";
import ghnService from "../services/ghn.service.js";

/**
 * Lấy danh sách Tỉnh/Thành từ GHN
 */
export const getProvinces = async (req, res, next) => {
  try {
    const data = await ghnService.getProvinces();
    res.json({
      success: true,
      data,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Lấy danh sách Quận/Huyện theo ProvinceID từ GHN
 */
export const getDistricts = async (req, res, next) => {
  try {
    const { provinceId } = req.params;
    const data = await ghnService.getDistricts(provinceId);
    res.json({
      success: true,
      data,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Lấy danh sách Phường/Xã theo DistrictID từ GHN
 */
export const getWards = async (req, res, next) => {
  try {
    const { districtId } = req.params;
    const data = await ghnService.getWards(districtId);
    res.json({
      success: true,
      data,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Tính phí vận chuyển tự động và thời gian dự kiến giao hàng qua GHN
 */
export const calculateFee = async (req, res, next) => {
  try {
    const {
      ma_dia_chi,
      tinh_thanh,
      quan_huyen,
      phuong_xa,
      toDistrictId,
      toWardCode,
      weight = 500,
      insuranceValue = 0,
    } = req.body;

    let targetProvince = tinh_thanh;
    let targetDistrict = quan_huyen;
    let targetWard = phuong_xa;
    let targetDistrictId = toDistrictId;
    let targetWardCode = toWardCode;

    // Nếu truyền ma_dia_chi, lấy thông tin từ sổ địa chỉ của khách hàng
    if (ma_dia_chi) {
      const [addresses] = await db.query(
        `SELECT tinh_thanh, quan_huyen, phuong_xa FROM dia_chi WHERE ma_dia_chi = ?`,
        [Number(ma_dia_chi)]
      );

      if (addresses.length > 0) {
        targetProvince = addresses[0].tinh_thanh;
        targetDistrict = addresses[0].quan_huyen;
        targetWard = addresses[0].phuong_xa;
      }
    }

    if (!targetDistrictId && !targetDistrict && !targetProvince) {
      return res.status(400).json({
        success: false,
        message: "Vui lòng cung cấp địa chỉ nhận hàng để tính phí vận chuyển.",
      });
    }

    const preview = await ghnService.getShippingPreview({
      tinh_thanh: targetProvince,
      quan_huyen: targetDistrict,
      phuong_xa: targetWard,
      toDistrictId: targetDistrictId,
      toWardCode: targetWardCode,
      weight,
      insuranceValue,
    });

    res.json({
      success: true,
      data: {
        phi_van_chuyen: preview.fee,
        thoi_gian_du_kien: preview.leadtime,
        district_id: preview.toDistrictId,
        ward_code: preview.toWardCode,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Lấy trạng thái theo dõi đơn hàng GHN (Tracking)
 */
export const trackOrder = async (req, res, next) => {
  try {
    const { orderCode } = req.params;

    if (!orderCode) {
      return res.status(400).json({
        success: false,
        message: "Mã vận đơn không hợp lệ.",
      });
    }

    const detail = await ghnService.getShippingDetail(orderCode);

    res.json({
      success: true,
      data: detail,
    });
  } catch (error) {
    next(error);
  }
};
