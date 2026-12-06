const faqService = require('../services/faqService');
const { AppError } = require('../middlewares/errorHandler');

const getFaqs = async (req, res, next) => {
  try {
    const result = await faqService.getFaqs(req.validatedQuery);
    const isEmpty = result.items.length === 0;

    return res.status(200).json({
      success: true,
      message: isEmpty
        ? 'Tidak ada FAQ yang ditemukan sesuai kriteria pencarian atau filter. Silakan ubah kata kunci atau reset filter.'
        : 'Daftar FAQ berhasil diambil.',
      data: result.items,
      meta: {
        total: result.items.length,
        pagination: result.pagination,
        filters: result.filters,
        topics: result.topics,
        source: result.source,
        isEmpty,
      },
    });
  } catch (err) {
    return next(err);
  }
};

const getFaqTopics = async (req, res, next) => {
  try {
    const result = await faqService.getFaqTopics();

    return res.status(200).json({
      success: true,
      data: result.topics,
      meta: {
        totalTopics: result.totalTopics,
        totalFaqs: result.totalFaqs,
        source: result.source,
      },
    });
  } catch (err) {
    return next(err);
  }
};

const getFaqById = async (req, res, next) => {
  try {
    const result = await faqService.getFaqById(req.validatedParams.id);
    if (!result) {
      throw new AppError('FAQ tidak ditemukan', 404, 'FAQ_NOT_FOUND');
    }

    return res.status(200).json({
      success: true,
      data: result.faq,
      meta: {
        source: result.source,
      },
    });
  } catch (err) {
    return next(err);
  }
};

module.exports = {
  getFaqs,
  getFaqTopics,
  getFaqById,
};
