const dockerService = require('../services/dockerService');
const AppError = require('../utils/AppError');
const { recordAudit } = require('../services/auditService');

async function getContainers(req, res, next) {
  try {
    const result = await dockerService.listContainers();
    return res.json({
      success: true,
      dockerAvailable: result.available,
      error: result.error,
      data: result.containers
    });
  } catch (err) {
    return next(err);
  }
}

async function getContainerDetails(req, res, next) {
  try {
    const data = await dockerService.getContainerById(req.params.id);
    return res.json({
      success: true,
      data
    });
  } catch (err) {
    return next(new AppError(`Unable to inspect container: ${err.message}`, 404));
  }
}

async function startContainer(req, res, next) {
  try {
    const data = await dockerService.startContainer(req.params.id);
    await recordAudit({
      user: req.user,
      action: 'CONTAINER_STARTED',
      resourceType: 'Container',
      resourceId: req.params.id,
      details: { name: data.name },
      ipAddress: req.ip
    });
    return res.json({ success: true, data });
  } catch (err) {
    return next(new AppError(`Failed to start container: ${err.message}`, 400));
  }
}

async function stopContainer(req, res, next) {
  try {
    const data = await dockerService.stopContainer(req.params.id);
    await recordAudit({
      user: req.user,
      action: 'CONTAINER_STOPPED',
      resourceType: 'Container',
      resourceId: req.params.id,
      details: { name: data.name },
      ipAddress: req.ip
    });
    return res.json({ success: true, data });
  } catch (err) {
    return next(new AppError(`Failed to stop container: ${err.message}`, 400));
  }
}

async function restartContainer(req, res, next) {
  try {
    const data = await dockerService.restartContainer(req.params.id);
    await recordAudit({
      user: req.user,
      action: 'CONTAINER_RESTARTED',
      resourceType: 'Container',
      resourceId: req.params.id,
      details: { name: data.name },
      ipAddress: req.ip
    });
    return res.json({ success: true, data });
  } catch (err) {
    return next(new AppError(`Failed to restart container: ${err.message}`, 400));
  }
}

module.exports = {
  getContainers,
  getContainerDetails,
  startContainer,
  stopContainer,
  restartContainer
};
