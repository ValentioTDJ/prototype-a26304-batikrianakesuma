const { AppError } = require('./errorHandler');

const ALLOWED_SORTS = new Set([
  'newest',
  'oldest',
  'price_asc',
  'price_desc',
  'name_asc',
  'name_desc',
]);

const ALLOWED_HISTORY_ROLES = new Set(['user', 'assistant']);

const parseOptionalNonNegativeNumber = (rawValue, fieldName, errors) => {
  if (rawValue === undefined || rawValue === null || rawValue === '') {
    return undefined;
  }
  const num = Number(rawValue);
  if (!Number.isFinite(num) || num < 0) {
    errors.push({ field: fieldName, message: `${fieldName} harus berupa angka >= 0.` });
    return undefined;
  }
  return num;
};

const parseOptionalPositiveInt = (rawValue, fieldName, defaultValue, min, max, errors) => {
  if (rawValue === undefined || rawValue === null || rawValue === '') {
    return defaultValue;
  }
  const parsed = Number(rawValue);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    errors.push({
      field: fieldName,
      message: `${fieldName} harus berupa bilangan bulat antara ${min} dan ${max}.`,
    });
    return defaultValue;
  }
  return parsed;
};

const validateProductQuery = (req, res, next) => {
  const errors = [];
  const query = req.query || {};

  const rawSearch = query.q !== undefined ? query.q : query.search;
  let search = '';
  if (rawSearch !== undefined && rawSearch !== null) {
    if (typeof rawSearch !== 'string') {
      errors.push({ field: 'q', message: 'Kata kunci pencarian harus berupa teks.' });
    } else {
      search = rawSearch.trim();
      if (search.length > 150) {
        errors.push({ field: 'q', message: 'Kata kunci pencarian maksimal 150 karakter.' });
      }
    }
  }

  let categories = [];
  if (query.category !== undefined && query.category !== null && query.category !== '') {
    const rawCategories = Array.isArray(query.category) ? query.category : [query.category];
    categories = rawCategories
      .flatMap((entry) => (typeof entry === 'string' ? entry.split(',') : []))
      .map((item) => item.trim())
      .filter(Boolean);
  }

  const rawMinPrice = query.minPrice !== undefined ? query.minPrice : query.min_price;
  const rawMaxPrice = query.maxPrice !== undefined ? query.maxPrice : query.max_price;
  const minPrice = parseOptionalNonNegativeNumber(rawMinPrice, 'minPrice', errors);
  const maxPrice = parseOptionalNonNegativeNumber(rawMaxPrice, 'maxPrice', errors);

  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    errors.push({
      field: 'priceRange',
      message: 'minPrice tidak boleh lebih besar daripada maxPrice.',
    });
  }

  let sort = 'newest';
  if (query.sort !== undefined && query.sort !== null && query.sort !== '') {
    if (typeof query.sort !== 'string' || !ALLOWED_SORTS.has(query.sort.trim())) {
      errors.push({
        field: 'sort',
        message: `sort harus salah satu dari: ${Array.from(ALLOWED_SORTS).join(', ')}.`,
      });
    } else {
      sort = query.sort.trim();
    }
  }

  const page = parseOptionalPositiveInt(query.page, 'page', 1, 1, 100000, errors);
  const limit = parseOptionalPositiveInt(query.limit, 'limit', 20, 1, 100, errors);

  if (errors.length > 0) {
    return next(new AppError('Parameter query tidak valid', 400, 'VALIDATION_ERROR', errors));
  }

  req.validatedQuery = {
    search,
    categories,
    minPrice,
    maxPrice,
    sort,
    page,
    limit,
  };
  return next();
};

const validateProductIdParam = (req, res, next) => {
  const rawId = req.params && req.params.id;
  const id = typeof rawId === 'string' ? rawId.trim() : '';

  if (!id || id.length > 50) {
    return next(
      new AppError('ID produk tidak valid', 400, 'VALIDATION_ERROR', [
        { field: 'id', message: 'ID produk wajib diisi dan maksimal 50 karakter.' },
      ])
    );
  }

  req.validatedParams = { id };
  return next();
};

const validateChatRequest = (req, res, next) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return next(
      new AppError('Request body harus berupa objek JSON', 400, 'VALIDATION_ERROR')
    );
  }

  const errors = [];
  let message = '';
  if (typeof body.message !== 'string' || !body.message.trim()) {
    errors.push({ field: 'message', message: 'Pesan chat wajib diisi dan tidak boleh kosong.' });
  } else {
    message = body.message.trim();
    if (message.length > 1000) {
      errors.push({ field: 'message', message: 'Pesan chat maksimal 1000 karakter.' });
    }
  }

  const rawSessionId = body.session_id !== undefined ? body.session_id : body.sessionId;
  let sessionId;
  if (rawSessionId !== undefined && rawSessionId !== null && rawSessionId !== '') {
    if (typeof rawSessionId !== 'string' || rawSessionId.trim().length > 100) {
      errors.push({
        field: 'session_id',
        message: 'session_id harus berupa teks maksimal 100 karakter.',
      });
    } else {
      sessionId = rawSessionId.trim();
    }
  }

  let history = [];
  if (body.history !== undefined) {
    if (!Array.isArray(body.history)) {
      errors.push({ field: 'history', message: 'history harus berupa array.' });
    } else if (body.history.length > 20) {
      errors.push({ field: 'history', message: 'history maksimal berisi 20 item.' });
    } else {
      for (let i = 0; i < body.history.length; i += 1) {
        const item = body.history[i];
        if (!item || typeof item !== 'object' || Array.isArray(item)) {
          errors.push({ field: `history[${i}]`, message: 'Item history harus berupa objek.' });
          continue;
        }
        if (!ALLOWED_HISTORY_ROLES.has(item.role)) {
          errors.push({
            field: `history[${i}].role`,
            message: "role pada history harus 'user' atau 'assistant'.",
          });
        }
        if (typeof item.content !== 'string' || !item.content.trim()) {
          errors.push({
            field: `history[${i}].content`,
            message: 'content pada history wajib berupa teks yang tidak kosong.',
          });
        }
      }
      if (errors.length === 0) {
        history = body.history.map((item) => ({
          role: item.role,
          content: item.content.trim(),
        }));
      }
    }
  }

  if (errors.length > 0) {
    return next(new AppError('Data chat tidak valid', 400, 'VALIDATION_ERROR', errors));
  }

  req.validatedBody = {
    message,
    sessionId,
    history,
  };
  return next();
};

const parseCsvStrings = (rawValue) => {
  if (rawValue === undefined || rawValue === null || rawValue === '') {
    return [];
  }
  const list = Array.isArray(rawValue) ? rawValue : [rawValue];
  return list
    .flatMap((entry) => (typeof entry === 'string' ? entry.split(',') : []))
    .map((item) => item.trim())
    .filter(Boolean);
};

const validateFaqQuery = (req, res, next) => {
  const errors = [];
  const query = req.query || {};

  const rawSearch = query.q !== undefined ? query.q : query.search;
  let search = '';
  if (rawSearch !== undefined && rawSearch !== null) {
    if (typeof rawSearch !== 'string') {
      errors.push({ field: 'q', message: 'Kata kunci pencarian harus berupa teks.' });
    } else {
      search = rawSearch.trim();
      if (search.length > 150) {
        errors.push({ field: 'q', message: 'Kata kunci pencarian maksimal 150 karakter.' });
      }
    }
  }

  const rawTopic = query.topic !== undefined ? query.topic : query.category;
  const topics = parseCsvStrings(rawTopic);

  let keyword = '';
  if (query.keyword !== undefined && query.keyword !== null) {
    if (typeof query.keyword !== 'string') {
      errors.push({ field: 'keyword', message: 'keyword harus berupa teks.' });
    } else {
      keyword = query.keyword.trim();
      if (keyword.length > 100) {
        errors.push({ field: 'keyword', message: 'keyword maksimal 100 karakter.' });
      }
    }
  }

  let status = 'Aktif';
  if (query.status !== undefined && query.status !== null && query.status !== '') {
    if (typeof query.status !== 'string') {
      errors.push({ field: 'status', message: 'status harus berupa teks.' });
    } else {
      status = query.status.trim();
    }
  }

  let includeEmbedding = false;
  if (query.includeEmbedding !== undefined && query.includeEmbedding !== null && query.includeEmbedding !== '') {
    const rawFlag = String(query.includeEmbedding).trim().toLowerCase();
    if (rawFlag === 'true' || rawFlag === '1') {
      includeEmbedding = true;
    } else if (rawFlag === 'false' || rawFlag === '0') {
      includeEmbedding = false;
    } else {
      errors.push({
        field: 'includeEmbedding',
        message: 'includeEmbedding harus bernilai true atau false.',
      });
    }
  }

  const page = parseOptionalPositiveInt(query.page, 'page', 1, 1, 100000, errors);
  const limit = parseOptionalPositiveInt(query.limit, 'limit', 50, 1, 100, errors);

  if (errors.length > 0) {
    return next(new AppError('Parameter query FAQ tidak valid', 400, 'VALIDATION_ERROR', errors));
  }

  req.validatedQuery = {
    search,
    topics,
    keyword,
    status,
    includeEmbedding,
    page,
    limit,
  };
  return next();
};

const validateFaqIdParam = (req, res, next) => {
  const rawId = req.params && req.params.id;
  const id = typeof rawId === 'string' ? rawId.trim() : '';

  if (!id || id.length > 50) {
    return next(
      new AppError('ID FAQ tidak valid', 400, 'VALIDATION_ERROR', [
        { field: 'id', message: 'ID FAQ wajib diisi dan maksimal 50 karakter.' },
      ])
    );
  }

  req.validatedParams = { id };
  return next();
};

module.exports = {
  validateProductQuery,
  validateProductIdParam,
  validateChatRequest,
  validateFaqQuery,
  validateFaqIdParam,
};
