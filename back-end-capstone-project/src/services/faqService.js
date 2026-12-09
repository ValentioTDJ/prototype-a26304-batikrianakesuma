const fs = require('fs');
const path = require('path');
const db = require('../config/db');
const env = require('../config/env');

const FAQS_JSON_PATH = path.join(__dirname, '..', '..', 'database', 'data', 'faqs.json');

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

let cachedLocalFaqs = null;

const loadLocalFaqs = () => {
  if (cachedLocalFaqs !== null) {
    return cachedLocalFaqs;
  }
  if (!fs.existsSync(FAQS_JSON_PATH)) {
    cachedLocalFaqs = [];
    return cachedLocalFaqs;
  }
  const raw = fs.readFileSync(FAQS_JSON_PATH, 'utf8');
  const parsed = JSON.parse(raw);
  cachedLocalFaqs = Array.isArray(parsed) ? parsed : [];
  return cachedLocalFaqs;
};

const clearLocalFaqs = () => {
  cachedLocalFaqs = null;
};

const normalizeFaqRecord = (row, { includeEmbedding = false } = {}) => {
  const rawMetadata =
    row && row.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
      ? row.metadata
      : {};

  const keywords = Array.isArray(rawMetadata.keywords)
    ? rawMetadata.keywords
    : Array.isArray(row.keywords)
      ? row.keywords
      : [];

  const topic = row.topic || row.category || null;
  const id = row.faq_id || row.id;

  const normalized = {
    id,
    faq_id: id,
    chunk_id: row.chunk_id || null,
    topic,
    category: row.category || topic,
    question: row.question,
    answer: row.answer,
    metadata: {
      brand: rawMetadata.brand ?? row.brand ?? 'Batik Riana Kesuma',
      snapshot_date: rawMetadata.snapshot_date ?? row.snapshot_date ?? null,
      related_products: rawMetadata.related_products ?? row.related_products ?? null,
      keywords,
      status: rawMetadata.status ?? row.status ?? 'Aktif',
    },
    is_dummy: Boolean(row.is_dummy),
  };

  if (includeEmbedding) {
    normalized.text_for_embedding = row.text_for_embedding || null;
  }

  if (row.created_at) {
    normalized.created_at = row.created_at;
  }

  return normalized;
};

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

const filterLocalFaqs = (
  records,
  { search = '', topics = [], keyword = '', status = 'Aktif' }
) => {
  const lowerTopics = Array.isArray(topics) ? topics.map((t) => t.toLowerCase()) : [];
  const lowerKeyword = keyword ? keyword.toLowerCase() : '';
  const lowerSearch = search ? search.toLowerCase() : '';
  const lowerStatus = status ? status.toLowerCase() : 'aktif';

  return records.filter((item) => {
    const recordStatus = (item.metadata.status || 'Aktif').toLowerCase();
    if (lowerStatus !== 'all' && recordStatus !== lowerStatus) {
      return false;
    }

    if (lowerTopics.length > 0) {
      const recordTopic = (item.topic || item.category || '').toLowerCase();
      if (!lowerTopics.includes(recordTopic)) {
        return false;
      }
    }

    if (lowerKeyword) {
      const hasKeyword = item.metadata.keywords.some((kw) =>
        String(kw).toLowerCase().includes(lowerKeyword)
      );
      if (!hasKeyword) {
        return false;
      }
    }

    if (lowerSearch) {
      const haystack = [
        item.question,
        item.answer,
        item.topic,
        item.metadata.related_products,
        item.text_for_embedding,
        ...item.metadata.keywords,
      ]
        .filter(Boolean)
        .map((val) => String(val).toLowerCase());

      if (!haystack.some((val) => val.includes(lowerSearch))) {
        return false;
      }
    }

    return true;
  });
};

const collectUniqueTopics = (records) => {
  const set = new Set();
  for (const item of records) {
    const topic = item.topic || item.category;
    if (topic) set.add(topic);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
};

const buildPagination = (page, limit, totalItems) => {
  const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / limit);
  return {
    page,
    limit,
    totalItems,
    totalPages,
    hasNextPage: totalPages > 0 && page < totalPages,
    hasPrevPage: page > 1 && totalPages > 0,
  };
};

const queryFaqsFromDb = async ({
  search = '',
  topics = [],
  keyword = '',
  status = 'Aktif',
  includeEmbedding = false,
  page = 1,
  limit = 50,
}) => {
  const conditions = [];
  const params = [];

  if (status && status.toLowerCase() !== 'all') {
    params.push(status);
    conditions.push(`LOWER(COALESCE(status, 'Aktif')) = LOWER($${params.length})`);
  }

  if (Array.isArray(topics) && topics.length > 0) {
    params.push(topics.map((t) => t.toLowerCase()));
    conditions.push(`LOWER(COALESCE(category, '')) = ANY($${params.length}::text[])`);
  }

  if (keyword) {
    params.push(`%${keyword}%`);
    conditions.push(
      `EXISTS (SELECT 1 FROM unnest(COALESCE(keywords, '{}')) kw WHERE kw ILIKE $${params.length})`
    );
  }

  if (search) {
    params.push(`%${search}%`);
    const idx = params.length;
    conditions.push(
      `(question ILIKE $${idx} OR answer ILIKE $${idx} OR COALESCE(category, '') ILIKE $${idx} OR COALESCE(related_products, '') ILIKE $${idx} OR COALESCE(text_for_embedding, '') ILIKE $${idx} OR EXISTS (SELECT 1 FROM unnest(COALESCE(keywords, '{}')) kw WHERE kw ILIKE $${idx}))`
    );
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const countSql = `SELECT COUNT(*)::int AS total FROM faqs ${whereClause}`;
  const countResult = await db.query(countSql, params);
  const totalItems = countResult.rows[0] ? Number(countResult.rows[0].total) : 0;

  const offset = (page - 1) * limit;
  const dataParams = [...params, limit, offset];
  const limitIdx = params.length + 1;
  const offsetIdx = params.length + 2;

  const dataSql = `
    SELECT
      id, chunk_id, category, question, answer,
      text_for_embedding, related_products, keywords,
      brand, snapshot_date, status, metadata, is_dummy, created_at
    FROM faqs
    ${whereClause}
    ORDER BY id ASC
    LIMIT $${limitIdx} OFFSET $${offsetIdx}
  `;
  const dataResult = await db.query(dataSql, dataParams);

  const topicsSql = `
    SELECT DISTINCT category
    FROM faqs
    WHERE category IS NOT NULL
    ORDER BY category ASC
  `;
  const topicsResult = await db.query(topicsSql);
  const availableTopics = topicsResult.rows.map((r) => r.category).filter(Boolean);

  return {
    items: dataResult.rows.map((row) => normalizeFaqRecord(row, { includeEmbedding })),
    pagination: buildPagination(page, limit, totalItems),
    filters: {
      search: search || null,
      topics,
      keyword: keyword || null,
      status,
      includeEmbedding,
    },
    topics: availableTopics,
    source: 'database',
  };
};

const getFaqsFromLocalJson = (
  {
    search = '',
    topics = [],
    keyword = '',
    status = 'Aktif',
    includeEmbedding = false,
    page = 1,
    limit = 50,
  },
  sourceLabel
) => {
  const allRecords = loadLocalFaqs().map((row) =>
    normalizeFaqRecord(row, { includeEmbedding: true })
  );
  const filtered = filterLocalFaqs(allRecords, { search, topics, keyword, status });
  const totalItems = filtered.length;
  const offset = (page - 1) * limit;
  const sliced = filtered.slice(offset, offset + limit).map((item) => {
    if (includeEmbedding) return item;
    const { text_for_embedding, ...rest } = item;
    return rest;
  });

  const activeRecords = allRecords.filter(
    (item) => (item.metadata.status || 'Aktif').toLowerCase() === 'aktif'
  );

  return {
    items: sliced,
    pagination: buildPagination(page, limit, totalItems),
    filters: {
      search: search || null,
      topics,
      keyword: keyword || null,
      status,
      includeEmbedding,
    },
    topics: collectUniqueTopics(activeRecords),
    source: sourceLabel,
  };
};

const getFaqs = async (params = {}, options = {}) => {
  const normalizedParams = {
    search: params.search || '',
    topics: Array.isArray(params.topics)
      ? params.topics
      : params.category
        ? [params.category]
        : [],
    keyword: params.keyword || '',
    status: params.status || 'Aktif',
    includeEmbedding: Boolean(params.includeEmbedding),
    page: params.page || 1,
    limit: params.limit || 50,
  };

  const dataSource = options.dataSource || env.faqDataSource || 'auto';

  if (dataSource === 'json') {
    return getFaqsFromLocalJson(normalizedParams, 'json');
  }

  try {
    return await queryFaqsFromDb(normalizedParams);
  } catch (err) {
    if (dataSource === 'db') {
      throw err;
    }
    return getFaqsFromLocalJson(normalizedParams, 'json_fallback');
  }
};

const getFaqTopicsFromLocalJson = (sourceLabel) => {
  const allRecords = loadLocalFaqs().map((row) => normalizeFaqRecord(row));
  const counts = new Map();
  let totalFaqs = 0;

  for (const item of allRecords) {
    if ((item.metadata.status || 'Aktif').toLowerCase() !== 'aktif') {
      continue;
    }
    totalFaqs += 1;
    const topic = item.topic || item.category;
    if (topic) {
      counts.set(topic, (counts.get(topic) || 0) + 1);
    }
  }

  const topics = Array.from(counts.entries())
    .map(([topic, count]) => ({ topic, count }))
    .sort((a, b) => a.topic.localeCompare(b.topic));

  return {
    topics,
    totalTopics: topics.length,
    totalFaqs,
    source: sourceLabel,
  };
};

const getFaqTopics = async (options = {}) => {
  const dataSource = options.dataSource || env.faqDataSource || 'auto';

  if (dataSource === 'json') {
    return getFaqTopicsFromLocalJson('json');
  }

  try {
    const sql = `
      SELECT category AS topic, COUNT(*)::int AS count
      FROM faqs
      WHERE LOWER(COALESCE(status, 'Aktif')) = 'aktif'
        AND category IS NOT NULL
      GROUP BY category
      ORDER BY category ASC
    `;
    const result = await db.query(sql);
    const topics = result.rows.map((row) => ({
      topic: row.topic,
      count: Number(row.count),
    }));
    const totalFaqs = topics.reduce((sum, item) => sum + item.count, 0);

    return {
      topics,
      totalTopics: topics.length,
      totalFaqs,
      source: 'database',
    };
  } catch (err) {
    if (dataSource === 'db') {
      throw err;
    }
    return getFaqTopicsFromLocalJson('json_fallback');
  }
};

const getFaqByIdFromLocalJson = (id, sourceLabel) => {
  const target = String(id).trim().toLowerCase();
  const match = loadLocalFaqs().find((row) => {
    const faqId = String(row.faq_id || row.id || '').toLowerCase();
    const chunkId = String(row.chunk_id || '').toLowerCase();
    return faqId === target || (chunkId && chunkId === target);
  });

  if (!match) {
    return null;
  }

  return {
    faq: normalizeFaqRecord(match, { includeEmbedding: true }),
    source: sourceLabel,
  };
};

const getFaqById = async (id, options = {}) => {
  const dataSource = options.dataSource || env.faqDataSource || 'auto';

  if (dataSource === 'json') {
    return getFaqByIdFromLocalJson(id, 'json');
  }

  try {
    const sql = `
      SELECT
        id, chunk_id, category, question, answer,
        text_for_embedding, related_products, keywords,
        brand, snapshot_date, status, metadata, is_dummy, created_at
      FROM faqs
      WHERE LOWER(id) = LOWER($1)
         OR LOWER(COALESCE(chunk_id, '')) = LOWER($1)
      LIMIT 1
    `;
    const result = await db.query(sql, [id]);
    if (result.rows.length === 0) {
      return null;
    }

    return {
      faq: normalizeFaqRecord(result.rows[0], { includeEmbedding: true }),
      source: 'database',
    };
  } catch (err) {
    if (dataSource === 'db') {
      throw err;
    }
    return getFaqByIdFromLocalJson(id, 'json_fallback');
  }
};

const searchLocalFaqsByTokens = (tokens, limit) => {
  const allRecords = loadLocalFaqs()
    .map((row) => normalizeFaqRecord(row, { includeEmbedding: true }))
    .filter((item) => (item.metadata.status || 'Aktif').toLowerCase() === 'aktif');

  const scored = [];
  for (const item of allRecords) {
    let score = 0;
    const keywordsLower = item.metadata.keywords.map((kw) => String(kw).toLowerCase());
    const topicLower = String(item.topic || '').toLowerCase();
    const questionLower = String(item.question || '').toLowerCase();
    const answerLower = String(item.answer || '').toLowerCase();
    const relatedLower = String(item.metadata.related_products || '').toLowerCase();

    for (const token of tokens) {
      if (keywordsLower.some((kw) => kw.includes(token))) score += 3;
      if (topicLower.includes(token)) score += 2;
      if (questionLower.includes(token)) score += 2;
      if (answerLower.includes(token) || relatedLower.includes(token)) score += 1;
    }

    if (score > 0) {
      scored.push({ item, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.item.id.localeCompare(b.item.id));
  return scored.slice(0, limit).map(({ item }) => {
    const { text_for_embedding, ...rest } = item;
    return rest;
  });
};

const searchFaqsForFallback = async (message, limit = 2, options = {}) => {
  const tokens = extractSearchTokens(message);
  if (tokens.length === 0) {
    return [];
  }

  const dataSource = options.dataSource || env.faqDataSource || 'auto';
  if (dataSource === 'json') {
    return searchLocalFaqsByTokens(tokens, limit);
  }

  const patterns = tokens.map((token) => `%${token}%`);
  const sql = `
    SELECT
      id, chunk_id, category, question, answer,
      related_products, keywords, brand, snapshot_date, status, metadata, is_dummy
    FROM faqs
    WHERE
      LOWER(COALESCE(status, 'Aktif')) = 'aktif'
      AND (
        question ILIKE ANY($1::text[])
        OR answer ILIKE ANY($1::text[])
        OR COALESCE(category, '') ILIKE ANY($1::text[])
        OR COALESCE(related_products, '') ILIKE ANY($1::text[])
        OR EXISTS (SELECT 1 FROM unnest(COALESCE(keywords, '{}')) kw WHERE kw ILIKE ANY($1::text[]))
      )
    ORDER BY created_at ASC, id ASC
    LIMIT $2
  `;

  try {
    const result = await db.query(sql, [patterns, limit]);
    return result.rows.map((row) => normalizeFaqRecord(row));
  } catch (err) {
    if (dataSource === 'db') {
      throw err;
    }
    return searchLocalFaqsByTokens(tokens, limit);
  }
};

module.exports = {
  getFaqs,
  getFaqTopics,
  getFaqById,
  searchFaqsForFallback,
  loadLocalFaqs,
  clearLocalFaqs,
  clearLocalFaqCache: clearLocalFaqs,
  normalizeFaqRecord,
};
