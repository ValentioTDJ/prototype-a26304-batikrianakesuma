const express = require('express');
const faqControllers = require('../controllers/faqControllers');
const {
  validateFaqQuery,
  validateFaqIdParam,
} = require('../middlewares/validationRequest');

const router = express.Router();

router.get('/', validateFaqQuery, faqControllers.getFaqs);
router.get('/topics', faqControllers.getFaqTopics);
router.get('/:id', validateFaqIdParam, faqControllers.getFaqById);

module.exports = router;
