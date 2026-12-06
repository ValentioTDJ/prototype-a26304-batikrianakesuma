const db = require('../config/db');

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
      pr.similarity_score
    FROM product_recommendations pr
    INNER JOIN products p ON p.id = pr.recommended_product_id
    WHERE pr.product_id = $1
    ORDER BY pr.similarity_score DESC NULLS LAST, p.name ASC
    LIMIT 6
  `;
  const recommendationsResult = await db.query(recommendationsSql, [id]);
  const recommendations = recommendationsResult.rows.map((row) => ({
    ...row,
    similarity_score: row.similarity_score !== null ? Number(row.similarity_score) : null,
  }));

  return {
    ...productResult.rows[0],
    recommendations,
  };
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
  searchProductsForFallback,
};
