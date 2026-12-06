const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');

const SAMPLE_PRODUCTS = [
  {
    id: 'PRD-001',
    name: 'Kebaya Encim Bordir Parang',
    category: 'Kebaya',
    price: 1250000,
    material: 'Sutra Organza',
    motif: 'Parang Kusumo',
    color: 'Maroon',
    sizes: ['S', 'M', 'L', 'XL'],
    care_instructions: 'Dry clean atau cuci tangan lembut dengan lerak.',
    description: 'Kebaya encim formal dengan detail bordir halus untuk acara resmi.',
    image_url: 'https://res.cloudinary.com/demo/image/upload/kebaya-1.jpg',
    is_dummy: false,
    created_at: '2026-11-15T10:00:00.000Z',
    updated_at: '2026-11-15T10:00:00.000Z',
  },
  {
    id: 'PRD-002',
    name: 'Kebaya Kartini Sutra Mega Mendung',
    category: 'Kebaya',
    price: 1850000,
    material: 'Sutra ATBM',
    motif: 'Mega Mendung',
    color: 'Navy',
    sizes: ['M', 'L'],
    care_instructions: 'Gunakan sabun lerak, jemur di tempat teduh.',
    description: 'Kebaya Kartini premium cocok untuk acara formal dan pernikahan.',
    image_url: 'https://res.cloudinary.com/demo/image/upload/kebaya-2.jpg',
    is_dummy: false,
    created_at: '2026-11-16T10:00:00.000Z',
    updated_at: '2026-11-16T10:00:00.000Z',
  },
  {
    id: 'PRD-003',
    name: 'Dress Batik Tulis Sekar Jagad',
    category: 'Dress',
    price: 950000,
    material: 'Katun Primisima',
    motif: 'Sekar Jagad',
    color: 'Coklat Sogan',
    sizes: ['S', 'M', 'L'],
    care_instructions: 'Cuci terpisah tanpa pemutih.',
    description: 'Dress batik tulis modern nyaman untuk acara semi-formal.',
    image_url: 'https://res.cloudinary.com/demo/image/upload/dress-1.jpg',
    is_dummy: true,
    created_at: '2026-11-14T10:00:00.000Z',
    updated_at: '2026-11-14T10:00:00.000Z',
  },
];

const SAMPLE_RECOMMENDATIONS = [
  {
    product_id: 'PRD-001',
    recommended_product_id: 'PRD-002',
    similarity_score: '0.9125',
  },
  {
    product_id: 'PRD-001',
    recommended_product_id: 'PRD-003',
    similarity_score: '0.7850',
  },
];

const SAMPLE_FAQS = [
  {
    id: 'FAQ-001',
    chunk_id: 'EMB-FAQ-001',
    category: 'Perawatan',
    question: 'Bagaimana cara merawat kebaya sutra dan batik tulis?',
    answer: 'Cuci lembut menggunakan sabun lerak atau dry clean, hindari pemutih dan sinar matahari langsung.',
    text_for_embedding: 'Brand: Batik Riana Kesuma | Topik: Perawatan | Pertanyaan: Bagaimana cara merawat kebaya sutra dan batik tulis?',
    related_products: 'Silk Batik Dress, Kebaya Janggan',
    keywords: ['cuci sutra', 'dry clean', 'lerak'],
    brand: 'Batik Riana Kesuma',
    snapshot_date: '2026-11-25',
    status: 'Aktif',
    metadata: {
      brand: 'Batik Riana Kesuma',
      snapshot_date: '2026-11-25',
      related_products: 'Silk Batik Dress, Kebaya Janggan',
      keywords: ['cuci sutra', 'dry clean', 'lerak'],
      status: 'Aktif',
    },
    is_dummy: false,
    created_at: '2026-11-12T08:00:00.000Z',
  },
  {
    id: 'FAQ-002',
    chunk_id: 'EMB-FAQ-002',
    category: 'Ukuran',
    question: 'Apakah tersedia panduan ukuran untuk kebaya formal?',
    answer: 'Tersedia ukuran S, M, L, dan XL dengan detail lingkar dada pada halaman detail produk.',
    text_for_embedding: 'Brand: Batik Riana Kesuma | Topik: Ukuran | Pertanyaan: Apakah tersedia panduan ukuran untuk kebaya formal?',
    related_products: "Women's, Men's",
    keywords: ['ukuran', 'size chart', 'lingkar dada'],
    brand: 'Batik Riana Kesuma',
    snapshot_date: '2026-11-25',
    status: 'Aktif',
    metadata: {
      brand: 'Batik Riana Kesuma',
      snapshot_date: '2026-11-25',
      related_products: "Women's, Men's",
      keywords: ['ukuran', 'size chart', 'lingkar dada'],
      status: 'Aktif',
    },
    is_dummy: false,
    created_at: '2026-11-12T09:00:00.000Z',
  },
];

let mockFastApiServer;
let mockFastApiMode = 'ok';
let mockDbSimulateDown = false;
let lastFastApiPayload = null;
let lastFastApiHeaders = null;

let appServer;
let baseUrl;
let recordedQueries = [];
let db;
let aiService;

const filterMockProducts = (sql, params) => {
  let items = [...SAMPLE_PRODUCTS];
  let idx = 0;

  if (sql.includes('name ILIKE $')) {
    const pattern = String(params[idx++] || '').replace(/^%|%$/g, '').toLowerCase();
    items = items.filter((p) =>
      [p.name, p.description, p.motif, p.material, p.category, p.color]
        .filter(Boolean)
        .some((val) => val.toLowerCase().includes(pattern))
    );
  }

  if (sql.includes('LOWER(category) = ANY($')) {
    const cats = params[idx++] || [];
    items = items.filter((p) => cats.includes(p.category.toLowerCase()));
  }

  if (sql.includes('price >= $')) {
    const min = params[idx++];
    items = items.filter((p) => p.price >= min);
  }

  if (sql.includes('price <= $')) {
    const max = params[idx++];
    items = items.filter((p) => p.price <= max);
  }

  if (sql.includes('ORDER BY price ASC')) {
    items.sort((a, b) => a.price - b.price || a.id.localeCompare(b.id));
  } else if (sql.includes('ORDER BY price DESC')) {
    items.sort((a, b) => b.price - a.price || a.id.localeCompare(b.id));
  } else {
    items.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  return { items, consumedParams: idx };
};

test.before(async () => {
  mockFastApiServer = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      lastFastApiHeaders = req.headers;
      try {
        lastFastApiPayload = body ? JSON.parse(body) : null;
      } catch {
        lastFastApiPayload = null;
      }

      if (mockFastApiMode === '503') {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ detail: 'LLM service unavailable' }));
        return;
      }

      if (mockFastApiMode === '422') {
        res.writeHead(422, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ detail: 'Invalid chat payload' }));
        return;
      }

      if (mockFastApiMode === 'slow') {
        setTimeout(() => {
          if (!res.writableEnded) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ reply: 'Terlambat' }));
          }
        }, 600);
        return;
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          reply: 'Kami merekomendasikan Kebaya Encim Bordir Parang berbahan Sutra Organza untuk acara formal Anda.',
          intent: 'product_recommendation',
          confidence: 0.94,
          recommended_products: [{ id: 'PRD-001', name: 'Kebaya Encim Bordir Parang' }],
          sources: [{ id: 'FAQ-001', type: 'faq' }],
          session_id: lastFastApiPayload?.session_id || 'sess-default',
        })
      );
    });
  });

  await new Promise((resolve) => mockFastApiServer.listen(0, '127.0.0.1', resolve));
  const fastApiPort = mockFastApiServer.address().port;

  process.env.AI_API_URL = `http://127.0.0.1:${fastApiPort}`;
  process.env.AI_CHAT_ENDPOINT = '/chat';
  process.env.AI_API_TIMEOUT_MS = '3000';
  process.env.WHATSAPP_ADMIN_URL = 'https://wa.me/6281234567890';

  db = require('../src/config/db');
  db.query = async (sql, params = []) => {
    recordedQueries.push({ sql, params });

    if (mockDbSimulateDown) {
      const dbErr = new Error('connect ECONNREFUSED 127.0.0.1:5432');
      dbErr.code = 'ECONNREFUSED';
      throw dbErr;
    }

    if (sql.trim() === 'SELECT 1') {
      return { rows: [{ '?column?': 1 }] };
    }

    if (sql.includes('SELECT COUNT(*)::int AS total FROM products')) {
      const { items } = filterMockProducts(sql, params);
      return { rows: [{ total: items.length }] };
    }

    if (sql.includes('FROM products') && sql.includes('LIMIT $')) {
      const { items, consumedParams } = filterMockProducts(sql, params);
      const limit = Number(params[consumedParams]) || 20;
      const offset = Number(params[consumedParams + 1]) || 0;
      return { rows: items.slice(offset, offset + limit) };
    }

    if (sql.includes('FROM products') && sql.includes('WHERE id = $1')) {
      const found = SAMPLE_PRODUCTS.find((p) => p.id === params[0]);
      return { rows: found ? [found] : [] };
    }

    if (sql.includes('FROM product_recommendations pr')) {
      const recs = SAMPLE_RECOMMENDATIONS.filter((r) => r.product_id === params[0])
        .map((r) => {
          const target = SAMPLE_PRODUCTS.find((p) => p.id === r.recommended_product_id);
          return target
            ? {
                id: target.id,
                name: target.name,
                category: target.category,
                price: target.price,
                material: target.material,
                motif: target.motif,
                color: target.color,
                sizes: target.sizes,
                image_url: target.image_url,
                is_dummy: target.is_dummy,
                similarity_score: r.similarity_score,
              }
            : null;
        })
        .filter(Boolean);
      return { rows: recs };
    }

    if (sql.includes('FROM products') && sql.includes('ILIKE ANY($1::text[])')) {
      const patterns = (params[0] || []).map((p) => p.replace(/^%|%$/g, '').toLowerCase());
      const limit = Number(params[1]) || 3;
      const matched = SAMPLE_PRODUCTS.filter((prod) =>
        patterns.some((pat) =>
          [prod.name, prod.category, prod.motif, prod.material, prod.description]
            .filter(Boolean)
            .some((val) => val.toLowerCase().includes(pat))
        )
      ).slice(0, limit);
      return { rows: matched };
    }

    if (sql.includes('FROM faqs') && sql.includes('ILIKE ANY($1::text[])')) {
      const patterns = (params[0] || []).map((p) => p.replace(/^%|%$/g, '').toLowerCase());
      const limit = Number(params[1]) || 2;
      const matched = SAMPLE_FAQS.filter((faq) =>
        patterns.some((pat) =>
          [faq.question, faq.answer, faq.category, faq.related_products, ...(faq.keywords || [])]
            .filter(Boolean)
            .some((val) => val.toLowerCase().includes(pat))
        )
      ).slice(0, limit);
      return { rows: matched };
    }

    if (sql.includes('FROM faqs') && sql.includes('GROUP BY category')) {
      const counts = new Map();
      for (const f of SAMPLE_FAQS) {
        if ((f.status || 'Aktif').toLowerCase() === 'aktif' && f.category) {
          counts.set(f.category, (counts.get(f.category) || 0) + 1);
        }
      }
      const rows = Array.from(counts.entries())
        .map(([topic, count]) => ({ topic, count }))
        .sort((a, b) => a.topic.localeCompare(b.topic));
      return { rows };
    }

    if (sql.includes('SELECT DISTINCT category') && sql.includes('FROM faqs')) {
      const categories = Array.from(new Set(SAMPLE_FAQS.map((f) => f.category).filter(Boolean))).sort();
      return { rows: categories.map((category) => ({ category })) };
    }

    if (sql.includes('FROM faqs') && sql.includes('WHERE LOWER(id) = LOWER($1)')) {
      const target = String(params[0] || '').toLowerCase();
      const found = SAMPLE_FAQS.find(
        (f) => f.id.toLowerCase() === target || (f.chunk_id && f.chunk_id.toLowerCase() === target)
      );
      return { rows: found ? [found] : [] };
    }

    if (sql.includes('FROM faqs')) {
      let items = [...SAMPLE_FAQS];
      let idx = 0;
      if (sql.includes("LOWER(COALESCE(status, 'Aktif')) = LOWER($")) {
        const st = String(params[idx++] || '').toLowerCase();
        items = items.filter((f) => (f.status || 'Aktif').toLowerCase() === st);
      }
      if (sql.includes("LOWER(COALESCE(category, '')) = ANY($")) {
        const cats = params[idx++] || [];
        items = items.filter((f) => cats.includes((f.category || '').toLowerCase()));
      }
      if (sql.includes('EXISTS (SELECT 1 FROM unnest') && !sql.includes('question ILIKE $')) {
        const kwPat = String(params[idx++] || '').replace(/^%|%$/g, '').toLowerCase();
        items = items.filter((f) =>
          (f.keywords || []).some((kw) => kw.toLowerCase().includes(kwPat))
        );
      }
      if (sql.includes('question ILIKE $')) {
        const pat = String(params[idx++] || '').replace(/^%|%$/g, '').toLowerCase();
        items = items.filter((f) =>
          [
            f.question,
            f.answer,
            f.category,
            f.related_products,
            f.text_for_embedding,
            ...(f.keywords || []),
          ].some((v) => v && v.toLowerCase().includes(pat))
        );
      }
      if (sql.includes('SELECT COUNT(*)::int AS total FROM faqs')) {
        return { rows: [{ total: items.length }] };
      }
      if (sql.includes('LIMIT $')) {
        const limit = Number(params[idx]) || 50;
        const offset = Number(params[idx + 1]) || 0;
        return { rows: items.slice(offset, offset + limit) };
      }
      return { rows: items };
    }

    return { rows: [] };
  };
  db.checkConnection = async () => true;

  aiService = require('../src/services/aiService');
  const app = require('../src/app');

  appServer = http.createServer(app);
  await new Promise((resolve) => appServer.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${appServer.address().port}`;
});

test.after(async () => {
  if (appServer) {
    await new Promise((resolve) => appServer.close(resolve));
  }
  if (mockFastApiServer) {
    await new Promise((resolve) => mockFastApiServer.close(resolve));
  }
});

test.beforeEach(() => {
  recordedQueries = [];
  mockFastApiMode = 'ok';
  mockDbSimulateDown = false;
  lastFastApiPayload = null;
  lastFastApiHeaders = null;
});

test('1. GET /health and GET /api/v1/health return 200', async () => {
  const resRoot = await fetch(`${baseUrl}/health`);
  assert.equal(resRoot.status, 200);
  const bodyRoot = await resRoot.json();
  assert.equal(bodyRoot.success, true);
  assert.equal(bodyRoot.status, 'ok');

  const resApi = await fetch(`${baseUrl}/api/v1/health?checkDb=true`);
  assert.equal(resApi.status, 200);
  const bodyApi = await resApi.json();
  assert.equal(bodyApi.success, true);
  assert.equal(bodyApi.database, 'connected');
});

test('2. GET /api/v1/products returns paginated list and metadata', async () => {
  const res = await fetch(`${baseUrl}/api/v1/products`);
  assert.equal(res.status, 200);
  const body = await res.json();

  assert.equal(body.success, true);
  assert.equal(body.data.length, 3);
  assert.equal(body.meta.isEmpty, false);
  assert.equal(body.meta.pagination.totalItems, 3);
  assert.equal(body.meta.pagination.page, 1);
  assert.equal(body.meta.pagination.limit, 20);
});

test('3. GET /api/v1/products applies keyword search, category filter, price range, and sort', async () => {
  const url = `${baseUrl}/api/v1/products?q=kebaya&category=Kebaya&minPrice=500000&maxPrice=2000000&sort=price_asc&page=1&limit=10`;
  const res = await fetch(url);
  assert.equal(res.status, 200);
  const body = await res.json();

  assert.equal(body.success, true);
  assert.equal(body.data.length, 2);
  assert.equal(body.data[0].id, 'PRD-001');
  assert.equal(body.data[1].id, 'PRD-002');
  assert.deepEqual(body.meta.filters, {
    search: 'kebaya',
    categories: ['Kebaya'],
    minPrice: 500000,
    maxPrice: 2000000,
    sort: 'price_asc',
  });

  const dataQuery = recordedQueries.find((q) => q.sql.includes('ORDER BY price ASC'));
  assert.ok(dataQuery, 'Expected parameterized SQL query with price_asc sort');
  assert.deepEqual(dataQuery.params, ['%kebaya%', ['kebaya'], 500000, 2000000, 10, 0]);
});

test('4. GET /api/v1/products with non-matching keyword returns empty state with reset hint', async () => {
  const res = await fetch(`${baseUrl}/api/v1/products?q=tidakada`);
  assert.equal(res.status, 200);
  const body = await res.json();

  assert.equal(body.success, true);
  assert.deepEqual(body.data, []);
  assert.equal(body.meta.isEmpty, true);
  assert.match(body.message, /reset filter/i);
});

test('5. GET /api/v1/products rejects invalid price range or negative price with 400 VALIDATION_ERROR', async () => {
  const resRange = await fetch(`${baseUrl}/api/v1/products?minPrice=1000000&maxPrice=500000`);
  assert.equal(resRange.status, 400);
  const bodyRange = await resRange.json();
  assert.equal(bodyRange.success, false);
  assert.equal(bodyRange.error.code, 'VALIDATION_ERROR');

  const resNeg = await fetch(`${baseUrl}/api/v1/products?minPrice=-1`);
  assert.equal(resNeg.status, 400);
  const bodyNeg = await resNeg.json();
  assert.equal(bodyNeg.success, false);
  assert.equal(bodyNeg.error.code, 'VALIDATION_ERROR');
});

test('6. GET /api/v1/products/:id returns product detail and recommendations', async () => {
  const res = await fetch(`${baseUrl}/api/v1/products/PRD-001`);
  assert.equal(res.status, 200);
  const body = await res.json();

  assert.equal(body.success, true);
  assert.equal(body.data.id, 'PRD-001');
  assert.equal(body.data.material, 'Sutra Organza');
  assert.equal(body.data.recommendations.length, 2);
  assert.equal(body.data.recommendations[0].id, 'PRD-002');
  assert.equal(typeof body.data.recommendations[0].similarity_score, 'number');
});

test('7. GET /api/v1/products/:id returns 404 PRODUCT_NOT_FOUND for missing ID', async () => {
  const res = await fetch(`${baseUrl}/api/v1/products/NON-EXISTENT`);
  assert.equal(res.status, 404);
  const body = await res.json();

  assert.equal(body.success, false);
  assert.equal(body.error.code, 'PRODUCT_NOT_FOUND');
});

test('8. POST /api/v1/chat rejects empty message with 400 VALIDATION_ERROR', async () => {
  const res = await fetch(`${baseUrl}/api/v1/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: '   ' }),
  });
  assert.equal(res.status, 400);
  const body = await res.json();

  assert.equal(body.success, false);
  assert.equal(body.error.code, 'VALIDATION_ERROR');
});

test('9. POST /api/v1/chat forwards message via Axios to FastAPI and returns normalized response', async () => {
  const res = await fetch(`${baseUrl}/api/v1/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: 'Rekomendasi kebaya sutra untuk acara formal?',
      session_id: 'sess-123',
      history: [{ role: 'user', content: 'Halo' }],
    }),
  });
  assert.equal(res.status, 200);
  const body = await res.json();

  assert.equal(body.success, true);
  assert.equal(body.data.source, 'ai_inference');
  assert.equal(body.data.fallback, false);
  assert.equal(body.data.session_id, 'sess-123');
  assert.equal(body.data.intent, 'product_recommendation');
  assert.equal(body.data.recommended_products.length, 1);
  assert.deepEqual(lastFastApiPayload, {
    message: 'Rekomendasi kebaya sutra untuk acara formal?',
    session_id: 'sess-123',
    history: [{ role: 'user', content: 'Halo' }],
  });
});

test('10. POST /api/v1/chat falls back to matched FAQ/catalog data on 503 or timeout', async () => {
  mockFastApiMode = '503';
  const res503 = await fetch(`${baseUrl}/api/v1/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: 'Bagaimana cara merawat kebaya sutra?',
      session_id: 'sess-fallback-503',
    }),
  });
  assert.equal(res503.status, 200);
  const body503 = await res503.json();

  assert.equal(body503.success, true);
  assert.equal(body503.data.source, 'fallback_db');
  assert.equal(body503.data.fallback, true);
  assert.equal(body503.data.fallback_reason, 'service_unavailable');
  assert.ok(body503.data.sources.length > 0 || body503.data.recommended_products.length > 0);

  // Unit test timeout handling with short-timeout Axios client against slow FastAPI endpoint
  mockFastApiMode = 'slow';
  const shortClient = aiService.createAiClient({
    baseURL: process.env.AI_API_URL,
    timeout: 100,
  });
  const timeoutResult = await aiService.forwardChatMessage(
    { message: 'Ada kebaya parang?', sessionId: 'sess-timeout' },
    { client: shortClient }
  );
  assert.equal(timeoutResult.source, 'fallback_db');
  assert.equal(timeoutResult.fallback, true);
  assert.equal(timeoutResult.fallback_reason, 'timeout');
});

test('11. POST /api/v1/chat falls back to WhatsApp guidance when FastAPI fails and no DB records match', async () => {
  mockFastApiMode = '503';
  const res = await fetch(`${baseUrl}/api/v1/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: 'Apakah bisa kirim ke luar angkasa?',
      session_id: 'sess-wa',
    }),
  });
  assert.equal(res.status, 200);
  const body = await res.json();

  assert.equal(body.success, true);
  assert.equal(body.data.source, 'fallback_whatsapp');
  assert.equal(body.data.fallback, true);
  assert.equal(body.data.whatsapp_url, 'https://wa.me/6281234567890');
  assert.match(body.data.reply, /wa\.me\/6281234567890/);
});

test('12. GET /api/v1/faqs returns FAQ items from database when available', async () => {
  const res = await fetch(`${baseUrl}/api/v1/faqs`);
  assert.equal(res.status, 200);
  const body = await res.json();

  assert.equal(body.success, true);
  assert.equal(body.data.length, 2);
  assert.equal(body.meta.total, 2);
  assert.equal(body.meta.source, 'database');
  assert.equal(body.meta.isEmpty, false);
});

test('13. Unknown route returns 404 ROUTE_NOT_FOUND', async () => {
  const res = await fetch(`${baseUrl}/api/v1/unknown-endpoint`);
  assert.equal(res.status, 404);
  const body = await res.json();

  assert.equal(body.success, false);
  assert.equal(body.error.code, 'ROUTE_NOT_FOUND');
});

test('14. database/data/faqs.json contains 32 valid embedded FAQ items across 7 topics', () => {
  const faqs = require('../database/data/faqs.json');
  assert.equal(Array.isArray(faqs), true);
  assert.equal(faqs.length, 32);

  const faqIds = new Set(faqs.map((item) => item.faq_id));
  const chunkIds = new Set(faqs.map((item) => item.chunk_id));
  const topics = new Set(faqs.map((item) => item.topic));

  assert.equal(faqIds.size, 32);
  assert.equal(chunkIds.size, 32);
  assert.equal(topics.size, 7);
});

test('15. GET /api/v1/faqs falls back to 32 embedded JSON records when DB is unavailable', async () => {
  mockDbSimulateDown = true;

  const res = await fetch(`${baseUrl}/api/v1/faqs`);
  assert.equal(res.status, 200);
  const body = await res.json();

  assert.equal(body.success, true);
  assert.equal(body.data.length, 32);
  assert.equal(body.meta.total, 32);
  assert.equal(body.meta.source, 'json_fallback');
  assert.equal(body.meta.topics.length, 7);
  assert.equal(body.data[0].text_for_embedding, undefined);
});

test('16. GET /api/v1/faqs filters by topic and search query on embedded JSON dataset', async () => {
  mockDbSimulateDown = true;

  const res = await fetch(`${baseUrl}/api/v1/faqs?topic=Perawatan&q=sutra`);
  assert.equal(res.status, 200);
  const body = await res.json();

  assert.equal(body.success, true);
  assert.ok(body.data.length >= 1);
  assert.ok(body.data.some((item) => item.faq_id === 'FAQ-015'));
  assert.ok(body.data.every((item) => item.topic === 'Perawatan'));
});

test('17. GET /api/v1/faqs filters by metadata.keywords and supports includeEmbedding=true', async () => {
  mockDbSimulateDown = true;

  const res = await fetch(`${baseUrl}/api/v1/faqs?keyword=dry%20clean&includeEmbedding=true`);
  assert.equal(res.status, 200);
  const body = await res.json();

  assert.equal(body.success, true);
  assert.equal(body.data.length, 1);
  assert.equal(body.data[0].faq_id, 'FAQ-015');
  assert.equal(body.data[0].chunk_id, 'EMB-FAQ-015');
  assert.match(body.data[0].text_for_embedding, /Dry Clean/i);
});

test('18. GET /api/v1/faqs/topics returns 7 topics with exact counts from embedded JSON', async () => {
  mockDbSimulateDown = true;

  const res = await fetch(`${baseUrl}/api/v1/faqs/topics`);
  assert.equal(res.status, 200);
  const body = await res.json();

  assert.equal(body.success, true);
  assert.equal(body.meta.totalTopics, 7);
  assert.equal(body.meta.totalFaqs, 32);
  assert.equal(body.meta.source, 'json_fallback');

  const countMap = Object.fromEntries(body.data.map((entry) => [entry.topic, entry.count]));
  assert.deepEqual(countMap, {
    Bahan: 5,
    Harga: 4,
    'Kesesuaian Acara Formal': 4,
    Pemesanan: 6,
    Perawatan: 4,
    Ukuran: 5,
    Warna: 4,
  });
});

test('19. GET /api/v1/faqs/:id resolves by faq_id and chunk_id, returning 404 for unknown ID', async () => {
  mockDbSimulateDown = true;

  const resFaqId = await fetch(`${baseUrl}/api/v1/faqs/FAQ-015`);
  assert.equal(resFaqId.status, 200);
  const bodyFaqId = await resFaqId.json();
  assert.equal(bodyFaqId.data.faq_id, 'FAQ-015');
  assert.equal(bodyFaqId.data.chunk_id, 'EMB-FAQ-015');
  assert.ok(Array.isArray(bodyFaqId.data.metadata.keywords));
  assert.ok(bodyFaqId.data.text_for_embedding);

  const resChunkId = await fetch(`${baseUrl}/api/v1/faqs/EMB-FAQ-015`);
  assert.equal(resChunkId.status, 200);
  const bodyChunkId = await resChunkId.json();
  assert.equal(bodyChunkId.data.faq_id, 'FAQ-015');

  const resMissing = await fetch(`${baseUrl}/api/v1/faqs/FAQ-999`);
  assert.equal(resMissing.status, 404);
  const bodyMissing = await resMissing.json();
  assert.equal(bodyMissing.success, false);
  assert.equal(bodyMissing.error.code, 'FAQ_NOT_FOUND');
});

test('20. POST /api/v1/chat falls back to embedded JSON FAQ when FastAPI returns 503 and DB is down', async () => {
  mockFastApiMode = '503';
  mockDbSimulateDown = true;

  const res = await fetch(`${baseUrl}/api/v1/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: 'Berapa lama pengerjaan Pre-Order?',
      session_id: 'sess-json-fallback',
    }),
  });
  assert.equal(res.status, 200);
  const body = await res.json();

  assert.equal(body.success, true);
  assert.equal(body.data.source, 'fallback_db');
  assert.equal(body.data.fallback, true);
  assert.ok(body.data.sources.some((faq) => faq.faq_id === 'FAQ-028'));
  assert.match(body.data.reply, /14 hingga 21 hari kerja/);
});
