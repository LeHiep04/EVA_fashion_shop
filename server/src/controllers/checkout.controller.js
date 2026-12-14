/**
 * [File]: checkout.controller.js
 * [Khu vực]: Hệ thống
 * [Mô tả]: Module checkout.controller.js trong hệ thống EVA Fashion Shop
 * [Hàm / Thành phần chính]: getMyAddresses, addresses, addMyAddress, address, editMyAddress, removeMyAddress, chooseDefaultAddress, createOrder
 */

import {
  createCheckoutOrder,
} from "../services/checkout.service.js";

import {
  getAddresses,
  createAddress,
  updateAddress,
  deleteAddress,
  setDefaultAddress,
} from "../services/address.service.js";

export const getMyAddresses = async (req, res, next) => {
  try {
    const addresses = await getAddresses(req.user.ma_tk);

    return res.json({
      success: true,
      data: addresses,
    });
  } catch (error) {
    next(error);
  }
};

export const addMyAddress = async (req, res, next) => {
  try {
    const address = await createAddress(req.user.ma_tk, req.body);

    return res.status(201).json({
      success: true,
      message: "Thêm địa chỉ thành công.",
      data: address,
    });
  } catch (error) {
    next(error);
  }
};

export const editMyAddress = async (req, res, next) => {
  try {
    const address = await updateAddress(
      req.user.ma_tk,
      req.params.id,
      req.body
    );

    return res.json({
      success: true,
      message: "Cập nhật địa chỉ thành công.",
      data: address,
    });
  } catch (error) {
    next(error);
  }
};

export const removeMyAddress = async (req, res, next) => {
  try {
    await deleteAddress(req.user.ma_tk, req.params.id);

    return res.json({
      success: true,
      message: "Xóa địa chỉ thành công.",
    });
  } catch (error) {
    next(error);
  }
};

export const chooseDefaultAddress = async (req, res, next) => {
  try {
    await setDefaultAddress(req.user.ma_tk, req.params.id);

    return res.json({
      success: true,
      message: "Đã đặt địa chỉ mặc định.",
    });
  } catch (error) {
    next(error);
  }
};

export const createOrder = async (req, res, next) => {
  try {
    const order = await createCheckoutOrder(req.user.ma_tk, req.body);

    return res.status(201).json({
      success: true,
      message: "Đặt hàng thành công.",
      data: order,
    });
  } catch (error) {
    next(error);
  }
};
