const fs = require('fs');
const path = require('path');
const db = require('../config/db');

const RECOMMENDATIONS_JSON_PATH = path.join(
  __dirname,
  '..',
  '..',
  'database',
  'data',
  'recommendations.json'
);

let cachedLocalRecommendations = null;

const loadLocalRecommendations = () => {
  if (cachedLocalRecommendations !== null) {
    return cachedLocalRecommendations;
  }
  if (!fs.existsSync(RECOMMENDATIONS_JSON_PATH)) {
    cachedLocalRecommendations = {};
    return cachedLocalRecommendations;
  }
  const raw = fs.readFileSync(RECOMMENDATIONS_JSON_PATH, 'utf8');
  const parsed = JSON.parse(raw);
  cachedLocalRecommendations = parsed && typeof parsed === 'object' ? parsed : {};
  return cachedLocalRecommendations;
};

const clearLocalRecommendationsCache = () => {
  cachedLocalRecommendations = null;
};

const isDbFallbackError = (err) => {
  if (!err) return false;
  const fallbackCodes = new Set([
    'ECONNREFUSED',
    'ENOTFOUND',
    'ETIMEDOUT',
    '42P01',
    '42703',
    '28P01',
    '28000',
    '3D000',
  ]);
  if (err.code && fallbackCodes.has(err.code)) {
    return true;
  }
  const msg = String(err.message || '');
  return /SASL|password authentication failed|database .* does not exist/i.test(msg);
};

const normalizeRecommendationItem = (row) => {
  const id = row.id || row.recommended_product_id || row.product_id;
  const price =
    row.price !== undefined && row.price !== null
      ? Number(row.price)
      : row.harga_min !== undefined && row.harga_min !== null
        ? Number(row.harga_min)
        : 0;

  return {
    rank: row.rank !== undefined && row.rank !== null ? Number(row.rank) : null,
    id,
    product_id: id,
    name: row.name || row.nama_produk || null,
    category: row.category || row.kategori || null,
    sub_category: row.sub_kategori || null,
    price,
    price_label: row.harga_display || null,
    is_preorder:
      row.is_preorder !== undefined ? Boolean(row.is_preorder) : price === 0,
    material: row.material || row.bahan_utama || null,
    motif: row.motif || null,
    color: row.color || row.warna || null,
    sizes: Array.isArray(row.sizes) ? row.sizes : [],
    image_url: row.image_url || row.gambar || null,
    product_url: row.link_produk || null,
    is_dummy: Boolean(row.is_dummy),
    similarity_score:
      row.similarity_score !== null && row.similarity_score !== undefined
        ? Number(row.similarity_score)
        : null,
    match_reason: row.match_reason || null,
  };
};

const getLocalRecommendationEntry = (productId) => {
  const map = loadLocalRecommendations();
  if (Array.isArray(map)) {
    return null;
  }
  if (map[productId]) {
    return map[productId];
  }
  const target = String(productId || '').trim().toLowerCase();
  const matchedKey = Object.keys(map).find(
    (k) =>
      k.toLowerCase() === target ||
      String((map[k] && map[k].product_id) || '').toLowerCase() === target
  );
  return matchedKey ? map[matchedKey] : null;
};

const getRecommendationsFromLocalJson = (productId, { limit = 4, minScore } = {}) => {
  const entry = getLocalRecommendationEntry(productId);
  if (!entry) {
    return null;
  }

  let list = Array.isArray(entry.recommendations)
    ? entry.recommendations.map(normalizeRecommendationItem)
    : [];

  if (minScore !== undefined) {
    list = list.filter(
      (item) => item.similarity_score !== null && item.similarity_score >= minScore
    );
  }

  list.sort((a, b) => {
    const rankA = a.rank !== null ? a.rank : Number.MAX_SAFE_INTEGER;
    const rankB = b.rank !== null ? b.rank : Number.MAX_SAFE_INTEGER;
    if (rankA !== rankB) return rankA - rankB;
    return (b.similarity_score || 0) - (a.similarity_score || 0);
  });

  return {
    product_id: entry.product_id || productId,
    product_name: entry.nama_produk || null,
    category: entry.kategori || null,
    recommendations: list.slice(0, limit),
    source: 'json_fallback',
  };
};

const SORT_ORDER_MAP = {
  newest: 'created_at DESC, id ASC',
  oldest: 'created_at ASC, id ASC',
  price_asc: 'price ASC, id ASC',
  price_desc: 'price DESC, id ASC',
  name_asc: 'LOWER(name) ASC, id ASC',
  name_desc: 'LOWER(name) DESC, id ASC',
};

const PRODUCT_COLUMNS = `
  id, name, category, price, material, motif, color,
  sizes, care_instructions, description, image_url, is_dummy,
  created_at, updated_at
`;

const SEARCH_STOPWORDS = new Set([
  'apakah',
  'bagaimana',
  'kenapa',
  'mengapa',
  'dimana',
  'kapan',
  'siapa',
  'yang',
  'dan',
  'atau',
  'untuk',
  'dengan',
  'dari',
  'pada',
  'bisa',
  'boleh',
  'saya',
  'kami',
  'anda',
  'mohon',
  'tolong',
  'ingin',
  'mau',
  'tentang',
  'ada',
]);

const extractSearchTokens = (message) => {
  if (!message || typeof message !== 'string') return [];
  const cleaned = message
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 3 && !SEARCH_STOPWORDS.has(token));

  const unique = Array.from(new Set(cleaned)).slice(0, 5);
  if (unique.length > 0) return unique;

  const fallback = message.trim();
  return fallback ? [fallback] : [];
};

const getProducts = async ({
  search = '',
  categories = [],
  minPrice,
  maxPrice,
  sort = 'newest',
  page = 1,
  limit = 20,
} = {}) => {
  const conditions = [];
  const params = [];

  if (search) {
    params.push(`%${search}%`);
    const idx = params.length;
    conditions.push(
      `(name ILIKE $${idx} OR COALESCE(description, '') ILIKE $${idx} OR COALESCE(motif, '') ILIKE $${idx} OR COALESCE(material, '') ILIKE $${idx} OR category ILIKE $${idx} OR COALESCE(color, '') ILIKE $${idx})`
    );
  }

  if (Array.isArray(categories) && categories.length > 0) {
    params.push(categories.map((cat) => cat.toLowerCase()));
    conditions.push(`LOWER(category) = ANY($${params.length}::text[])`);
  }

  if (minPrice !== undefined) {
    params.push(minPrice);
    conditions.push(`price >= $${params.length}`);
  }

  if (maxPrice !== undefined) {
    params.push(maxPrice);
    conditions.push(`price <= $${params.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const orderBy = SORT_ORDER_MAP[sort] || SORT_ORDER_MAP.newest;

  const countSql = `SELECT COUNT(*)::int AS total FROM products ${whereClause}`;
  const countResult = await db.query(countSql, params);
  const totalItems = countResult.rows[0] ? Number(countResult.rows[0].total) : 0;

  const offset = (page - 1) * limit;
  const dataParams = [...params, limit, offset];
  const limitIdx = params.length + 1;
  const offsetIdx = params.length + 2;

  const dataSql = `
    SELECT ${PRODUCT_COLUMNS}
    FROM products
    ${whereClause}
    ORDER BY ${orderBy}
    LIMIT $${limitIdx} OFFSET $${offsetIdx}
  `;
  const dataResult = await db.query(dataSql, dataParams);

  const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / limit);

  return {
    items: dataResult.rows,
    pagination: {
      page,
      limit,
      totalItems,
      totalPages,
      hasNextPage: totalPages > 0 && page < totalPages,
      hasPrevPage: page > 1 && totalPages > 0,
    },
    filters: {
      search: search || null,
      categories,
      minPrice: minPrice !== undefined ? minPrice : null,
      maxPrice: maxPrice !== undefined ? maxPrice : null,
      sort,
    },
  };
};

const getProductById = async (id) => {
  const productSql = `
    SELECT ${PRODUCT_COLUMNS}
    FROM products
    WHERE id = $1
  `;
  const productResult = await db.query(productSql, [id]);
  if (productResult.rows.length === 0) {
    return null;
  }

  const recommendationsSql = `
    SELECT
      p.id,
      p.name,
      p.category,
      p.price,
      p.material,
      p.motif,
      p.color,
      p.sizes,
      p.image_url,
      p.is_dummy,
      pr.similarity_score,
      pr.rank,
      pr.match_reason
    FROM product_recommendations pr
    INNER JOIN products p ON p.id = pr.recommended_product_id
    WHERE pr.product_id = $1
    ORDER BY pr.rank ASC NULLS LAST, pr.similarity_score DESC NULLS LAST, p.name ASC
    LIMIT 6
  `;

  let recommendations = [];
  try {
    const recommendationsResult = await db.query(recommendationsSql, [id]);
    recommendations = recommendationsResult.rows.map(normalizeRecommendationItem);
  } catch (err) {
    if (!isDbFallbackError(err)) {
      throw err;
    }
  }

  if (recommendations.length === 0) {
    const localRecs = getRecommendationsFromLocalJson(id, { limit: 6 });
    if (localRecs) {
      recommendations = localRecs.recommendations;
    }
  }

  return {
    ...productResult.rows[0],
    recommendations,
  };
};

const getProductRecommendations = async (productId, { limit = 4, minScore } = {}) => {
  try {
    const productSql = `
      SELECT id, name, category
      FROM products
      WHERE id = $1
      LIMIT 1
    `;
    const productResult = await db.query(productSql, [productId]);
    if (productResult.rows.length === 0) {
      return null;
    }

    const product = productResult.rows[0];
    const params = [product.id];
    const conditions = ['pr.product_id = $1'];

    if (minScore !== undefined) {
      params.push(minScore);
      conditions.push(`pr.similarity_score >= $${params.length}`);
    }

    params.push(limit);
    const recSql = `
      SELECT
        p.id,
        p.name,
        p.category,
        p.price,
        p.material,
        p.motif,
        p.color,
        p.sizes,
        p.image_url,
        p.is_dummy,
        pr.similarity_score,
        pr.rank,
        pr.match_reason
      FROM product_recommendations pr
      INNER JOIN products p ON p.id = pr.recommended_product_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY pr.rank ASC NULLS LAST, pr.similarity_score DESC NULLS LAST, p.name ASC
      LIMIT $${params.length}
    `;

    const recResult = await db.query(recSql, params);
    const recommendations = recResult.rows.map(normalizeRecommendationItem);

    if (recommendations.length === 0 && minScore === undefined) {
      const localRecs = getRecommendationsFromLocalJson(product.id, { limit, minScore });
      if (localRecs && localRecs.recommendations.length > 0) {
        return {
          product_id: product.id,
          product_name: product.name,
          category: product.category,
          recommendations: localRecs.recommendations,
          source: 'json_fallback',
        };
      }
    }

    return {
      product_id: product.id,
      product_name: product.name,
      category: product.category,
      recommendations,
      source: 'database',
    };
  } catch (err) {
    if (!isDbFallbackError(err)) {
      throw err;
    }
    return getRecommendationsFromLocalJson(productId, { limit, minScore });
  }
};

const getAllRecommendationsFromLocalJson = ({ page = 1, limit = 10 } = {}) => {
  const map = loadLocalRecommendations();
  const entries = Array.isArray(map) ? [] : Object.values(map);
  const totalItems = entries.length;
  const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / limit);
  const offset = (page - 1) * limit;

  const items = entries.slice(offset, offset + limit).map((entry) => ({
    product_id: entry.product_id,
    product_name: entry.nama_produk || null,
    category: entry.kategori || null,
    recommendations: Array.isArray(entry.recommendations)
      ? entry.recommendations.map(normalizeRecommendationItem)
      : [],
  }));

  return {
    items,
    pagination: {
      page,
      limit,
      totalItems,
      totalPages,
      hasNextPage: totalPages > 0 && page < totalPages,
      hasPrevPage: page > 1 && totalPages > 0,
    },
    source: 'json_fallback',
  };
};

const getAllRecommendations = async ({ page = 1, limit = 10 } = {}) => {
  try {
    const countSql = `
      SELECT COUNT(DISTINCT product_id)::int AS total
      FROM product_recommendations
    `;
    const countResult = await db.query(countSql);
    const totalItems = countResult.rows[0] ? Number(countResult.rows[0].total) : 0;

    if (totalItems === 0) {
      const local = getAllRecommendationsFromLocalJson({ page, limit });
      if (local.items.length > 0) {
        return local;
      }
    }

    const offset = (page - 1) * limit;
    const sourcesSql = `
      SELECT DISTINCT p.id, p.name, p.category
      FROM product_recommendations pr
      INNER JOIN products p ON p.id = pr.product_id
      ORDER BY p.id ASC
      LIMIT $1 OFFSET $2
    `;
    const sourcesResult = await db.query(sourcesSql, [limit, offset]);
    const sourceIds = sourcesResult.rows.map((r) => r.id);

    const recsBySource = new Map();
    if (sourceIds.length > 0) {
      const detailsSql = `
        SELECT
          pr.product_id AS source_product_id,
          p.id,
          p.name,
          p.category,
          p.price,
          p.material,
          p.motif,
          p.color,
          p.sizes,
          p.image_url,
          p.is_dummy,
          pr.similarity_score,
          pr.rank,
          pr.match_reason
        FROM product_recommendations pr
        INNER JOIN products p ON p.id = pr.recommended_product_id
        WHERE pr.product_id = ANY($1::text[])
        ORDER BY pr.product_id ASC, pr.rank ASC NULLS LAST, pr.similarity_score DESC NULLS LAST
      `;
      const detailsResult = await db.query(detailsSql, [sourceIds]);
      for (const row of detailsResult.rows) {
        if (!recsBySource.has(row.source_product_id)) {
          recsBySource.set(row.source_product_id, []);
        }
        recsBySource.get(row.source_product_id).push(normalizeRecommendationItem(row));
      }
    }

    const items = sourcesResult.rows.map((src) => ({
      product_id: src.id,
      product_name: src.name,
      category: src.category,
      recommendations: recsBySource.get(src.id) || [],
    }));

    const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / limit);

    return {
      items,
      pagination: {
        page,
        limit,
        totalItems,
        totalPages,
        hasNextPage: totalPages > 0 && page < totalPages,
        hasPrevPage: page > 1 && totalPages > 0,
      },
      source: 'database',
    };
  } catch (err) {
    if (!isDbFallbackError(err)) {
      throw err;
    }
    return getAllRecommendationsFromLocalJson({ page, limit });
  }
};

const searchProductsForFallback = async (message, limit = 3) => {
  const tokens = extractSearchTokens(message);
  if (tokens.length === 0) {
    return [];
  }

  const patterns = tokens.map((token) => `%${token}%`);
  const sql = `
    SELECT id, name, category, price, material, motif, color, sizes, image_url, is_dummy
    FROM products
    WHERE
      name ILIKE ANY($1::text[])
      OR category ILIKE ANY($1::text[])
      OR COALESCE(motif, '') ILIKE ANY($1::text[])
      OR COALESCE(material, '') ILIKE ANY($1::text[])
      OR COALESCE(description, '') ILIKE ANY($1::text[])
    ORDER BY created_at DESC, id ASC
    LIMIT $2
  `;

  const result = await db.query(sql, [patterns, limit]);
  return result.rows;
};

module.exports = {
  getProducts,
  getProductById,
  getProductRecommendations,
  getAllRecommendations,
  searchProductsForFallback,
  loadLocalRecommendations,
  clearLocalRecommendationsCache,
};
