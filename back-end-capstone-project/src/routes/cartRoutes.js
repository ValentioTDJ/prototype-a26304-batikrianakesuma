const express = require('express');
const cartControllers = require('../controllers/cartControllers');
const {
  validateSessionId,
  validateAddCartItem,
  validateCartItemIdParam,
  validateUpdateCartItem,
} = require('../middlewares/validationRequest');

const router = express.Router();

router.get('/', validateSessionId, cartControllers.getCart);
router.post('/items', validateSessionId, validateAddCartItem, cartControllers.addCartItem);
router.patch(
  '/items/:itemId',
  validateSessionId,
  validateCartItemIdParam,
  validateUpdateCartItem,
  cartControllers.updateCartItem
);
router.delete(
  '/items/:itemId',
  validateSessionId,
  validateCartItemIdParam,
  cartControllers.removeCartItem
);
router.delete('/', validateSessionId, cartControllers.clearCart);

module.exports = router;
