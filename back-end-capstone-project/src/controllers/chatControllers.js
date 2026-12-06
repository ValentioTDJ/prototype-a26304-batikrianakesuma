const aiService = require('../services/aiService');

const sendChatMessage = async (req, res, next) => {
  const abortController = new AbortController();

  const onClose = () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  };

  res.on('close', onClose);

  try {
    const result = await aiService.forwardChatMessage(req.validatedBody, {
      signal: abortController.signal,
    });

    if (abortController.signal.aborted || res.writableEnded) {
      return undefined;
    }

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err) {
    if (abortController.signal.aborted || res.writableEnded) {
      return undefined;
    }
    return next(err);
  } finally {
    res.off('close', onClose);
  }
};

module.exports = {
  sendChatMessage,
};
