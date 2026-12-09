const checkoutService = require('../services/checkoutService');
const { AppError } = require('../middlewares/errorHandler');

const createDummyCheckout = async (req, res, next) => {
  try {
    const result = await checkoutService.createDummyCheckout(
      req.validatedSessionId,
      req.validatedBody
    );

    return res.status(201).json({
      success: true,
      message: 'Simulasi dummy checkout berhasil dibuat.',
      data: result.order,
      meta: {
        source: result.source,
      },
    });
  } catch (err) {
    return next(err);
  }
};

const getOrders = async (req, res, next) => {
  try {
    const result = await checkoutService.getOrdersBySession(req.validatedSessionId);

    return res.status(200).json({
      success: true,
      data: result.orders,
      meta: {
        total: result.orders.length,
        source: result.source,
      },
    });
  } catch (err) {
    return next(err);
  }
};

const getOrderDetail = async (req, res, next) => {
  try {
    const result = await checkoutService.getOrderByCode(req.validatedParams.orderCode);
    if (!result) {
      throw new AppError('Pesanan simulasi tidak ditemukan', 404, 'ORDER_NOT_FOUND');
    }

    return res.status(200).json({
      success: true,
      data: result.order,
      meta: {
        source: result.source,
      },
    });
  } catch (err) {
    return next(err);
  }
};

module.exports = {
  createDummyCheckout,
  getOrders,
  getOrderDetail,
};
