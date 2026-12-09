const express = require('express');
const productControllers = require('../controllers/productControllers');
const {
  validateProductQuery,
  validateProductIdParam,
  validateRecommendationQuery,
} = require('../middlewares/validationRequest');

const router = express.Router();

router.get('/', validateProductQuery, productControllers.getProducts);
router.get(
  '/:id/recommendations',
  validateProductIdParam,
  validateRecommendationQuery,
  productControllers.getProductRecommendations
);
router.get('/:id', validateProductIdParam, productControllers.getProductById);

module.exports = router;
