import { getDistricts, getProvinces, getWards, invalidLocation } from "../services/ghn.service.js";

function versionFromQuery(value = "2") {
  if (value === "1" || value === "2") return Number(value);
  throw invalidLocation("Phiên bản địa chỉ phải là 1 hoặc 2.");
}

export async function listProvinces(req, res, next) {
  try {
    const data = await getProvinces(versionFromQuery(req.query.version));
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function listDistricts(req, res, next) {
  try {
    const data = await getDistricts(req.params.provinceId);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

export async function listWards(req, res, next) {
  try {
    const data = await getWards(versionFromQuery(req.query.version), req.params.provinceId, req.query.district_id);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
}
