const express = require('express');
const db = require('../config/db');
const productsRoutes = require('./productsRoutes');
const chatRoutes = require('./chatRoutes');
const faqRoutes = require('./faqRoutes');

const router = express.Router();

router.get('/health', async (req, res) => {
  const shouldCheckDb = req.query.checkDb === 'true';
  const response = {
    success: true,
    status: 'ok',
    service: 'batik-riana-kesuma-backend',
    timestamp: new Date().toISOString(),
  };

  if (shouldCheckDb) {
    const dbConnected = await db.checkConnection();
    response.database = dbConnected ? 'connected' : 'disconnected';
    if (!dbConnected) {
      return res.status(503).json({
        ...response,
        success: false,
        status: 'degraded',
      });
    }
  }

  return res.status(200).json(response);
});

router.use('/products', productsRoutes);
router.use('/chat', chatRoutes);
router.use('/faqs', faqRoutes);

module.exports = router;
