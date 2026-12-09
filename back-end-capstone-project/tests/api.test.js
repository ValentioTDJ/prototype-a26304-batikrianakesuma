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
    rank: 1,
    match_reason: 'Kategori Sama • Bahan Sutra • Segmen Harga Setara',
  },
  {
    product_id: 'PRD-001',
    recommended_product_id: 'PRD-003',
    similarity_score: '0.7850',
    rank: 2,
    match_reason: 'Gaya Formal Serupa',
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
let mockCartTablesMissing = false;
let mockCartRows = [];
let mockOrderRows = [];
let mockOrderItemRows = [];
let lastFastApiPayload = null;
let lastFastApiHeaders = null;

let appServer;
let baseUrl;
let recordedQueries = [];
let db;
let aiService;
let cartService;
let checkoutService;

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

    if (sql.includes('COUNT(DISTINCT product_id)::int AS total') && sql.includes('product_recommendations')) {
      const uniqueSources = new Set(SAMPLE_RECOMMENDATIONS.map((r) => r.product_id));
      return { rows: [{ total: uniqueSources.size }] };
    }

    if (sql.includes('SELECT DISTINCT p.id, p.name, p.category') && sql.includes('FROM product_recommendations pr')) {
      const uniqueIds = Array.from(new Set(SAMPLE_RECOMMENDATIONS.map((r) => r.product_id))).sort();
      const limit = Number(params[0]) || 10;
      const offset = Number(params[1]) || 0;
      const rows = uniqueIds
        .slice(offset, offset + limit)
        .map((id) => SAMPLE_PRODUCTS.find((p) => p.id === id))
        .filter(Boolean)
        .map((p) => ({ id: p.id, name: p.name, category: p.category }));
      return { rows };
    }

    if (sql.includes('FROM product_recommendations pr') && sql.includes('WHERE pr.product_id = ANY($1::text[])')) {
      const sourceIds = params[0] || [];
      const rows = SAMPLE_RECOMMENDATIONS.filter((r) => sourceIds.includes(r.product_id))
        .map((r) => {
          const target = SAMPLE_PRODUCTS.find((p) => p.id === r.recommended_product_id);
          return target
            ? {
                source_product_id: r.product_id,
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
                rank: r.rank,
                match_reason: r.match_reason,
              }
            : null;
        })
        .filter(Boolean);
      return { rows };
    }

    if (sql.includes('FROM product_recommendations pr')) {
      let recs = SAMPLE_RECOMMENDATIONS.filter((r) => r.product_id === params[0]);
      if (sql.includes('pr.similarity_score >= $2')) {
        const minScore = Number(params[1]);
        recs = recs.filter((r) => Number(r.similarity_score) >= minScore);
      }
      const mapped = recs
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
                rank: r.rank,
                match_reason: r.match_reason,
              }
            : null;
        })
        .filter(Boolean);
      if (sql.includes('LIMIT $')) {
        const limitVal = Number(params[params.length - 1]);
        if (Number.isFinite(limitVal) && limitVal > 0) {
          return { rows: mapped.slice(0, limitVal) };
        }
      }
      return { rows: mapped };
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

    if (sql.includes('cart_items')) {
      if (mockCartTablesMissing) {
        const tableErr = new Error('relation "cart_items" does not exist');
        tableErr.code = '42P01';
        throw tableErr;
      }

      if (sql.includes('INSERT INTO cart_items')) {
        const [
          id,
          session_id,
          product_id,
          size,
          quantity,
          order_type,
          custom_size_notes,
          notes,
        ] = params;
        const now = new Date().toISOString();
        const existing = mockCartRows.find(
          (r) =>
            r.session_id === session_id &&
            r.product_id === product_id &&
            r.size === size &&
            r.order_type === order_type
        );
        if (existing) {
          existing.quantity = Math.min(existing.quantity + Number(quantity), 99);
          if (custom_size_notes !== null && custom_size_notes !== undefined) {
            existing.custom_size_notes = custom_size_notes;
          }
          if (notes !== null && notes !== undefined) {
            existing.notes = notes;
          }
          existing.updated_at = now;
          return { rows: [{ ...existing }] };
        }
        const newRow = {
          id,
          session_id,
          product_id,
          size,
          quantity: Number(quantity),
          order_type,
          custom_size_notes: custom_size_notes || null,
          notes: notes || null,
          created_at: now,
          updated_at: now,
        };
        mockCartRows.push(newRow);
        return { rows: [{ ...newRow }] };
      }

      if (sql.includes('SELECT') && sql.includes('WHERE ci.id = $1 AND ci.session_id = $2')) {
        const [itemId, sessionId] = params;
        const row = mockCartRows.find((r) => r.id === itemId && r.session_id === sessionId);
        if (!row) return { rows: [] };
        const prod = SAMPLE_PRODUCTS.find((p) => p.id === row.product_id);
        return {
          rows: [
            {
              ...row,
              product_name: prod.name,
              category: prod.category,
              price: prod.price,
              material: prod.material,
              motif: prod.motif,
              color: prod.color,
              sizes: prod.sizes,
              image_url: prod.image_url,
              is_dummy: prod.is_dummy,
            },
          ],
        };
      }

      if (sql.includes('SELECT') && sql.includes('WHERE ci.session_id = $1')) {
        const [sessionId] = params;
        const joined = mockCartRows
          .filter((r) => r.session_id === sessionId)
          .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
          .map((row) => {
            const prod = SAMPLE_PRODUCTS.find((p) => p.id === row.product_id);
            return {
              ...row,
              product_name: prod.name,
              category: prod.category,
              price: prod.price,
              material: prod.material,
              motif: prod.motif,
              color: prod.color,
              image_url: prod.image_url,
              is_dummy: prod.is_dummy,
            };
          });
        return { rows: joined };
      }

      if (sql.includes('UPDATE cart_items')) {
        const [quantity, size, order_type, custom_size_notes, notes, itemId, sessionId] = params;
        const row = mockCartRows.find((r) => r.id === itemId && r.session_id === sessionId);
        if (!row) return { rows: [] };
        const collision = mockCartRows.find(
          (r) =>
            r.id !== itemId &&
            r.session_id === sessionId &&
            r.product_id === row.product_id &&
            r.size === size &&
            r.order_type === order_type
        );
        if (collision) {
          const conflictErr = new Error('duplicate key value violates unique constraint');
          conflictErr.code = '23505';
          throw conflictErr;
        }
        row.quantity = Number(quantity);
        row.size = size;
        row.order_type = order_type;
        row.custom_size_notes = custom_size_notes;
        row.notes = notes;
        row.updated_at = new Date().toISOString();
        return { rows: [{ ...row }] };
      }

      if (sql.includes('DELETE FROM cart_items') && sql.includes('WHERE id = $1 AND session_id = $2')) {
        const [itemId, sessionId] = params;
        const idx = mockCartRows.findIndex((r) => r.id === itemId && r.session_id === sessionId);
        if (idx === -1) return { rows: [] };
        const [removed] = mockCartRows.splice(idx, 1);
        return { rows: [{ id: removed.id }] };
      }

      if (sql.includes('DELETE FROM cart_items') && sql.includes('WHERE session_id = $1')) {
        const [sessionId] = params;
        const removed = mockCartRows.filter((r) => r.session_id === sessionId);
        mockCartRows = mockCartRows.filter((r) => r.session_id !== sessionId);
        return { rows: removed.map((r) => ({ id: r.id })) };
      }
    }

    if (sql.includes('dummy_orders') || sql.includes('dummy_order_items')) {
      if (mockCartTablesMissing) {
        const tableErr = new Error('relation "dummy_orders" does not exist');
        tableErr.code = '42P01';
        throw tableErr;
      }

      if (sql.includes('INSERT INTO dummy_orders')) {
        const [
          id,
          order_code,
          session_id,
          order_type,
          status,
          customer_name,
          customer_phone,
          customer_email,
          shipping_address,
          shipping_city,
          shipping_postal_code,
          shipping_method,
          payment_method,
          subtotal,
          shipping_cost,
          total_amount,
          dp_amount,
          estimated_processing_days,
          notes,
          is_dummy,
        ] = params;
        const orderRow = {
          id,
          order_code,
          session_id,
          order_type,
          status,
          customer_name,
          customer_phone,
          customer_email,
          shipping_address,
          shipping_city,
          shipping_postal_code,
          shipping_method,
          payment_method,
          subtotal,
          shipping_cost,
          total_amount,
          dp_amount,
          estimated_processing_days,
          notes,
          is_dummy,
          created_at: new Date().toISOString(),
        };
        mockOrderRows.push(orderRow);
        return { rows: [{ ...orderRow }] };
      }

      if (sql.includes('INSERT INTO dummy_order_items')) {
        const [
          id,
          order_id,
          product_id,
          product_name,
          category,
          unit_price,
          quantity,
          subtotal,
          size,
          order_type,
          custom_size_notes,
          image_url,
        ] = params;
        const itemRow = {
          id,
          order_id,
          product_id,
          product_name,
          category,
          unit_price,
          quantity,
          subtotal,
          size,
          order_type,
          custom_size_notes,
          image_url,
        };
        mockOrderItemRows.push(itemRow);
        return { rows: [{ ...itemRow }] };
      }

      if (sql.includes('DELETE FROM dummy_orders WHERE id = $1')) {
        mockOrderRows = mockOrderRows.filter((o) => o.id !== params[0]);
        mockOrderItemRows = mockOrderItemRows.filter((i) => i.order_id !== params[0]);
        return { rows: [] };
      }

      if (sql.includes('FROM dummy_orders') && sql.includes('WHERE session_id = $1')) {
        const rows = mockOrderRows
          .filter((o) => o.session_id === params[0])
          .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
        return { rows };
      }

      if (sql.includes('FROM dummy_orders') && sql.includes('WHERE LOWER(order_code) = LOWER($1)')) {
        const target = String(params[0] || '').toLowerCase();
        const found = mockOrderRows.find(
          (o) => o.order_code.toLowerCase() === target || o.id.toLowerCase() === target
        );
        return { rows: found ? [{ ...found }] : [] };
      }

      if (sql.includes('FROM dummy_order_items') && sql.includes('WHERE order_id = ANY($1::text[])')) {
        const ids = params[0] || [];
        return { rows: mockOrderItemRows.filter((i) => ids.includes(i.order_id)) };
      }

      if (sql.includes('FROM dummy_order_items') && sql.includes('WHERE order_id = $1')) {
        return { rows: mockOrderItemRows.filter((i) => i.order_id === params[0]) };
      }
    }

    return { rows: [] };
  };
  db.checkConnection = async () => true;

  aiService = require('../src/services/aiService');
  cartService = require('../src/services/cartService');
  checkoutService = require('../src/services/checkoutService');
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
  mockCartTablesMissing = false;
  mockCartRows = [];
  mockOrderRows = [];
  mockOrderItemRows = [];
  lastFastApiPayload = null;
  lastFastApiHeaders = null;
  if (cartService) cartService.clearMemoryCartStore();
  if (checkoutService) checkoutService.clearMemoryOrderStore();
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

test('21. GET /api/v1/cart requires session_id and returns 400 VALIDATION_ERROR when missing', async () => {
  const res = await fetch(`${baseUrl}/api/v1/cart`);
  assert.equal(res.status, 400);
  const body = await res.json();

  assert.equal(body.success, false);
  assert.equal(body.error.code, 'VALIDATION_ERROR');
});

test('22. Wishlist/Cart supports adding Ready Stock & Pre-Order items and computes summary', async () => {
  const headers = {
    'Content-Type': 'application/json',
    'X-Session-Id': 'sess-wishlist-1',
  };

  // Add Ready Stock via /wishlist alias
  const resAdd1 = await fetch(`${baseUrl}/api/v1/wishlist/items`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      product_id: 'PRD-001',
      size: 'M',
      quantity: 1,
      order_type: 'ready_stock',
    }),
  });
  assert.equal(resAdd1.status, 201);
  const bodyAdd1 = await resAdd1.json();
  assert.equal(bodyAdd1.success, true);
  assert.equal(bodyAdd1.data.product_id, 'PRD-001');
  assert.equal(bodyAdd1.data.order_type, 'ready_stock');

  // Add Pre-Order custom size via /cart
  const resAdd2 = await fetch(`${baseUrl}/api/v1/cart/items`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      product_id: 'PRD-002',
      size: 'Custom',
      quantity: 1,
      order_type: 'pre_order',
      custom_size_notes: 'LD 94 cm, pinggang 76 cm',
    }),
  });
  assert.equal(resAdd2.status, 201);
  const bodyAdd2 = await resAdd2.json();
  assert.equal(bodyAdd2.success, true);
  assert.equal(bodyAdd2.data.order_type, 'pre_order');
  assert.equal(bodyAdd2.data.size, 'Custom');

  // Verify cart summary via GET /api/v1/cart
  const resGet = await fetch(`${baseUrl}/api/v1/cart`, {
    headers: { 'X-Session-Id': 'sess-wishlist-1' },
  });
  assert.equal(resGet.status, 200);
  const bodyGet = await resGet.json();
  assert.equal(bodyGet.data.items.length, 2);
  assert.equal(bodyGet.data.summary.totalItems, 2);
  assert.equal(bodyGet.data.summary.totalQuantity, 2);
  assert.equal(bodyGet.data.summary.subtotal, 1250000 + 1850000);
  assert.equal(bodyGet.data.summary.hasPreOrder, true);
});

test('23. Adding duplicate product+size+order_type increments quantity instead of duplicating row', async () => {
  const headers = {
    'Content-Type': 'application/json',
    'X-Session-Id': 'sess-dup-1',
  };

  await fetch(`${baseUrl}/api/v1/cart/items`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ product_id: 'PRD-001', size: 'S', quantity: 1 }),
  });

  const resSecond = await fetch(`${baseUrl}/api/v1/cart/items`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ product_id: 'PRD-001', size: 'S', quantity: 2 }),
  });
  assert.equal(resSecond.status, 201);
  const bodySecond = await resSecond.json();

  assert.equal(bodySecond.meta.cart.items.length, 1);
  assert.equal(bodySecond.meta.cart.items[0].quantity, 3);
  assert.equal(bodySecond.meta.cart.summary.subtotal, 1250000 * 3);
});

test('24. PATCH and DELETE /api/v1/cart/items/:itemId update and remove cart items', async () => {
  const headers = {
    'Content-Type': 'application/json',
    'X-Session-Id': 'sess-edit-1',
  };

  const resAdd = await fetch(`${baseUrl}/api/v1/cart/items`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ product_id: 'PRD-003', size: 'M', quantity: 1 }),
  });
  const added = await resAdd.json();
  const itemId = added.data.id;

  const resPatch = await fetch(`${baseUrl}/api/v1/cart/items/${itemId}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify({ quantity: 2, notes: 'Tolong bungkus kado' }),
  });
  assert.equal(resPatch.status, 200);
  const patched = await resPatch.json();
  assert.equal(patched.data.quantity, 2);
  assert.equal(patched.data.line_subtotal, 950000 * 2);
  assert.equal(patched.data.notes, 'Tolong bungkus kado');

  const resDelete = await fetch(`${baseUrl}/api/v1/cart/items/${itemId}`, {
    method: 'DELETE',
    headers: { 'X-Session-Id': 'sess-edit-1' },
  });
  assert.equal(resDelete.status, 200);
  const deleted = await resDelete.json();
  assert.equal(deleted.data.deletedId, itemId);
  assert.equal(deleted.meta.cart.items.length, 0);
});

test('25. POST /api/v1/checkout rejects missing required fields and invalid phone format', async () => {
  const res = await fetch(`${baseUrl}/api/v1/checkout`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Session-Id': 'sess-invalid-checkout',
    },
    body: JSON.stringify({
      customer_name: '',
      customer_phone: '12345',
      shipping_address: 'Pendek',
      shipping_city: '',
    }),
  });
  assert.equal(res.status, 400);
  const body = await res.json();

  assert.equal(body.success, false);
  assert.equal(body.error.code, 'VALIDATION_ERROR');
  assert.ok(Array.isArray(body.error.details));
  assert.ok(body.error.details.some((d) => d.field === 'customer_phone'));
});

test('26. End-to-end Dummy Checkout from cart creates Pre-Order/Mixed order and clears cart', async () => {
  const sessionId = 'sess-e2e-checkout';
  const headers = {
    'Content-Type': 'application/json',
    'X-Session-Id': sessionId,
  };

  await fetch(`${baseUrl}/api/v1/cart/items`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      product_id: 'PRD-001',
      size: 'M',
      quantity: 1,
      order_type: 'ready_stock',
    }),
  });

  await fetch(`${baseUrl}/api/v1/cart/items`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      product_id: 'PRD-002',
      size: 'Custom',
      quantity: 1,
      order_type: 'pre_order',
      custom_size_notes: 'LD 92 cm',
    }),
  });

  const resCheckout = await fetch(`${baseUrl}/api/v1/checkout`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      customer_name: 'Ibu Ratna Sari',
      customer_phone: '081234567890',
      customer_email: 'ratna@example.com',
      shipping_address: 'Jl. Kemang Raya No. 18, Jakarta Selatan',
      shipping_city: 'Jakarta Selatan',
      shipping_postal_code: '12730',
      shipping_method: 'JNE_YES',
      payment_method: 'dp_50_pre_order',
      notes: 'Mohon dikirim sebelum tanggal 20',
    }),
  });
  assert.equal(resCheckout.status, 201);
  const checkoutBody = await resCheckout.json();

  assert.equal(checkoutBody.success, true);
  assert.equal(checkoutBody.data.is_dummy, true);
  assert.equal(checkoutBody.data.order_type, 'mixed');
  assert.equal(checkoutBody.data.subtotal, 3100000);
  assert.equal(checkoutBody.data.shipping_cost, 45000);
  assert.equal(checkoutBody.data.total_amount, 3145000);
  assert.equal(checkoutBody.data.dp_amount, Math.ceil(3145000 * 0.5));
  assert.match(checkoutBody.data.estimated_processing_days, /14-21 hari kerja/);
  assert.match(checkoutBody.data.order_code, /^BRK-PO-/);
  assert.match(checkoutBody.data.whatsapp_confirmation_url, /wa\.me\/6281234567890/);
  assert.equal(checkoutBody.data.items.length, 2);

  // Cart should be cleared after checkout
  const resCartAfter = await fetch(`${baseUrl}/api/v1/cart`, {
    headers: { 'X-Session-Id': sessionId },
  });
  const cartAfter = await resCartAfter.json();
  assert.equal(cartAfter.data.items.length, 0);
});

test('27. GET /api/v1/checkout/orders and /:orderCode retrieve orders and return 404 for unknown code', async () => {
  const sessionId = 'sess-orders-list';
  const resCheckout = await fetch(`${baseUrl}/api/v1/checkout`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Session-Id': sessionId,
    },
    body: JSON.stringify({
      customer_name: 'Siti Aminah',
      customer_phone: '+6281234567891',
      shipping_address: 'Jl. Dago Pakar No. 5, Bandung',
      shipping_city: 'Bandung',
      items: [{ product_id: 'PRD-003', size: 'L', quantity: 1, order_type: 'ready_stock' }],
    }),
  });
  assert.equal(resCheckout.status, 201);
  const created = await resCheckout.json();
  const orderCode = created.data.order_code;

  const resList = await fetch(`${baseUrl}/api/v1/checkout/orders`, {
    headers: { 'X-Session-Id': sessionId },
  });
  assert.equal(resList.status, 200);
  const listBody = await resList.json();
  assert.equal(listBody.data.length, 1);
  assert.equal(listBody.data[0].order_code, orderCode);

  const resDetail = await fetch(`${baseUrl}/api/v1/checkout/orders/${orderCode}`);
  assert.equal(resDetail.status, 200);
  const detailBody = await resDetail.json();
  assert.equal(detailBody.data.order_code, orderCode);
  assert.equal(detailBody.data.items[0].product_name, 'Dress Batik Tulis Sekar Jagad');

  const resNotFound = await fetch(`${baseUrl}/api/v1/checkout/orders/BRK-ORD-99999999-XXXX`);
  assert.equal(resNotFound.status, 404);
  const notFoundBody = await resNotFound.json();
  assert.equal(notFoundBody.error.code, 'ORDER_NOT_FOUND');
});

test('28. Direct checkout uses authoritative server-side product prices regardless of client payload', async () => {
  const resCheckout = await fetch(`${baseUrl}/api/v1/checkout`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Session-Id': 'sess-price-integrity',
    },
    body: JSON.stringify({
      customer_name: 'Dewi Lestari',
      customer_phone: '081345678901',
      shipping_address: 'Jl. Sudirman Kav 10, Jakarta Pusat',
      shipping_city: 'Jakarta Pusat',
      shipping_method: 'JNE_REG',
      items: [
        {
          product_id: 'PRD-001',
          size: 'L',
          quantity: 2,
          price: 100, // tampered price should be ignored
        },
      ],
    }),
  });
  assert.equal(resCheckout.status, 201);
  const body = await resCheckout.json();

  assert.equal(body.data.items[0].unit_price, 1250000);
  assert.equal(body.data.subtotal, 2500000);
  assert.equal(body.data.shipping_cost, 25000);
  assert.equal(body.data.total_amount, 2525000);
});

test('29. Cart & Checkout gracefully fall back to in-memory storage when DB cart/order tables are missing (42P01)', async () => {
  mockCartTablesMissing = true;
  const sessionId = 'sess-mem-fallback';
  const headers = {
    'Content-Type': 'application/json',
    'X-Session-Id': sessionId,
  };

  const resAdd = await fetch(`${baseUrl}/api/v1/cart/items`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      product_id: 'PRD-002',
      size: 'M',
      quantity: 1,
      order_type: 'pre_order',
    }),
  });
  assert.equal(resAdd.status, 201);
  const addBody = await resAdd.json();
  assert.equal(addBody.meta.cart.source, 'memory_fallback');

  const resCheckout = await fetch(`${baseUrl}/api/v1/checkout`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      customer_name: 'Nadia Kusuma',
      customer_phone: '081298765432',
      shipping_address: 'Jl. Malioboro No. 45, Yogyakarta',
      shipping_city: 'Yogyakarta',
    }),
  });
  assert.equal(resCheckout.status, 201);
  const checkoutBody = await resCheckout.json();
  assert.equal(checkoutBody.meta.source, 'memory_fallback');
  assert.equal(checkoutBody.data.order_type, 'pre_order');
  assert.equal(checkoutBody.data.subtotal, 1850000);

  const resOrder = await fetch(
    `${baseUrl}/api/v1/checkout/orders/${checkoutBody.data.order_code}`
  );
  assert.equal(resOrder.status, 200);
  const orderBody = await resOrder.json();
  assert.equal(orderBody.meta.source, 'memory_fallback');
});

test('30. database/data/recommendations.json contains 44 valid entries (176 total recommendations)', () => {
  const recsMap = require('../database/data/recommendations.json');
  const keys = Object.keys(recsMap);
  assert.equal(keys.length, 44);

  let totalRelations = 0;
  for (const key of keys) {
    const entry = recsMap[key];
    assert.equal(entry.product_id, key);
    assert.equal(Array.isArray(entry.recommendations), true);
    assert.equal(entry.recommendations.length, 4);

    for (const rec of entry.recommendations) {
      totalRelations += 1;
      assert.notEqual(rec.product_id, key);
      assert.equal(
        typeof rec.similarity_score === 'number' &&
          rec.similarity_score >= 0 &&
          rec.similarity_score <= 1,
        true
      );
      assert.equal(Number.isInteger(rec.rank) && rec.rank >= 1, true);
    }
  }
  assert.equal(totalRelations, 176);
});

test('31. GET /api/v1/products/PRD-001/recommendations returns ranked DB recommendations', async () => {
  const res = await fetch(`${baseUrl}/api/v1/products/PRD-001/recommendations`);
  assert.equal(res.status, 200);
  const body = await res.json();

  assert.equal(body.success, true);
  assert.equal(body.meta.source, 'database');
  assert.equal(body.data.product_id, 'PRD-001');
  assert.equal(body.data.recommendations.length, 2);
  assert.equal(body.data.recommendations[0].id, 'PRD-002');
  assert.equal(body.data.recommendations[0].rank, 1);
  assert.equal(body.data.recommendations[0].similarity_score, 0.9125);
  assert.match(body.data.recommendations[0].match_reason, /Bahan Sutra/);
});

test('32. GET /api/v1/products/PRD-001/recommendations supports limit and minScore filters', async () => {
  const res = await fetch(`${baseUrl}/api/v1/products/PRD-001/recommendations?limit=1&minScore=0.85`);
  assert.equal(res.status, 200);
  const body = await res.json();

  assert.equal(body.success, true);
  assert.equal(body.data.recommendations.length, 1);
  assert.equal(body.data.recommendations[0].id, 'PRD-002');
  assert.equal(body.meta.filters.limit, 1);
  assert.equal(body.meta.filters.minScore, 0.85);

  const resInvalid = await fetch(`${baseUrl}/api/v1/products/PRD-001/recommendations?minScore=1.5`);
  assert.equal(resInvalid.status, 400);
  const bodyInvalid = await resInvalid.json();
  assert.equal(bodyInvalid.error.code, 'VALIDATION_ERROR');
});

test('33. GET /api/v1/products/NON-EXISTENT/recommendations returns 404 PRODUCT_NOT_FOUND', async () => {
  const res = await fetch(`${baseUrl}/api/v1/products/NON-EXISTENT/recommendations`);
  assert.equal(res.status, 404);
  const body = await res.json();

  assert.equal(body.success, false);
  assert.equal(body.error.code, 'PRODUCT_NOT_FOUND');
});

test('34. GET /api/v1/products/BRK-001/recommendations falls back to recommendations.json when DB is down', async () => {
  mockDbSimulateDown = true;

  const res = await fetch(`${baseUrl}/api/v1/products/BRK-001/recommendations`);
  assert.equal(res.status, 200);
  const body = await res.json();

  assert.equal(body.success, true);
  assert.equal(body.meta.source, 'json_fallback');
  assert.equal(body.data.product_id, 'BRK-001');
  assert.equal(body.data.recommendations.length, 4);
  assert.equal(body.data.recommendations[0].id, 'BRK-002');
  assert.equal(body.data.recommendations[0].rank, 1);
  assert.equal(body.data.recommendations[0].similarity_score, 0.5968);
});

test('35. GET /api/v1/recommendations and /api/v1/recommendations/:id aliases work cleanly', async () => {
  mockDbSimulateDown = true;

  const resDetail = await fetch(`${baseUrl}/api/v1/recommendations/BRK-001?limit=2`);
  assert.equal(resDetail.status, 200);
  const bodyDetail = await resDetail.json();
  assert.equal(bodyDetail.data.product_id, 'BRK-001');
  assert.equal(bodyDetail.data.recommendations.length, 2);

  const resAll = await fetch(`${baseUrl}/api/v1/recommendations?page=1&limit=5`);
  assert.equal(resAll.status, 200);
  const bodyAll = await resAll.json();
  assert.equal(bodyAll.success, true);
  assert.equal(bodyAll.data.length, 5);
  assert.equal(bodyAll.meta.pagination.totalItems, 44);
  assert.equal(bodyAll.meta.source, 'json_fallback');
});
