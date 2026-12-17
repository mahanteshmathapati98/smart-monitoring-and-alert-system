const Docker = require('dockerode');
const config = require('../config/env');

let dockerClient = null;

function getDockerClient() {
  if (!dockerClient) {
    dockerClient = new Docker({ socketPath: config.dockerSocketPath });
  }
  return dockerClient;
}

function calculateCpuPercent(stats) {
  if (!stats?.cpu_stats || !stats?.precpu_stats) return null;
  const cpuDelta =
    (stats.cpu_stats.cpu_usage?.total_usage || 0) -
    (stats.precpu_stats.cpu_usage?.total_usage || 0);
  const systemDelta =
    (stats.cpu_stats.system_cpu_usage || 0) -
    (stats.precpu_stats.system_cpu_usage || 0);
  const onlineCpus =
    stats.cpu_stats.online_cpus ||
    stats.cpu_stats.cpu_usage?.percpu_usage?.length ||
    1;

  if (systemDelta > 0 && cpuDelta >= 0) {
    return Number(((cpuDelta / systemDelta) * onlineCpus * 100).toFixed(2));
  }
  return 0;
}

function calculateMemory(stats) {
  if (!stats?.memory_stats || !stats.memory_stats.limit) {
    return { usageBytes: null, limitBytes: null, percent: null };
  }
  const cache = stats.memory_stats.stats?.cache || stats.memory_stats.stats?.inactive_file || 0;
  const usageBytes = Math.max(0, (stats.memory_stats.usage || 0) - cache);
  const limitBytes = stats.memory_stats.limit;
  const percent = limitBytes > 0 ? Number(((usageBytes / limitBytes) * 100).toFixed(2)) : null;
  return { usageBytes, limitBytes, percent };
}

function calculateNetwork(stats) {
  if (!stats?.networks) return { rxBytes: null, txBytes: null };
  let rxBytes = 0;
  let txBytes = 0;
  for (const iface of Object.values(stats.networks)) {
    rxBytes += iface.rx_bytes || 0;
    txBytes += iface.tx_bytes || 0;
  }
  return { rxBytes, txBytes };
}

async function listContainers() {
  try {
    const docker = getDockerClient();
    await docker.ping();
    const rawList = await docker.listContainers({ all: true });

    const enriched = await Promise.all(
      rawList.map(async (c) => {
        const cleanName = (c.Names?.[0] || c.Id.slice(0, 12)).replace(/^\//, '');
        let cpuPercent = null;
        let memoryPercent = null;
        let memoryUsageBytes = null;
        let memoryLimitBytes = null;
        let networkRxBytes = null;
        let networkTxBytes = null;
        let startedAt = null;

        try {
          const containerObj = docker.getContainer(c.Id);
          const inspect = await containerObj.inspect();
          startedAt = inspect.State?.StartedAt || null;

          if (c.State === 'running') {
            const stats = await containerObj.stats({ stream: false });
            cpuPercent = calculateCpuPercent(stats);
            const mem = calculateMemory(stats);
            memoryPercent = mem.percent;
            memoryUsageBytes = mem.usageBytes;
            memoryLimitBytes = mem.limitBytes;
            const net = calculateNetwork(stats);
            networkRxBytes = net.rxBytes;
            networkTxBytes = net.txBytes;
          }
        } catch (_err) {
          // Leave unavailable stats as null rather than fabricating numbers
        }

        const uptimeSeconds =
          c.State === 'running' && startedAt
            ? Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000))
            : 0;

        return {
          id: c.Id,
          shortId: c.Id.slice(0, 12),
          name: cleanName,
          image: c.Image,
          state: c.State,
          statusText: c.Status,
          createdAt: new Date(c.Created * 1000).toISOString(),
          startedAt,
          uptimeSeconds,
          ports: (c.Ports || []).map((p) => ({
            privatePort: p.PrivatePort,
            publicPort: p.PublicPort || null,
            type: p.Type
          })),
          cpuPercent,
          memoryPercent,
          memoryUsageBytes,
          memoryLimitBytes,
          networkRxBytes,
          networkTxBytes
        };
      })
    );

    return {
      available: true,
      error: null,
      containers: enriched
    };
  } catch (err) {
    return {
      available: false,
      error: `Docker Engine unreachable (${err.message})`,
      containers: []
    };
  }
}

async function getContainerById(id) {
  const docker = getDockerClient();
  const container = docker.getContainer(id);
  const inspect = await container.inspect();
  let stats = null;
  if (inspect.State?.Running) {
    stats = await container.stats({ stream: false });
  }
  const mem = calculateMemory(stats);
  const net = calculateNetwork(stats);
  return {
    id: inspect.Id,
    shortId: inspect.Id.slice(0, 12),
    name: (inspect.Name || '').replace(/^\//, ''),
    image: inspect.Config?.Image,
    state: inspect.State?.Status,
    running: Boolean(inspect.State?.Running),
    restartCount: inspect.RestartCount || 0,
    startedAt: inspect.State?.StartedAt,
    finishedAt: inspect.State?.FinishedAt,
    exitCode: inspect.State?.ExitCode,
    platform: inspect.Platform,
    envCount: (inspect.Config?.Env || []).length,
    mounts: (inspect.Mounts || []).map((m) => ({
      type: m.Type,
      source: m.Source,
      destination: m.Destination,
      rw: m.RW
    })),
    cpuPercent: calculateCpuPercent(stats),
    memoryPercent: mem.percent,
    memoryUsageBytes: mem.usageBytes,
    memoryLimitBytes: mem.limitBytes,
    networkRxBytes: net.rxBytes,
    networkTxBytes: net.txBytes
  };
}

const intentionalStopIds = new Map();

function markIntentionalStop(containerId) {
  intentionalStopIds.set(containerId, Date.now() + 60000);
}

function wasIntentionallyStopped(containerId) {
  const expiry = intentionalStopIds.get(containerId);
  if (!expiry) return false;
  if (Date.now() > expiry) {
    intentionalStopIds.delete(containerId);
    return false;
  }
  return true;
}

async function startContainer(id) {
  const docker = getDockerClient();
  const container = docker.getContainer(id);
  await container.start();
  return getContainerById(id);
}

async function stopContainer(id) {
  const docker = getDockerClient();
  const container = docker.getContainer(id);
  markIntentionalStop(id);
  await container.stop({ t: 10 });
  return getContainerById(id);
}

async function restartContainer(id) {
  const docker = getDockerClient();
  const container = docker.getContainer(id);
  markIntentionalStop(id);
  await container.restart({ t: 10 });
  return getContainerById(id);
}

module.exports = {
  listContainers,
  getContainerById,
  startContainer,
  stopContainer,
  restartContainer,
  wasIntentionallyStopped
};
