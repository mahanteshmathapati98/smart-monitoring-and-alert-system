const WebSocket = require('ws');
const jwt = require('jsonwebtoken');
const config = require('../config/env');

let wss = null;

function initWebSocketServer(httpServer) {
  wss = new WebSocket.Server({ server: httpServer, path: '/ws' });

  wss.on('connection', (socket, req) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      const token = url.searchParams.get('token');
      if (!token) {
        socket.close(4001, 'Authentication token required');
        return;
      }
      const decoded = jwt.verify(token, config.jwtSecret);
      socket.user = { id: decoded.sub, role: decoded.role };
      socket.isAlive = true;

      socket.on('pong', () => {
        socket.isAlive = true;
      });

      socket.send(
        JSON.stringify({
          type: 'connected',
          timestamp: new Date().toISOString()
        })
      );
    } catch (_err) {
      socket.close(4001, 'Invalid or expired token');
    }
  });

  const heartbeat = setInterval(() => {
    if (!wss) return;
    wss.clients.forEach((client) => {
      if (client.isAlive === false) {
        client.terminate();
        return;
      }
      client.isAlive = false;
      client.ping();
    });
  }, 30000);

  wss.on('close', () => {
    clearInterval(heartbeat);
  });

  return wss;
}

function broadcast(eventType, payload) {
  if (!wss) return;
  const message = JSON.stringify({
    type: eventType,
    data: payload,
    timestamp: new Date().toISOString()
  });

  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  });
}

module.exports = {
  initWebSocketServer,
  broadcast
};
