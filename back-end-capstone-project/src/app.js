const express = require('express');
const cors = require('cors');
const env = require('./config/env');
const routes = require('./routes');
const { notFoundHandler, errorHandler } = require('./middlewares/errorHandler');

const app = express();

const corsOptions = {
  origin: (origin, callback) => {
    if (!origin || env.corsOrigins.includes('*') || env.corsOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-API-Key'],
};

app.use(cors(corsOptions));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

app.get('/', (req, res) => {
  res.status(200).json({
    success: true,
    service: 'Batik Riana Kesuma Digital Storefront & Chatbot Gateway API',
    version: 'v1',
    endpoints: {
      health: '/health',
      apiHealth: '/api/v1/health',
      products: '/api/v1/products',
      productDetail: '/api/v1/products/:id',
      chat: '/api/v1/chat',
      faqs: '/api/v1/faqs',
      faqTopics: '/api/v1/faqs/topics',
      faqDetail: '/api/v1/faqs/:id',
    },
  });
});

app.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    status: 'ok',
    service: 'batik-riana-kesuma-backend',
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/v1', routes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
