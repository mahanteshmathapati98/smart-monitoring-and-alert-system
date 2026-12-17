const express = require('express');
const reportController = require('../controllers/reportController');
const { authenticate } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', reportController.getReports);
router.get('/export', reportController.exportReport);

module.exports = router;
