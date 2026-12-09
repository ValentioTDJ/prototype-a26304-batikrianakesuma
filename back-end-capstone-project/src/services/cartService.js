const crypto = require('crypto');
const db = require('../config/db');
const env = require('../config/env');
const { AppError } = require('../middlewares/errorHandler');

const memoryCartStore = new Map();

const clearMemoryCartStore = () => {
  memoryCartStore.clear();
};

const isDbFallbackError = (err) => {
  if (!err || err instanceof AppError) {
    return false;
  }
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

const getMemorySessionMap = (sessionId) => {
  if (!memoryCartStore.has(sessionId)) {
    memoryCartStore.set(sessionId, new Map());
  }
  return memoryCartStore.get(sessionId);
};

const buildCartSummary = (items) => {
  let totalQuantity = 0;
  let subtotal = 0;
  let readyStockCount = 0;
  let preOrderCount = 0;

  for (const item of items) {
    const qty = Number(item.quantity) || 0;
    const lineSub = Number(item.line_subtotal) || 0;
    totalQuantity += qty;
    subtotal += lineSub;
    if (item.order_type === 'pre_order') {
      preOrderCount += 1;
    } else {
      readyStockCount += 1;
    }
  }

  return {
    totalItems: items.length,
    totalQuantity,
    subtotal,
    hasPreOrder: preOrderCount > 0,
    readyStockCount,
    preOrderCount,
  };
};

const formatCartRow = (row) => {
  const unitPrice = Number(row.price !== undefined ? row.price : row.unit_price) || 0;
  const quantity = Number(row.quantity) || 1;
  return {
    id: row.id,
    session_id: row.session_id,
    product_id: row.product_id,
    product_name: row.product_name || row.name,
    category: row.category || null,
    price: unitPrice,
    material: row.material || null,
    motif: row.motif || null,
    color: row.color || null,
    image_url: row.image_url || null,
    is_dummy: Boolean(row.is_dummy),
    size: row.size,
    quantity,
    line_subtotal: unitPrice * quantity,
    order_type: row.order_type || 'ready_stock',
    custom_size_notes: row.custom_size_notes || null,
    notes: row.notes || null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
};

const lookupProduct = async (productId) => {
  const sql = `
    SELECT id, name, category, price, material, motif, color, sizes, image_url, is_dummy
    FROM products
    WHERE id = $1
  `;
  const result = await db.query(sql, [productId]);
  if (result.rows.length === 0) {
    throw new AppError('Produk tidak ditemukan di katalog', 404, 'PRODUCT_NOT_FOUND');
  }
  return result.rows[0];
};

const validateProductSize = (product, size, orderType = 'ready_stock') => {
  const trimmed = String(size || 'All Size').trim();
  const availableSizes = Array.isArray(product.sizes) ? product.sizes : [];

  if (availableSizes.length === 0) {
    return trimmed;
  }

  const matchedCanonical = availableSizes.find(
    (item) => String(item).toLowerCase() === trimmed.toLowerCase()
  );
  if (matchedCanonical) {
    return matchedCanonical;
  }

  if (trimmed.toLowerCase() === 'all size') {
    return 'All Size';
  }

  if (orderType === 'pre_order' && trimmed.toLowerCase() === 'custom') {
    return 'Custom';
  }

  throw new AppError(
    `Ukuran '${trimmed}' tidak tersedia untuk produk ini. Pilihan tersedia: ${availableSizes.join(', ')}${orderType === 'pre_order' ? ', Custom' : ''}.`,
    400,
    'INVALID_SIZE'
  );
};

const getMemoryCart = (sessionId, sourceLabel = 'memory') => {
  const sessionMap = getMemorySessionMap(sessionId);
  const items = Array.from(sessionMap.values())
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .map(formatCartRow);

  return {
    session_id: sessionId,
    items,
    summary: buildCartSummary(items),
    source: sourceLabel,
  };
};

const getCart = async (sessionId, options = {}) => {
  const storageMode = options.storageMode || env.cartStorageMode || 'auto';
  if (storageMode === 'memory') {
    return getMemoryCart(sessionId, 'memory');
  }

  const sql = `
    SELECT
      ci.id,
      ci.session_id,
      ci.product_id,
      ci.size,
      ci.quantity,
      ci.order_type,
      ci.custom_size_notes,
      ci.notes,
      ci.created_at,
      ci.updated_at,
      p.name AS product_name,
      p.category,
      p.price,
      p.material,
      p.motif,
      p.color,
      p.image_url,
      p.is_dummy
    FROM cart_items ci
    INNER JOIN products p ON p.id = ci.product_id
    WHERE ci.session_id = $1
    ORDER BY ci.created_at DESC, ci.id ASC
  `;

  try {
    const result = await db.query(sql, [sessionId]);
    const items = result.rows.map(formatCartRow);
    return {
      session_id: sessionId,
      items,
      summary: buildCartSummary(items),
      source: 'database',
    };
  } catch (err) {
    if (storageMode === 'db' || !isDbFallbackError(err)) {
      throw err;
    }
    return getMemoryCart(sessionId, 'memory_fallback');
  }
};

const addMemoryCartItem = (
  sessionId,
  product,
  { quantity, size, orderType, customSizeNotes, notes },
  sourceLabel
) => {
  const sessionMap = getMemorySessionMap(sessionId);
  const existing = Array.from(sessionMap.values()).find(
    (entry) =>
      entry.product_id === product.id &&
      entry.size === size &&
      entry.order_type === orderType
  );

  const now = new Date().toISOString();
  let saved;

  if (existing) {
    existing.quantity = Math.min(existing.quantity + quantity, 99);
    if (customSizeNotes !== null && customSizeNotes !== undefined) {
      existing.custom_size_notes = customSizeNotes;
    }
    if (notes !== null && notes !== undefined) {
      existing.notes = notes;
    }
    existing.updated_at = now;
    saved = existing;
  } else {
    const newId = `CART-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    saved = {
      id: newId,
      session_id: sessionId,
      product_id: product.id,
      product_name: product.name,
      category: product.category,
      price: Number(product.price),
      material: product.material,
      motif: product.motif,
      color: product.color,
      image_url: product.image_url,
      is_dummy: Boolean(product.is_dummy),
      size,
      quantity,
      order_type: orderType,
      custom_size_notes: customSizeNotes || null,
      notes: notes || null,
      created_at: now,
      updated_at: now,
    };
    sessionMap.set(newId, saved);
  }

  return {
    item: formatCartRow(saved),
    cart: getMemoryCart(sessionId, sourceLabel),
  };
};

const addCartItem = async (
  sessionId,
  {
    productId,
    quantity = 1,
    size = 'All Size',
    orderType = 'ready_stock',
    customSizeNotes = null,
    notes = null,
  },
  options = {}
) => {
  const storageMode = options.storageMode || env.cartStorageMode || 'auto';
  const product = await lookupProduct(productId);
  const resolvedSize = validateProductSize(product, size, orderType);

  if (storageMode === 'memory') {
    return addMemoryCartItem(
      sessionId,
      product,
      { quantity, size: resolvedSize, orderType, customSizeNotes, notes },
      'memory'
    );
  }

  const itemId = `CART-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const upsertSql = `
    INSERT INTO cart_items (
      id, session_id, product_id, size, quantity,
      order_type, custom_size_notes, notes
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
    ON CONFLICT (session_id, product_id, size, order_type) DO UPDATE SET
      quantity = LEAST(cart_items.quantity + EXCLUDED.quantity, 99),
      custom_size_notes = COALESCE(EXCLUDED.custom_size_notes, cart_items.custom_size_notes),
      notes = COALESCE(EXCLUDED.notes, cart_items.notes),
      updated_at = CURRENT_TIMESTAMP
    RETURNING id, session_id, product_id, size, quantity, order_type,
              custom_size_notes, notes, created_at, updated_at
  `;

  try {
    const upsertResult = await db.query(upsertSql, [
      itemId,
      sessionId,
      product.id,
      resolvedSize,
      quantity,
      orderType,
      customSizeNotes,
      notes,
    ]);
    const savedRow = upsertResult.rows[0];
    const item = formatCartRow({
      ...savedRow,
      product_name: product.name,
      category: product.category,
      price: product.price,
      material: product.material,
      motif: product.motif,
      color: product.color,
      image_url: product.image_url,
      is_dummy: product.is_dummy,
    });
    const cart = await getCart(sessionId, options);
    return { item, cart };
  } catch (err) {
    if (storageMode === 'db' || !isDbFallbackError(err)) {
      throw err;
    }
    return addMemoryCartItem(
      sessionId,
      product,
      { quantity, size: resolvedSize, orderType, customSizeNotes, notes },
      'memory_fallback'
    );
  }
};

const updateMemoryCartItem = async (sessionId, itemId, updates, sourceLabel) => {
  const sessionMap = getMemorySessionMap(sessionId);
  const existing = sessionMap.get(itemId);
  if (!existing) {
    throw new AppError('Item keranjang tidak ditemukan', 404, 'CART_ITEM_NOT_FOUND');
  }

  const nextOrderType = updates.orderType !== undefined ? updates.orderType : existing.order_type;
  let nextSize = existing.size;
  if (updates.size !== undefined || updates.orderType !== undefined) {
    const product = await lookupProduct(existing.product_id);
    nextSize = validateProductSize(product, updates.size ?? existing.size, nextOrderType);
  }

  const collision = Array.from(sessionMap.values()).find(
    (entry) =>
      entry.id !== itemId &&
      entry.product_id === existing.product_id &&
      entry.size === nextSize &&
      entry.order_type === nextOrderType
  );
  if (collision) {
    throw new AppError(
      'Kombinasi produk, ukuran, dan tipe pesanan sudah ada di keranjang.',
      409,
      'CART_ITEM_CONFLICT'
    );
  }

  if (updates.quantity !== undefined) existing.quantity = updates.quantity;
  existing.size = nextSize;
  existing.order_type = nextOrderType;
  if (updates.customSizeNotes !== undefined) existing.custom_size_notes = updates.customSizeNotes;
  if (updates.notes !== undefined) existing.notes = updates.notes;
  existing.updated_at = new Date().toISOString();

  return {
    item: formatCartRow(existing),
    cart: getMemoryCart(sessionId, sourceLabel),
  };
};

const updateCartItem = async (sessionId, itemId, updates, options = {}) => {
  const storageMode = options.storageMode || env.cartStorageMode || 'auto';
  if (storageMode === 'memory') {
    return updateMemoryCartItem(sessionId, itemId, updates, 'memory');
  }

  try {
    const findSql = `
      SELECT
        ci.id, ci.session_id, ci.product_id, ci.size, ci.quantity,
        ci.order_type, ci.custom_size_notes, ci.notes,
        p.name AS product_name, p.category, p.price, p.material,
        p.motif, p.color, p.sizes, p.image_url, p.is_dummy
      FROM cart_items ci
      INNER JOIN products p ON p.id = ci.product_id
      WHERE ci.id = $1 AND ci.session_id = $2
      LIMIT 1
    `;
    const findResult = await db.query(findSql, [itemId, sessionId]);
    if (findResult.rows.length === 0) {
      throw new AppError('Item keranjang tidak ditemukan', 404, 'CART_ITEM_NOT_FOUND');
    }

    const current = findResult.rows[0];
    const nextOrderType =
      updates.orderType !== undefined ? updates.orderType : current.order_type;
    const nextSize =
      updates.size !== undefined || updates.orderType !== undefined
        ? validateProductSize(
            { sizes: current.sizes },
            updates.size ?? current.size,
            nextOrderType
          )
        : current.size;

    const nextQuantity = updates.quantity !== undefined ? updates.quantity : current.quantity;
    const nextCustomSizeNotes =
      updates.customSizeNotes !== undefined
        ? updates.customSizeNotes
        : current.custom_size_notes;
    const nextNotes = updates.notes !== undefined ? updates.notes : current.notes;

    const updateSql = `
      UPDATE cart_items
      SET
        quantity = $1,
        size = $2,
        order_type = $3,
        custom_size_notes = $4,
        notes = $5,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = $6 AND session_id = $7
      RETURNING id, session_id, product_id, size, quantity, order_type,
                custom_size_notes, notes, created_at, updated_at
    `;

    const updateResult = await db.query(updateSql, [
      nextQuantity,
      nextSize,
      nextOrderType,
      nextCustomSizeNotes,
      nextNotes,
      itemId,
      sessionId,
    ]);

    const item = formatCartRow({
      ...updateResult.rows[0],
      product_name: current.product_name,
      category: current.category,
      price: current.price,
      material: current.material,
      motif: current.motif,
      color: current.color,
      image_url: current.image_url,
      is_dummy: current.is_dummy,
    });
    const cart = await getCart(sessionId, options);
    return { item, cart };
  } catch (err) {
    if (err && err.code === '23505') {
      throw new AppError(
        'Kombinasi produk, ukuran, dan tipe pesanan sudah ada di keranjang.',
        409,
        'CART_ITEM_CONFLICT'
      );
    }
    if (storageMode === 'db' || !isDbFallbackError(err)) {
      throw err;
    }
    return updateMemoryCartItem(sessionId, itemId, updates, 'memory_fallback');
  }
};

const removeMemoryCartItem = (sessionId, itemId, sourceLabel) => {
  const sessionMap = getMemorySessionMap(sessionId);
  if (!sessionMap.has(itemId)) {
    throw new AppError('Item keranjang tidak ditemukan', 404, 'CART_ITEM_NOT_FOUND');
  }
  sessionMap.delete(itemId);
  return {
    deletedId: itemId,
    cart: getMemoryCart(sessionId, sourceLabel),
  };
};

const removeCartItem = async (sessionId, itemId, options = {}) => {
  const storageMode = options.storageMode || env.cartStorageMode || 'auto';
  if (storageMode === 'memory') {
    return removeMemoryCartItem(sessionId, itemId, 'memory');
  }

  const sql = `
    DELETE FROM cart_items
    WHERE id = $1 AND session_id = $2
    RETURNING id
  `;

  try {
    const result = await db.query(sql, [itemId, sessionId]);
    if (result.rows.length === 0) {
      throw new AppError('Item keranjang tidak ditemukan', 404, 'CART_ITEM_NOT_FOUND');
    }
    const cart = await getCart(sessionId, options);
    return {
      deletedId: itemId,
      cart,
    };
  } catch (err) {
    if (storageMode === 'db' || !isDbFallbackError(err)) {
      throw err;
    }
    return removeMemoryCartItem(sessionId, itemId, 'memory_fallback');
  }
};

const clearMemoryCart = (sessionId, sourceLabel) => {
  const sessionMap = getMemorySessionMap(sessionId);
  const clearedCount = sessionMap.size;
  sessionMap.clear();
  return {
    session_id: sessionId,
    clearedCount,
    summary: buildCartSummary([]),
    source: sourceLabel,
  };
};

const clearCart = async (sessionId, options = {}) => {
  const storageMode = options.storageMode || env.cartStorageMode || 'auto';
  if (storageMode === 'memory') {
    return clearMemoryCart(sessionId, 'memory');
  }

  const sql = `DELETE FROM cart_items WHERE session_id = $1 RETURNING id`;

  try {
    const result = await db.query(sql, [sessionId]);
    return {
      session_id: sessionId,
      clearedCount: result.rows.length,
      summary: buildCartSummary([]),
      source: 'database',
    };
  } catch (err) {
    if (storageMode === 'db' || !isDbFallbackError(err)) {
      throw err;
    }
    return clearMemoryCart(sessionId, 'memory_fallback');
  }
};

module.exports = {
  getCart,
  addCartItem,
  updateCartItem,
  removeCartItem,
  clearCart,
  lookupProduct,
  validateProductSize,
  isDbFallbackError,
  clearMemoryCartStore,
};
