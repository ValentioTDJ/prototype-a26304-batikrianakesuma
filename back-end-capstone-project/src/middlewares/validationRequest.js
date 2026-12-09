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

const ALLOWED_ORDER_TYPES = new Set(['ready_stock', 'pre_order']);
const ALLOWED_SHIPPING_METHODS = new Set([
  'JNE_REG',
  'JNE_YES',
  'TIKI',
  'INSTANT_JABODETABEK',
  'DHL_INTERNATIONAL',
]);
const ALLOWED_PAYMENT_METHODS = new Set([
  'bank_transfer',
  'virtual_account',
  'credit_card',
  'dp_50_pre_order',
]);
const INDONESIAN_PHONE_REGEX = /^(\+62|62|0)8[1-9][0-9]{7,11}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const POSTAL_CODE_REGEX = /^\d{5}$/;

const validateSessionId = (req, res, next) => {
  const headerSession = req.headers && req.headers['x-session-id'];
  const querySession = req.query && (req.query.session_id ?? req.query.sessionId);
  const bodySession =
    req.body && typeof req.body === 'object' ? (req.body.session_id ?? req.body.sessionId) : undefined;

  const rawSession = headerSession ?? querySession ?? bodySession;
  const sessionId = typeof rawSession === 'string' ? rawSession.trim() : '';

  if (!sessionId || sessionId.length > 100) {
    return next(
      new AppError('Session ID wajib diisi', 400, 'VALIDATION_ERROR', [
        {
          field: 'session_id',
          message:
            'Sertakan session_id melalui header X-Session-Id, query session_id, atau body session_id (maksimal 100 karakter).',
        },
      ])
    );
  }

  req.validatedSessionId = sessionId;
  return next();
};

const validateOptionalTrimmedString = (rawValue, fieldName, maxLength, errors) => {
  if (rawValue === undefined || rawValue === null || rawValue === '') {
    return null;
  }
  if (typeof rawValue !== 'string') {
    errors.push({ field: fieldName, message: `${fieldName} harus berupa teks.` });
    return null;
  }
  const trimmed = rawValue.trim();
  if (trimmed.length > maxLength) {
    errors.push({
      field: fieldName,
      message: `${fieldName} maksimal ${maxLength} karakter.`,
    });
    return null;
  }
  return trimmed || null;
};

const validateAddCartItem = (req, res, next) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return next(new AppError('Request body harus berupa objek JSON', 400, 'VALIDATION_ERROR'));
  }

  const errors = [];
  const rawProductId = body.product_id !== undefined ? body.product_id : body.productId;
  const productId = typeof rawProductId === 'string' ? rawProductId.trim() : '';

  if (!productId || productId.length > 50) {
    errors.push({
      field: 'product_id',
      message: 'product_id wajib diisi dan maksimal 50 karakter.',
    });
  }

  const quantity = parseOptionalPositiveInt(body.quantity, 'quantity', 1, 1, 99, errors);

  let size = 'All Size';
  if (body.size !== undefined && body.size !== null && body.size !== '') {
    if (typeof body.size !== 'string' || !body.size.trim() || body.size.trim().length > 30) {
      errors.push({
        field: 'size',
        message: 'size harus berupa teks antara 1 hingga 30 karakter.',
      });
    } else {
      size = body.size.trim();
    }
  }

  const rawOrderType = body.order_type !== undefined ? body.order_type : body.orderType;
  let orderType = 'ready_stock';
  if (rawOrderType !== undefined && rawOrderType !== null && rawOrderType !== '') {
    if (typeof rawOrderType !== 'string' || !ALLOWED_ORDER_TYPES.has(rawOrderType.trim())) {
      errors.push({
        field: 'order_type',
        message: "order_type harus bernilai 'ready_stock' atau 'pre_order'.",
      });
    } else {
      orderType = rawOrderType.trim();
    }
  }

  const rawCustomSizeNotes =
    body.custom_size_notes !== undefined ? body.custom_size_notes : body.customSizeNotes;
  const customSizeNotes = validateOptionalTrimmedString(
    rawCustomSizeNotes,
    'custom_size_notes',
    500,
    errors
  );
  const notes = validateOptionalTrimmedString(body.notes, 'notes', 500, errors);

  if (errors.length > 0) {
    return next(
      new AppError('Data item keranjang tidak valid', 400, 'VALIDATION_ERROR', errors)
    );
  }

  req.validatedBody = {
    productId,
    quantity,
    size,
    orderType,
    customSizeNotes,
    notes,
  };
  return next();
};

const validateCartItemIdParam = (req, res, next) => {
  const rawItemId = req.params && req.params.itemId;
  const itemId = typeof rawItemId === 'string' ? rawItemId.trim() : '';

  if (!itemId || itemId.length > 50) {
    return next(
      new AppError('ID item keranjang tidak valid', 400, 'VALIDATION_ERROR', [
        { field: 'itemId', message: 'ID item keranjang wajib diisi dan maksimal 50 karakter.' },
      ])
    );
  }

  req.validatedParams = { itemId };
  return next();
};

const validateUpdateCartItem = (req, res, next) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return next(new AppError('Request body harus berupa objek JSON', 400, 'VALIDATION_ERROR'));
  }

  const hasOrderType = body.order_type !== undefined || body.orderType !== undefined;
  const hasCustomSizeNotes =
    body.custom_size_notes !== undefined || body.customSizeNotes !== undefined;
  const hasAnyField =
    body.quantity !== undefined ||
    body.size !== undefined ||
    hasOrderType ||
    hasCustomSizeNotes ||
    body.notes !== undefined;

  if (!hasAnyField) {
    return next(
      new AppError('Minimal satu field perubahan harus dikirim', 400, 'VALIDATION_ERROR', [
        {
          field: 'body',
          message:
            'Kirim minimal salah satu dari: quantity, size, order_type, custom_size_notes, atau notes.',
        },
      ])
    );
  }

  const errors = [];
  const updates = {};

  if (body.quantity !== undefined) {
    const parsedQty = Number(body.quantity);
    if (!Number.isInteger(parsedQty) || parsedQty < 1 || parsedQty > 99) {
      errors.push({
        field: 'quantity',
        message: 'quantity harus berupa bilangan bulat antara 1 dan 99.',
      });
    } else {
      updates.quantity = parsedQty;
    }
  }

  if (body.size !== undefined) {
    if (typeof body.size !== 'string' || !body.size.trim() || body.size.trim().length > 30) {
      errors.push({
        field: 'size',
        message: 'size harus berupa teks antara 1 hingga 30 karakter.',
      });
    } else {
      updates.size = body.size.trim();
    }
  }

  if (hasOrderType) {
    const rawOrderType = body.order_type !== undefined ? body.order_type : body.orderType;
    if (typeof rawOrderType !== 'string' || !ALLOWED_ORDER_TYPES.has(rawOrderType.trim())) {
      errors.push({
        field: 'order_type',
        message: "order_type harus bernilai 'ready_stock' atau 'pre_order'.",
      });
    } else {
      updates.orderType = rawOrderType.trim();
    }
  }

  if (hasCustomSizeNotes) {
    const rawCustom =
      body.custom_size_notes !== undefined ? body.custom_size_notes : body.customSizeNotes;
    updates.customSizeNotes = validateOptionalTrimmedString(
      rawCustom,
      'custom_size_notes',
      500,
      errors
    );
  }

  if (body.notes !== undefined) {
    updates.notes = validateOptionalTrimmedString(body.notes, 'notes', 500, errors);
  }

  if (errors.length > 0) {
    return next(
      new AppError('Data pembaruan keranjang tidak valid', 400, 'VALIDATION_ERROR', errors)
    );
  }

  req.validatedBody = updates;
  return next();
};

const validateCheckoutRequest = (req, res, next) => {
  const body = req.body;
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return next(new AppError('Request body harus berupa objek JSON', 400, 'VALIDATION_ERROR'));
  }

  const errors = [];

  const rawName = body.customer_name !== undefined ? body.customer_name : body.customerName;
  let customerName = '';
  if (typeof rawName !== 'string' || rawName.trim().length < 2 || rawName.trim().length > 150) {
    errors.push({
      field: 'customer_name',
      message: 'Nama lengkap penerima wajib diisi (2–150 karakter).',
    });
  } else {
    customerName = rawName.trim();
  }

  const rawPhone = body.customer_phone !== undefined ? body.customer_phone : body.customerPhone;
  let customerPhone = '';
  if (typeof rawPhone !== 'string' || !rawPhone.trim()) {
    errors.push({
      field: 'customer_phone',
      message: 'Nomor WhatsApp/HP penerima wajib diisi.',
    });
  } else {
    const normalizedPhone = rawPhone.replace(/[\s\-()]/g, '');
    if (!INDONESIAN_PHONE_REGEX.test(normalizedPhone)) {
      errors.push({
        field: 'customer_phone',
        message:
          'Format nomor WhatsApp/HP tidak valid. Gunakan format Indonesia (mis. 081234567890 atau +6281234567890).',
      });
    } else {
      customerPhone = normalizedPhone;
    }
  }

  const rawEmail = body.customer_email !== undefined ? body.customer_email : body.customerEmail;
  let customerEmail = null;
  if (rawEmail !== undefined && rawEmail !== null && String(rawEmail).trim() !== '') {
    if (typeof rawEmail !== 'string' || !EMAIL_REGEX.test(rawEmail.trim())) {
      errors.push({
        field: 'customer_email',
        message: 'Format email tidak valid.',
      });
    } else {
      customerEmail = rawEmail.trim();
    }
  }

  const rawAddress =
    body.shipping_address !== undefined ? body.shipping_address : body.shippingAddress;
  let shippingAddress = '';
  if (
    typeof rawAddress !== 'string' ||
    rawAddress.trim().length < 10 ||
    rawAddress.trim().length > 500
  ) {
    errors.push({
      field: 'shipping_address',
      message: 'Alamat pengiriman wajib diisi lengkap (10–500 karakter).',
    });
  } else {
    shippingAddress = rawAddress.trim();
  }

  const rawCity = body.shipping_city !== undefined ? body.shipping_city : body.shippingCity;
  let shippingCity = '';
  if (typeof rawCity !== 'string' || rawCity.trim().length < 2 || rawCity.trim().length > 100) {
    errors.push({
      field: 'shipping_city',
      message: 'Kota/Kabupaten tujuan wajib diisi (2–100 karakter).',
    });
  } else {
    shippingCity = rawCity.trim();
  }

  const rawPostalCode =
    body.shipping_postal_code !== undefined
      ? body.shipping_postal_code
      : body.shippingPostalCode;
  let shippingPostalCode = null;
  if (rawPostalCode !== undefined && rawPostalCode !== null && String(rawPostalCode).trim() !== '') {
    if (typeof rawPostalCode !== 'string' || !POSTAL_CODE_REGEX.test(rawPostalCode.trim())) {
      errors.push({
        field: 'shipping_postal_code',
        message: 'Kode pos harus terdiri dari 5 digit angka.',
      });
    } else {
      shippingPostalCode = rawPostalCode.trim();
    }
  }

  const rawShippingMethod =
    body.shipping_method !== undefined ? body.shipping_method : body.shippingMethod;
  let shippingMethod = 'JNE_REG';
  if (rawShippingMethod !== undefined && rawShippingMethod !== null && rawShippingMethod !== '') {
    if (
      typeof rawShippingMethod !== 'string' ||
      !ALLOWED_SHIPPING_METHODS.has(rawShippingMethod.trim())
    ) {
      errors.push({
        field: 'shipping_method',
        message: `shipping_method harus salah satu dari: ${Array.from(ALLOWED_SHIPPING_METHODS).join(', ')}.`,
      });
    } else {
      shippingMethod = rawShippingMethod.trim();
    }
  }

  const rawPaymentMethod =
    body.payment_method !== undefined ? body.payment_method : body.paymentMethod;
  let paymentMethod = 'bank_transfer';
  if (rawPaymentMethod !== undefined && rawPaymentMethod !== null && rawPaymentMethod !== '') {
    if (
      typeof rawPaymentMethod !== 'string' ||
      !ALLOWED_PAYMENT_METHODS.has(rawPaymentMethod.trim())
    ) {
      errors.push({
        field: 'payment_method',
        message: `payment_method harus salah satu dari: ${Array.from(ALLOWED_PAYMENT_METHODS).join(', ')}.`,
      });
    } else {
      paymentMethod = rawPaymentMethod.trim();
    }
  }

  const notes = validateOptionalTrimmedString(body.notes, 'notes', 500, errors);

  const rawClearCart = body.clear_cart !== undefined ? body.clear_cart : body.clearCart;
  let clearCart = true;
  if (rawClearCart !== undefined) {
    if (typeof rawClearCart !== 'boolean') {
      errors.push({ field: 'clear_cart', message: 'clear_cart harus bernilai boolean.' });
    } else {
      clearCart = rawClearCart;
    }
  }

  let items;
  if (body.items !== undefined) {
    if (!Array.isArray(body.items) || body.items.length === 0) {
      errors.push({
        field: 'items',
        message: 'items harus berupa array minimal berisi 1 produk.',
      });
    } else if (body.items.length > 50) {
      errors.push({
        field: 'items',
        message: 'items maksimal berisi 50 item per checkout.',
      });
    } else {
      items = [];
      for (let i = 0; i < body.items.length; i += 1) {
        const entry = body.items[i];
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
          errors.push({ field: `items[${i}]`, message: 'Setiap item harus berupa objek.' });
          continue;
        }
        const rawPid = entry.product_id !== undefined ? entry.product_id : entry.productId;
        const pid = typeof rawPid === 'string' ? rawPid.trim() : '';
        if (!pid || pid.length > 50) {
          errors.push({
            field: `items[${i}].product_id`,
            message: 'product_id pada item wajib diisi.',
          });
        }
        const qty = parseOptionalPositiveInt(
          entry.quantity,
          `items[${i}].quantity`,
          1,
          1,
          99,
          errors
        );

        let itemSize = 'All Size';
        if (entry.size !== undefined && entry.size !== null && entry.size !== '') {
          if (typeof entry.size !== 'string' || entry.size.trim().length > 30) {
            errors.push({
              field: `items[${i}].size`,
              message: 'size maksimal 30 karakter.',
            });
          } else {
            itemSize = entry.size.trim();
          }
        }

        const rawItemOrderType =
          entry.order_type !== undefined ? entry.order_type : entry.orderType;
        let itemOrderType = 'ready_stock';
        if (
          rawItemOrderType !== undefined &&
          rawItemOrderType !== null &&
          rawItemOrderType !== ''
        ) {
          if (
            typeof rawItemOrderType !== 'string' ||
            !ALLOWED_ORDER_TYPES.has(rawItemOrderType.trim())
          ) {
            errors.push({
              field: `items[${i}].order_type`,
              message: "order_type harus 'ready_stock' atau 'pre_order'.",
            });
          } else {
            itemOrderType = rawItemOrderType.trim();
          }
        }

        const rawItemCustom =
          entry.custom_size_notes !== undefined
            ? entry.custom_size_notes
            : entry.customSizeNotes;
        const itemCustom = validateOptionalTrimmedString(
          rawItemCustom,
          `items[${i}].custom_size_notes`,
          500,
          errors
        );

        items.push({
          productId: pid,
          quantity: qty,
          size: itemSize,
          orderType: itemOrderType,
          customSizeNotes: itemCustom,
        });
      }
    }
  }

  if (errors.length > 0) {
    return next(
      new AppError('Data formulir checkout tidak valid', 400, 'VALIDATION_ERROR', errors)
    );
  }

  req.validatedBody = {
    customerName,
    customerPhone,
    customerEmail,
    shippingAddress,
    shippingCity,
    shippingPostalCode,
    shippingMethod,
    paymentMethod,
    notes,
    clearCart,
    ...(items ? { items } : {}),
  };
  return next();
};

const validateOrderCodeParam = (req, res, next) => {
  const rawOrderCode = req.params && req.params.orderCode;
  const orderCode = typeof rawOrderCode === 'string' ? rawOrderCode.trim() : '';

  if (!orderCode || orderCode.length > 50) {
    return next(
      new AppError('Kode pesanan tidak valid', 400, 'VALIDATION_ERROR', [
        { field: 'orderCode', message: 'Kode pesanan wajib diisi dan maksimal 50 karakter.' },
      ])
    );
  }

  req.validatedParams = { orderCode };
  return next();
};

const validateRecommendationQuery = (req, res, next) => {
  const errors = [];
  const query = req.query || {};

  const limit = parseOptionalPositiveInt(query.limit, 'limit', 4, 1, 20, errors);
  const page = parseOptionalPositiveInt(query.page, 'page', 1, 1, 100000, errors);

  const rawMinScore = query.minScore !== undefined ? query.minScore : query.min_score;
  let minScore;
  if (rawMinScore !== undefined && rawMinScore !== null && rawMinScore !== '') {
    const parsed = Number(rawMinScore);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1) {
      errors.push({
        field: 'minScore',
        message: 'minScore harus berupa angka antara 0 dan 1.',
      });
    } else {
      minScore = parsed;
    }
  }

  if (errors.length > 0) {
    return next(
      new AppError('Parameter query rekomendasi tidak valid', 400, 'VALIDATION_ERROR', errors)
    );
  }

  req.validatedQuery = {
    limit,
    minScore,
    page,
  };
  return next();
};

module.exports = {
  validateProductQuery,
  validateProductIdParam,
  validateChatRequest,
  validateFaqQuery,
  validateFaqIdParam,
  validateSessionId,
  validateAddCartItem,
  validateCartItemIdParam,
  validateUpdateCartItem,
  validateCheckoutRequest,
  validateOrderCodeParam,
  validateRecommendationQuery,
};
