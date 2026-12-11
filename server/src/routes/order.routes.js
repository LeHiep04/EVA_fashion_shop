
import express from "express";

import {
  getOrders,
  getOrderById,
  getOrderStats,
  updateOrderStatus,
  getMyOrders,
  getMyOrderById,
  cancelMyOrder,
} from "../controllers/order.controller.js";
import {
  cancelOrderShipment, createOrderShipment, getOrderShipment, getOrderShipmentCancelAttempt,
  listOrderShipments, reconcileOrderShipment, reconcileOrderShipmentCancelAttempt,
} from "../controllers/shipment.controller.js";

import {
  authenticateToken,
  authorizeRoles,
} from "../middlewares/auth.middleware.js";

const router = express.Router();
router.use("/my", (_req, res, next) => { res.set("Cache-Control", "private, no-store"); next(); });

// API dành cho khách hàng
router.get(
  "/my",
  authenticateToken,
  authorizeRoles("CUSTOMER"),
  getMyOrders
);

router.get(
  "/my/:id",
  authenticateToken,
  authorizeRoles("CUSTOMER"),
  getMyOrderById
);
router.post("/my/:id/cancel", authenticateToken, authorizeRoles("CUSTOMER"), cancelMyOrder);

// API dành cho quản trị viên
router.get(
  "/stats",
  authenticateToken,
  authorizeRoles("ADMIN"),
  getOrderStats
);

router.get(
  "/",
  authenticateToken,
  authorizeRoles("ADMIN"),
  getOrders
);

router.get(
  "/:id",
  authenticateToken,
  authorizeRoles("ADMIN"),
  getOrderById
);

router.use("/:id/shipments", authenticateToken, authorizeRoles("ADMIN"), express.json({ limit: "1mb" }));

router.post("/:id/shipments", createOrderShipment);
router.get("/:id/shipments", listOrderShipments);
router.get("/:id/shipments/:shipmentId", getOrderShipment);
router.post("/:id/shipments/:shipmentId/reconcile", reconcileOrderShipment);
router.post("/:id/shipments/:shipmentId/cancel", cancelOrderShipment);
router.get("/:id/shipments/:shipmentId/cancel-attempts/:requestId", getOrderShipmentCancelAttempt);
router.post("/:id/shipments/:shipmentId/cancel-attempts/:requestId/reconcile", reconcileOrderShipmentCancelAttempt);

router.patch(
  "/:id/status",
  authenticateToken,
  authorizeRoles("ADMIN"),
  updateOrderStatus
);

export default router;
