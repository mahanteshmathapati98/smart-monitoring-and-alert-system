const express = require('express');
const containerController = require('../controllers/containerController');
const { authenticate, authorize } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', containerController.getContainers);
router.get('/:id', containerController.getContainerDetails);

// Restrict container lifecycle control strictly to Administrators
router.post('/:id/start', authorize('Admin'), containerController.startContainer);
router.post('/:id/stop', authorize('Admin'), containerController.stopContainer);
router.post('/:id/restart', authorize('Admin'), containerController.restartContainer);

module.exports = router;
