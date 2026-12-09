const express = require('express');
const productControllers = require('../controllers/productControllers');
const {
  validateProductIdParam,
  validateRecommendationQuery,
} = require('../middlewares/validationRequest');

const router = express.Router();

router.get('/', validateRecommendationQuery, productControllers.getAllRecommendations);
router.get(
  '/:id',
  validateProductIdParam,
  validateRecommendationQuery,
  productControllers.getProductRecommendations
);

module.exports = router;
