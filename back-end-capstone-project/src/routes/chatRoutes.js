const express = require('express');
const chatControllers = require('../controllers/chatControllers');
const { validateChatRequest } = require('../middlewares/validationRequest');

const router = express.Router();

router.post('/', validateChatRequest, chatControllers.sendChatMessage);

module.exports = router;
