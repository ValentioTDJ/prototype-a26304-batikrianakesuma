const crypto = require('crypto');
const db = require('../config/db');
const env = require('../config/env');
const cartService = require('./cartService');
const { AppError } = require('../middlewares/errorHandler');

const SHIPPING_RATES = {
  JNE_REG: { label: 'JNE Reguler (2-4 hari)', cost: 25000 },
  JNE_YES: { label: 'JNE YES (1-2 hari)', cost: 45000 },
  TIKI: { label: 'TIKI Reguler (2-4 hari)', cost: 28000 },
  INSTANT_JABODETABEK: { label: 'Kurir Instan Jabodetabek', cost: 40000 },
  DHL_INTERNATIONAL: { label: 'DHL International Express', cost: 350000 },
};

const PAYMENT_LABELS = {
  bank_transfer: 'Transfer Bank (Simulasi)',
  virtual_account: 'Virtual Account (Simulasi)',
  credit_card: 'Kartu Kredit / Debit (Simulasi)',
  dp_50_pre_order: 'DP 50% Pre-Order (Simulasi)',
};

const SIMULATION_NOTICE =
  'Ini adalah simulasi dummy checkout untuk prototype Batik Riana Kesuma. Tidak ada transaksi pembayaran nyata yang diproses.';

const memoryOrderStore = new Map();

const clearMemoryOrderStore = () => {
  memoryOrderStore.clear();
};

const formatRupiah = (amount) =>
  new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(amount) || 0);

const generateOrderCode = (orderType) => {
  const now = new Date();
  const yyyy = now.getUTCFullYear();
  const mm = String(now.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(now.getUTCDate()).padStart(2, '0');
  const suffix = crypto.randomUUID().slice(0, 4).toUpperCase();
  const prefix = orderType === 'ready_stock' ? 'BRK-ORD' : 'BRK-PO';
  return `${prefix}-${yyyy}${mm}${dd}-${suffix}`;
};

const buildWhatsappConfirmationUrl = (order) => {
  const itemLines = (order.items || [])
    .map(
      (item, idx) =>
        `${idx + 1}. ${item.product_name} (${item.size}, ${item.order_type === 'pre_order' ? 'Pre-Order' : 'Ready Stock'}) x${item.quantity} = ${formatRupiah(item.subtotal)}`
    )
    .join('\n');

  const text = [
    `Halo Admin Batik Riana Kesuma, saya ingin konfirmasi simulasi pesanan (${order.order_code}):`,
    `Nama: ${order.customer_name}`,
    `Tipe Pesanan: ${order.order_type}`,
    `Item:\n${itemLines}`,
    `Total: ${formatRupiah(order.total_amount)}`,
    order.dp_amount > 0 ? `DP 50% Pre-Order: ${formatRupiah(order.dp_amount)}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  const separator = env.whatsappAdminUrl.includes('?') ? '&' : '?';
  return `${env.whatsappAdminUrl}${separator}text=${encodeURIComponent(text)}`;
};

const decorateOrderResponse = (orderRow, items) => {
  const shippingInfo = SHIPPING_RATES[orderRow.shipping_method] || {
    label: orderRow.shipping_method,
    cost: Number(orderRow.shipping_cost) || 0,
  };
  const paymentLabel = PAYMENT_LABELS[orderRow.payment_method] || orderRow.payment_method;

  const formattedItems = items.map((item) => ({
    id: item.id,
    order_id: item.order_id,
    product_id: item.product_id,
    product_name: item.product_name,
    category: item.category || null,
    unit_price: Number(item.unit_price) || 0,
    quantity: Number(item.quantity) || 1,
    subtotal: Number(item.subtotal) || 0,
    size: item.size || 'All Size',
    order_type: item.order_type || 'ready_stock',
    custom_size_notes: item.custom_size_notes || null,
    image_url: item.image_url || null,
  }));

  const order = {
    id: orderRow.id,
    order_code: orderRow.order_code,
    session_id: orderRow.session_id,
    order_type: orderRow.order_type,
    status: orderRow.status,
    customer_name: orderRow.customer_name,
    customer_phone: orderRow.customer_phone,
    customer_email: orderRow.customer_email || null,
    shipping_address: orderRow.shipping_address,
    shipping_city: orderRow.shipping_city,
    shipping_postal_code: orderRow.shipping_postal_code || null,
    shipping_method: orderRow.shipping_method,
    shipping_label: shippingInfo.label,
    payment_method: orderRow.payment_method,
    payment_label: paymentLabel,
    subtotal: Number(orderRow.subtotal) || 0,
    shipping_cost: Number(orderRow.shipping_cost) || 0,
    total_amount: Number(orderRow.total_amount) || 0,
    dp_amount: Number(orderRow.dp_amount) || 0,
    estimated_processing_days: orderRow.estimated_processing_days,
    notes: orderRow.notes || null,
    is_dummy: orderRow.is_dummy !== undefined ? Boolean(orderRow.is_dummy) : true,
    created_at: orderRow.created_at,
    items: formattedItems,
    simulation_notice: SIMULATION_NOTICE,
  };

  order.whatsapp_confirmation_url = buildWhatsappConfirmationUrl(order);
  return order;
};

const resolveLineItems = async (sessionId, payload, options) => {
  if (Array.isArray(payload.items) && payload.items.length > 0) {
    const resolved = [];
    for (const entry of payload.items) {
      const product = await cartService.lookupProduct(entry.productId);
      const validSize = cartService.validateProductSize(
        product,
        entry.size || 'All Size',
        entry.orderType || 'ready_stock'
      );
      const unitPrice = Number(product.price) || 0;
      const quantity = Number(entry.quantity) || 1;
      resolved.push({
        id: `ORDI-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
        product_id: product.id,
        product_name: product.name,
        category: product.category || null,
        unit_price: unitPrice,
        quantity,
        subtotal: unitPrice * quantity,
        size: validSize,
        order_type: entry.orderType || 'ready_stock',
        custom_size_notes: entry.customSizeNotes || null,
        image_url: product.image_url || null,
      });
    }
    return resolved;
  }

  const cart = await cartService.getCart(sessionId, options);
  if (!cart.items || cart.items.length === 0) {
    throw new AppError(
      'Keranjang belanja kosong. Tambahkan minimal 1 produk sebelum checkout.',
      400,
      'EMPTY_CART'
    );
  }

  return cart.items.map((cartItem) => {
    const unitPrice = Number(cartItem.price) || 0;
    const quantity = Number(cartItem.quantity) || 1;
    return {
      id: `ORDI-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      product_id: cartItem.product_id,
      product_name: cartItem.product_name,
      category: cartItem.category || null,
      unit_price: unitPrice,
      quantity,
      subtotal: unitPrice * quantity,
      size: cartItem.size || 'All Size',
      order_type: cartItem.order_type || 'ready_stock',
      custom_size_notes: cartItem.custom_size_notes || null,
      image_url: cartItem.image_url || null,
    };
  });
};

const createDummyCheckout = async (sessionId, payload, options = {}) => {
  const storageMode = options.storageMode || env.cartStorageMode || 'auto';
  const items = await resolveLineItems(sessionId, payload, options);

  const hasPreOrder = items.some((item) => item.order_type === 'pre_order');
  const hasReadyStock = items.some((item) => item.order_type === 'ready_stock');
  const orderType =
    hasPreOrder && hasReadyStock ? 'mixed' : hasPreOrder ? 'pre_order' : 'ready_stock';

  const subtotal = items.reduce((sum, item) => sum + item.subtotal, 0);
  const shippingInfo = SHIPPING_RATES[payload.shippingMethod] || SHIPPING_RATES.JNE_REG;
  const shippingCost = shippingInfo.cost;
  const totalAmount = subtotal + shippingCost;
  const dpAmount =
    orderType !== 'ready_stock' || payload.paymentMethod === 'dp_50_pre_order'
      ? Math.ceil(totalAmount * 0.5)
      : 0;
  const estimatedProcessingDays = hasPreOrder
    ? '14-21 hari kerja (Pre-Order)'
    : '1-3 hari kerja (Ready Stock)';

  const orderId = `ORD-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const orderCode = generateOrderCode(orderType);
  const now = new Date().toISOString();

  const orderRow = {
    id: orderId,
    order_code: orderCode,
    session_id: sessionId,
    order_type: orderType,
    status: hasPreOrder ? 'simulated_pre_order_confirmed' : 'simulated_confirmed',
    customer_name: payload.customerName,
    customer_phone: payload.customerPhone,
    customer_email: payload.customerEmail || null,
    shipping_address: payload.shippingAddress,
    shipping_city: payload.shippingCity,
    shipping_postal_code: payload.shippingPostalCode || null,
    shipping_method: payload.shippingMethod,
    payment_method: payload.paymentMethod,
    subtotal,
    shipping_cost: shippingCost,
    total_amount: totalAmount,
    dp_amount: dpAmount,
    estimated_processing_days: estimatedProcessingDays,
    notes: payload.notes || null,
    is_dummy: true,
    created_at: now,
  };

  const itemsWithOrderId = items.map((item) => ({
    ...item,
    order_id: orderId,
  }));

  const saveToMemory = async (sourceLabel) => {
    memoryOrderStore.set(orderCode, {
      order: orderRow,
      items: itemsWithOrderId,
    });
    if (payload.clearCart !== false) {
      await cartService.clearCart(sessionId, options);
    }
    return {
      order: decorateOrderResponse(orderRow, itemsWithOrderId),
      source: sourceLabel,
    };
  };

  if (storageMode === 'memory') {
    return saveToMemory('memory');
  }

  const insertOrderSql = `
    INSERT INTO dummy_orders (
      id, order_code, session_id, order_type, status,
      customer_name, customer_phone, customer_email,
      shipping_address, shipping_city, shipping_postal_code,
      shipping_method, payment_method, subtotal, shipping_cost,
      total_amount, dp_amount, estimated_processing_days, notes, is_dummy
    )
    VALUES (
      $1, $2, $3, $4, $5,
      $6, $7, $8,
      $9, $10, $11,
      $12, $13, $14, $15,
      $16, $17, $18, $19, $20
    )
    RETURNING *
  `;

  const insertItemSql = `
    INSERT INTO dummy_order_items (
      id, order_id, product_id, product_name, category,
      unit_price, quantity, subtotal, size, order_type,
      custom_size_notes, image_url
    )
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
    RETURNING *
  `;

  let orderInserted = false;
  try {
    const orderResult = await db.query(insertOrderSql, [
      orderRow.id,
      orderRow.order_code,
      orderRow.session_id,
      orderRow.order_type,
      orderRow.status,
      orderRow.customer_name,
      orderRow.customer_phone,
      orderRow.customer_email,
      orderRow.shipping_address,
      orderRow.shipping_city,
      orderRow.shipping_postal_code,
      orderRow.shipping_method,
      orderRow.payment_method,
      orderRow.subtotal,
      orderRow.shipping_cost,
      orderRow.total_amount,
      orderRow.dp_amount,
      orderRow.estimated_processing_days,
      orderRow.notes,
      orderRow.is_dummy,
    ]);
    orderInserted = true;

    const insertedOrder = orderResult.rows[0] || orderRow;
    const insertedItems = [];

    for (const item of itemsWithOrderId) {
      const itemResult = await db.query(insertItemSql, [
        item.id,
        insertedOrder.id,
        item.product_id,
        item.product_name,
        item.category,
        item.unit_price,
        item.quantity,
        item.subtotal,
        item.size,
        item.order_type,
        item.custom_size_notes,
        item.image_url,
      ]);
      insertedItems.push(itemResult.rows[0] || item);
    }

    if (payload.clearCart !== false) {
      await cartService.clearCart(sessionId, options);
    }

    return {
      order: decorateOrderResponse(insertedOrder, insertedItems),
      source: 'database',
    };
  } catch (err) {
    if (orderInserted) {
      try {
        await db.query('DELETE FROM dummy_orders WHERE id = $1', [orderRow.id]);
      } catch {
        // Ignore cleanup failure
      }
    }
    if (storageMode === 'db' || !cartService.isDbFallbackError(err)) {
      throw err;
    }
    return saveToMemory('memory_fallback');
  }
};

const getMemoryOrdersBySession = (sessionId, sourceLabel) => {
  const matching = Array.from(memoryOrderStore.values())
    .filter((entry) => entry.order.session_id === sessionId)
    .sort((a, b) => String(b.order.created_at).localeCompare(String(a.order.created_at)))
    .map((entry) => decorateOrderResponse(entry.order, entry.items));

  return {
    orders: matching,
    source: sourceLabel,
  };
};

const getOrdersBySession = async (sessionId, options = {}) => {
  const storageMode = options.storageMode || env.cartStorageMode || 'auto';
  if (storageMode === 'memory') {
    return getMemoryOrdersBySession(sessionId, 'memory');
  }

  try {
    const ordersSql = `
      SELECT *
      FROM dummy_orders
      WHERE session_id = $1
      ORDER BY created_at DESC, id ASC
    `;
    const ordersResult = await db.query(ordersSql, [sessionId]);
    if (ordersResult.rows.length === 0) {
      return { orders: [], source: 'database' };
    }

    const orderIds = ordersResult.rows.map((row) => row.id);
    const itemsSql = `
      SELECT *
      FROM dummy_order_items
      WHERE order_id = ANY($1::text[])
      ORDER BY id ASC
    `;
    const itemsResult = await db.query(itemsSql, [orderIds]);

    const itemsByOrderId = new Map();
    for (const item of itemsResult.rows) {
      if (!itemsByOrderId.has(item.order_id)) {
        itemsByOrderId.set(item.order_id, []);
      }
      itemsByOrderId.get(item.order_id).push(item);
    }

    const orders = ordersResult.rows.map((row) =>
      decorateOrderResponse(row, itemsByOrderId.get(row.id) || [])
    );

    return { orders, source: 'database' };
  } catch (err) {
    if (storageMode === 'db' || !cartService.isDbFallbackError(err)) {
      throw err;
    }
    return getMemoryOrdersBySession(sessionId, 'memory_fallback');
  }
};

const getMemoryOrderByCode = (orderCode, sourceLabel) => {
  const target = String(orderCode).trim().toLowerCase();
  const entry = Array.from(memoryOrderStore.values()).find(
    (rec) =>
      String(rec.order.order_code).toLowerCase() === target ||
      String(rec.order.id).toLowerCase() === target
  );
  if (!entry) {
    return null;
  }
  return {
    order: decorateOrderResponse(entry.order, entry.items),
    source: sourceLabel,
  };
};

const getOrderByCode = async (orderCode, options = {}) => {
  const storageMode = options.storageMode || env.cartStorageMode || 'auto';
  if (storageMode === 'memory') {
    return getMemoryOrderByCode(orderCode, 'memory');
  }

  try {
    const orderSql = `
      SELECT *
      FROM dummy_orders
      WHERE LOWER(order_code) = LOWER($1) OR LOWER(id) = LOWER($1)
      LIMIT 1
    `;
    const orderResult = await db.query(orderSql, [orderCode]);
    if (orderResult.rows.length === 0) {
      return null;
    }

    const orderRow = orderResult.rows[0];
    const itemsSql = `
      SELECT *
      FROM dummy_order_items
      WHERE order_id = $1
      ORDER BY id ASC
    `;
    const itemsResult = await db.query(itemsSql, [orderRow.id]);

    return {
      order: decorateOrderResponse(orderRow, itemsResult.rows),
      source: 'database',
    };
  } catch (err) {
    if (storageMode === 'db' || !cartService.isDbFallbackError(err)) {
      throw err;
    }
    return getMemoryOrderByCode(orderCode, 'memory_fallback');
  }
};

module.exports = {
  SHIPPING_RATES,
  PAYMENT_LABELS,
  createDummyCheckout,
  getOrdersBySession,
  getOrderByCode,
  clearMemoryOrderStore,
};
