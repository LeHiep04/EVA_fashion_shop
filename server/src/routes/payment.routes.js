import express from "express";
import { authenticateToken, authorizeRoles } from "../middlewares/auth.middleware.js";
import { getPaymentRequest } from "../services/payment-request.service.js";

const router = express.Router();
router.use(authenticateToken, authorizeRoles("CUSTOMER"));

function readPayment(withInstructions) {
  return async (req, res, next) => {
    try {
      const data = await getPaymentRequest(req.user.ma_tk, req.params.id, withInstructions);
      res.json({ success: true, data });
    } catch (error) {
      next(error);
    }
  };
}

router.get("/orders/:id/request", readPayment(true));
router.get("/orders/:id/status", readPayment(false));

export default router;
