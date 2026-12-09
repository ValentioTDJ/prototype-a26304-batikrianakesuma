const express = require('express');
const checkoutControllers = require('../controllers/checkoutControllers');
const {
  validateSessionId,
  validateCheckoutRequest,
  validateOrderCodeParam,
} = require('../middlewares/validationRequest');

const router = express.Router();

router.post('/', validateSessionId, validateCheckoutRequest, checkoutControllers.createDummyCheckout);
router.get('/orders', validateSessionId, checkoutControllers.getOrders);
router.get('/orders/:orderCode', validateOrderCodeParam, checkoutControllers.getOrderDetail);

module.exports = router;
