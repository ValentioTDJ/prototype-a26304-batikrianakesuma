const productService = require('../services/productService');
const { AppError } = require('../middlewares/errorHandler');

const getProducts = async (req, res, next) => {
  try {
    const result = await productService.getProducts(req.validatedQuery);
    const isEmpty = result.items.length === 0;

    return res.status(200).json({
      success: true,
      message: isEmpty
        ? 'Tidak ada produk yang ditemukan sesuai kriteria pencarian atau filter. Silakan ubah kata kunci atau reset filter.'
        : 'Daftar produk berhasil diambil.',
      data: result.items,
      meta: {
        pagination: result.pagination,
        filters: result.filters,
        isEmpty,
      },
    });
  } catch (err) {
    return next(err);
  }
};

const getProductById = async (req, res, next) => {
  try {
    const product = await productService.getProductById(req.validatedParams.id);
    if (!product) {
      throw new AppError('Produk tidak ditemukan', 404, 'PRODUCT_NOT_FOUND');
    }

    return res.status(200).json({
      success: true,
      data: product,
    });
  } catch (err) {
    return next(err);
  }
};

const getProductRecommendations = async (req, res, next) => {
  try {
    const result = await productService.getProductRecommendations(
      req.validatedParams.id,
      req.validatedQuery
    );
    if (!result) {
      throw new AppError('Produk tidak ditemukan', 404, 'PRODUCT_NOT_FOUND');
    }

    return res.status(200).json({
      success: true,
      message: 'Daftar rekomendasi produk berhasil diambil.',
      data: {
        product_id: result.product_id,
        product_name: result.product_name,
        category: result.category,
        recommendations: result.recommendations,
      },
      meta: {
        total: result.recommendations.length,
        filters: {
          limit: req.validatedQuery.limit,
          minScore:
            req.validatedQuery.minScore !== undefined ? req.validatedQuery.minScore : null,
        },
        source: result.source,
      },
    });
  } catch (err) {
    return next(err);
  }
};

const getAllRecommendations = async (req, res, next) => {
  try {
    const result = await productService.getAllRecommendations(req.validatedQuery);

    return res.status(200).json({
      success: true,
      message: 'Daftar seluruh rekomendasi produk berhasil diambil.',
      data: result.items,
      meta: {
        pagination: result.pagination,
        source: result.source,
      },
    });
  } catch (err) {
    return next(err);
  }
};

module.exports = {
  getProducts,
  getProductById,
  getProductRecommendations,
  getAllRecommendations,
};
