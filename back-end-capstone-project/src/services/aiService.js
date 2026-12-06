const axios = require('axios');
const env = require('../config/env');
const faqService = require('./faqService');
const productService = require('./productService');
const { AppError } = require('../middlewares/errorHandler');

const createAiClient = (overrides = {}) => {
  const headers = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...(env.aiApiKey ? { 'X-API-Key': env.aiApiKey } : {}),
    ...(overrides.headers || {}),
  };

  return axios.create({
    baseURL: overrides.baseURL || env.aiApiUrl,
    timeout: overrides.timeout || env.aiApiTimeoutMs,
    ...overrides,
    headers,
  });
};

const defaultAiClient = createAiClient();

const formatRupiah = (amount) => {
  const numeric = Number(amount);
  if (!Number.isFinite(numeric)) return '-';
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(numeric);
};

const normalizeInferenceResponse = (data, fallbackSessionId, latencyMs) => {
  const reply = data?.reply ?? data?.answer ?? data?.response ?? data?.message ?? '';

  return {
    reply: typeof reply === 'string' ? reply.trim() : String(reply || '').trim(),
    intent: data?.intent ?? null,
    confidence: data?.confidence ?? null,
    recommended_products: Array.isArray(data?.recommended_products)
      ? data.recommended_products
      : Array.isArray(data?.products)
        ? data.products
        : [],
    sources: Array.isArray(data?.sources)
      ? data.sources
      : Array.isArray(data?.faqs)
        ? data.faqs
        : [],
    session_id: data?.session_id ?? fallbackSessionId ?? null,
    source: 'ai_inference',
    fallback: false,
    latency_ms: latencyMs,
  };
};

const buildFallbackResponse = async (
  message,
  sessionId,
  reason,
  latencyMs,
  deps = { faqService, productService }
) => {
  let matchedFaqs = [];
  let matchedProducts = [];

  try {
    matchedFaqs = await deps.faqService.searchFaqsForFallback(message, 2);
  } catch {
    matchedFaqs = [];
  }

  try {
    matchedProducts = await deps.productService.searchProductsForFallback(message, 3);
  } catch {
    matchedProducts = [];
  }

  if (matchedFaqs.length > 0 || matchedProducts.length > 0) {
    const sections = [
      'Asisten AI kami sedang sibuk saat ini, berikut informasi relevan dari katalog dan FAQ resmi Batik Riana Kesuma:',
    ];

    if (matchedFaqs.length > 0) {
      const faqLines = matchedFaqs.map((faq) => `- ${faq.question}: ${faq.answer}`);
      sections.push(`FAQ Terkait:\n${faqLines.join('\n')}`);
    }

    if (matchedProducts.length > 0) {
      const productLines = matchedProducts.map((product) => {
        const materialText = product.material ? `, Bahan: ${product.material}` : '';
        return `- ${product.name} (${product.category}) — ${formatRupiah(product.price)}${materialText}`;
      });
      sections.push(`Produk Katalog Terkait:\n${productLines.join('\n')}`);
    }

    sections.push(
      `Untuk konsultasi lebih lanjut atau cek ketersediaan stok terkini, silakan hubungi admin WhatsApp resmi kami di ${env.whatsappAdminUrl}.`
    );

    return {
      reply: sections.join('\n\n'),
      intent: 'fallback',
      confidence: null,
      recommended_products: matchedProducts,
      sources: matchedFaqs,
      session_id: sessionId || null,
      source: 'fallback_db',
      fallback: true,
      fallback_reason: reason,
      whatsapp_url: env.whatsappAdminUrl,
      latency_ms: latencyMs,
    };
  }

  return {
    reply: `Mohon maaf, layanan asisten AI sedang sibuk dan informasi terkait belum ditemukan pada data katalog/FAQ kami. Untuk bantuan lebih lanjut atau pengecekan stok, silakan hubungi admin WhatsApp resmi Batik Riana Kesuma di ${env.whatsappAdminUrl}.`,
    intent: 'fallback',
    confidence: null,
    recommended_products: [],
    sources: [],
    session_id: sessionId || null,
    source: 'fallback_whatsapp',
    fallback: true,
    fallback_reason: reason,
    whatsapp_url: env.whatsappAdminUrl,
    latency_ms: latencyMs,
  };
};

const classifyFallbackReason = (err) => {
  if (!err) return 'upstream_error';
  if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') {
    return 'timeout';
  }
  const status = err.response && err.response.status;
  if (status === 408) return 'timeout';
  if (status === 429) return 'rate_limited';
  if (
    !err.response ||
    err.code === 'ECONNREFUSED' ||
    err.code === 'ENOTFOUND' ||
    status === 502 ||
    status === 503 ||
    status === 504
  ) {
    return 'service_unavailable';
  }
  return 'upstream_error';
};

const forwardChatMessage = async (
  { message, sessionId, history = [] },
  options = {}
) => {
  const client = options.client || defaultAiClient;
  const endpoint = options.endpoint || env.aiChatEndpoint;
  const signal = options.signal;
  const deps = options.deps || { faqService, productService };

  const payload = {
    message,
    ...(sessionId ? { session_id: sessionId } : {}),
    ...(Array.isArray(history) && history.length > 0 ? { history } : {}),
  };

  const startedAt = Date.now();

  try {
    const response = await client.post(endpoint, payload, {
      ...(signal ? { signal } : {}),
    });

    const latencyMs = Date.now() - startedAt;
    const normalized = normalizeInferenceResponse(response.data, sessionId, latencyMs);

    if (!normalized.reply) {
      return await buildFallbackResponse(
        message,
        sessionId,
        'empty_response',
        latencyMs,
        deps
      );
    }

    return normalized;
  } catch (err) {
    if (axios.isCancel(err) || err.code === 'ERR_CANCELED' || (signal && signal.aborted)) {
      throw err;
    }

    const status = err.response && err.response.status;
    if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) {
      const upstreamMessage =
        err.response.data?.detail ||
        err.response.data?.message ||
        'Permintaan tidak valid oleh layanan AI';
      throw new AppError(upstreamMessage, status, 'AI_BAD_REQUEST');
    }

    const latencyMs = Date.now() - startedAt;
    const reason = classifyFallbackReason(err);
    return await buildFallbackResponse(message, sessionId, reason, latencyMs, deps);
  }
};

module.exports = {
  createAiClient,
  forwardChatMessage,
  buildFallbackResponse,
  normalizeInferenceResponse,
};
