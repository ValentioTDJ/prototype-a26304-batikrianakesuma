const cartService = require('../services/cartService');

const getCart = async (req, res, next) => {
  try {
    const cart = await cartService.getCart(req.validatedSessionId);

    return res.status(200).json({
      success: true,
      message:
        cart.items.length === 0
          ? 'Keranjang belanja masih kosong.'
          : 'Data keranjang belanja berhasil diambil.',
      data: cart,
    });
  } catch (err) {
    return next(err);
  }
};

const addCartItem = async (req, res, next) => {
  try {
    const result = await cartService.addCartItem(
      req.validatedSessionId,
      req.validatedBody
    );

    return res.status(201).json({
      success: true,
      message: 'Produk berhasil ditambahkan ke keranjang belanja.',
      data: result.item,
      meta: {
        cart: result.cart,
      },
    });
  } catch (err) {
    return next(err);
  }
};

const updateCartItem = async (req, res, next) => {
  try {
    const result = await cartService.updateCartItem(
      req.validatedSessionId,
      req.validatedParams.itemId,
      req.validatedBody
    );

    return res.status(200).json({
      success: true,
      message: 'Item keranjang belanja berhasil diperbarui.',
      data: result.item,
      meta: {
        cart: result.cart,
      },
    });
  } catch (err) {
    return next(err);
  }
};

const removeCartItem = async (req, res, next) => {
  try {
    const result = await cartService.removeCartItem(
      req.validatedSessionId,
      req.validatedParams.itemId
    );

    return res.status(200).json({
      success: true,
      message: 'Item berhasil dihapus dari keranjang belanja.',
      data: {
        deletedId: result.deletedId,
      },
      meta: {
        cart: result.cart,
      },
    });
  } catch (err) {
    return next(err);
  }
};

const clearCart = async (req, res, next) => {
  try {
    const result = await cartService.clearCart(req.validatedSessionId);

    return res.status(200).json({
      success: true,
      message: 'Keranjang belanja berhasil dikosongkan.',
      data: result,
    });
  } catch (err) {
    return next(err);
  }
};

module.exports = {
  getCart,
  addCartItem,
  updateCartItem,
  removeCartItem,
  clearCart,
};
