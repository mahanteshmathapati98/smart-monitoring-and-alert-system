const Server = require('../models/Server');
const AppError = require('../utils/AppError');
const { recordAudit } = require('../services/auditService');
const prometheusService = require('../services/prometheusService');
const monitoringCollector = require('../services/monitoringCollector');

async function getServers(req, res, next) {
  try {
    const { search = '', status = '', environment = '', os = '', page = 1, limit = 50 } = req.query;
    const query = {};

    if (search.trim()) {
      const regex = new RegExp(search.trim(), 'i');
      query.$or = [{ name: regex }, { hostname: regex }, { description: regex }, { tags: regex }];
    }
    if (status) query.status = status;
    if (environment) query.environment = environment;
    if (os) query.os = os;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));

    const [servers, total] = await Promise.all([
      Server.find(query)
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum),
      Server.countDocuments(query)
    ]);

    return res.json({
      success: true,
      data: servers,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        pages: Math.ceil(total / limitNum)
      }
    });
  } catch (err) {
    return next(err);
  }
}

async function createServer(req, res, next) {
  try {
    const { name, hostname, port, os, environment, description, tags } = req.body;
    const resolvedPort = port || (os === 'Windows' ? 9182 : 9100);
    const exporterType = os === 'Windows' ? 'windows_exporter' : 'node_exporter';

    const server = await Server.create({
      name: name.trim(),
      hostname: hostname.trim(),
      port: resolvedPort,
      os,
      environment: environment || 'Production',
      exporterType,
      status: 'Offline',
      description: description || '',
      tags: Array.isArray(tags) ? tags : [],
      createdBy: req.user._id
    });

    const allServers = await Server.find({});
    await prometheusService.syncPrometheusTargetsFile(allServers);
    await monitoringCollector.runSingleCollectionCycle();

    const refreshed = await Server.findById(server._id);

    await recordAudit({
      user: req.user,
      action: 'SERVER_CREATED',
      resourceType: 'Server',
      resourceId: server._id,
      details: { name: server.name, hostname: server.hostname, port: server.port, os: server.os },
      ipAddress: req.ip
    });

    return res.status(201).json({
      success: true,
      data: refreshed || server
    });
  } catch (err) {
    return next(err);
  }
}

async function getServerById(req, res, next) {
  try {
    const server = await Server.findById(req.params.id);
    if (!server) {
      return next(new AppError('Server not found.', 404));
    }
    return res.json({
      success: true,
      data: server
    });
  } catch (err) {
    return next(err);
  }
}

async function updateServer(req, res, next) {
  try {
    const server = await Server.findById(req.params.id);
    if (!server) {
      return next(new AppError('Server not found.', 404));
    }

    const allowedFields = ['name', 'hostname', 'port', 'os', 'environment', 'description', 'tags'];
    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        server[field] = req.body[field];
      }
    }
    server.exporterType = server.os === 'Windows' ? 'windows_exporter' : 'node_exporter';

    await server.save();
    const allServers = await Server.find({});
    await prometheusService.syncPrometheusTargetsFile(allServers);

    await recordAudit({
      user: req.user,
      action: 'SERVER_UPDATED',
      resourceType: 'Server',
      resourceId: server._id,
      details: { name: server.name, hostname: server.hostname, port: server.port },
      ipAddress: req.ip
    });

    return res.json({
      success: true,
      data: server
    });
  } catch (err) {
    return next(err);
  }
}

async function deleteServer(req, res, next) {
  try {
    const server = await Server.findByIdAndDelete(req.params.id);
    if (!server) {
      return next(new AppError('Server not found.', 404));
    }

    const allServers = await Server.find({});
    await prometheusService.syncPrometheusTargetsFile(allServers);

    await recordAudit({
      user: req.user,
      action: 'SERVER_DELETED',
      resourceType: 'Server',
      resourceId: server._id,
      details: { name: server.name, hostname: server.hostname },
      ipAddress: req.ip
    });

    return res.json({
      success: true,
      message: 'Server deleted successfully.'
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getServers,
  createServer,
  getServerById,
  updateServer,
  deleteServer
};
