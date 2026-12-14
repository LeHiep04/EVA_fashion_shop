
import {
  createCheckoutOrder,
  getShippingCheckoutCapabilities,
  resolveCheckoutIntent,
} from "../services/checkout.service.js";
import { createShippingQuote } from "../services/shipping-quote.service.js";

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
    const shipping = await getShippingCheckoutCapabilities(addresses.capabilities.schema_ready);

    return res.json({
      success: true,
      ...addresses,
      capabilities: { ...addresses.capabilities, ...shipping },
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

export const quoteShipping = async (req, res, next) => {
  try {
    if (req.body?.phuong_thuc === "BANKING") res.set("Cache-Control", "private, no-store").vary("Authorization");
    const data = await createShippingQuote(req.user.ma_tk, req.body);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const createOrder = async (req, res, next) => {
  const banking = req.body?.phuong_thuc === "BANKING";
  try {
    res.set("Cache-Control", "private, no-store").vary("Authorization");
    const order = await createCheckoutOrder(req.user.ma_tk, req.body, req.get("Idempotency-Key"));

    return res.status(order.replayed || order.payment?.replayed ? 200 : 201).json({
      success: true,
      message: "Đặt hàng thành công.",
      data: order,
    });
  } catch (error) {
    if (error.pricing || error.shippingQuoteRequired) {
      return res.status(409).json({
        success: false,
        message: error.message,
        pricing: error.pricing,
        ...(banking && error.pricing && { pricing_exact: error.pricing }),
        ...(error.code === "SHIPPING_QUOTE_CHANGED" && { code: error.code }),
        ...(error.shippingQuoteRequired && { shipping_quote_required: true }),
      });
    }
    next(error);
  }
};

export const recoverOrder = async (req, res, next) => {
  res.set("Cache-Control", "private, no-store").vary("Authorization");
  try {
    const data = await resolveCheckoutIntent(req.user.ma_tk, req.get("Idempotency-Key"));
    return res.json({ success: true, data });
  } catch (error) { next(error); }
};
