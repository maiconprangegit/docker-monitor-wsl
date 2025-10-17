// server.js
// Docker Monitor - auto-detects Docker socket for Linux/WSL or Windows.
const fs = require('fs');
const path = require('path');
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const Docker = require('dockerode');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Auto-detect docker connection:
// Priority:
// 1) If DOCKER_SOCKET env is set, use it (supports '/var/run/docker.sock' or '//./pipe/docker_engine')
// 2) If running on Windows (process.platform === 'win32'), try named pipe
// 3) If '/var/run/docker.sock' exists, use it (WSL / Linux / docker in host)
// 4) Fallback to default socketPath '/var/run/docker.sock' (may error)
function createDockerClient() {
  const envSock = process.env.DOCKER_SOCKET;
  if (envSock) {
    if (envSock.startsWith('//./pipe/') || envSock.startsWith('\\.\\pipe\\')) {
      console.log('Using Docker named pipe from DOCKER_SOCKET:', envSock);
      return new Docker({ socketPath: envSock });
    } else {
      console.log('Using Docker socket from DOCKER_SOCKET:', envSock);
      return new Docker({ socketPath: envSock });
    }
  }

  if (process.platform === 'win32') {
    // Windows named pipe
    const pipe = '//./pipe/docker_engine';
    console.log('Detected Windows platform — using named pipe:', pipe);
    return new Docker({ socketPath: pipe });
  }

  // Non-windows: prefer unix socket if exists
  const unixSock = '/var/run/docker.sock';
  if (fs.existsSync(unixSock)) {
    console.log('Using unix socket:', unixSock);
    return new Docker({ socketPath: unixSock });
  }

  // Last resort
  console.log('Defaulting to unix socket:', unixSock);
  return new Docker({ socketPath: unixSock });
}

const docker = createDockerClient();

const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

// Basic endpoints
app.get('/api/containers', async (req, res) => {
  try {
    const containers = await docker.listContainers({ all: true });
    res.json(containers);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/container/:id/json', async (req, res) => {
  try {
    const c = docker.getContainer(req.params.id);
    const info = await c.inspect();
    res.json(info);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/container/:id/:action', async (req, res) => {
  const { id, action } = req.params;
  const c = docker.getContainer(id);
  try {
    if (action === 'start') await c.start();
    else if (action === 'stop') await c.stop();
    else if (action === 'restart') await c.restart();
    else if (action === 'remove') await c.remove({ force: true });
    else return res.status(400).json({ error: 'invalid action' });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// Socket.IO for logs and docker events
io.on('connection', (socket) => {
  console.log('socket connected', socket.id);

  socket.on('subscribeLogs', async ({ id, since }) => {
    try {
      const container = docker.getContainer(id);
      const logStream = await container.logs({
        follow: true,
        stdout: true,
        stderr: true,
        since: since || 0,
        timestamps: true
      });

      // Docker multiplexes stdout/stderr; handle raw stream
      logStream.on('data', (chunk) => {
        // chunk may contain multiple frames; try to emit as UTF-8
        socket.emit('log', { id, line: chunk.toString('utf8') });
      });

      logStream.on('end', () => {
        socket.emit('logEnd', { id });
      });

      socket.on('disconnect', () => {
        try { logStream.destroy(); } catch (e) {}
      });

      socket.on('unsubscribeLogs', () => {
        try { logStream.destroy(); } catch (e) {}
      });

    } catch (err) {
      socket.emit('logError', { error: err.message });
    }
  });

  socket.on('subscribeEvents', async () => {
    try {
      const eventStream = await docker.getEvents();
      eventStream.on('data', (chunk) => {
        try {
          const parsed = JSON.parse(chunk.toString('utf8'));
          socket.emit('dockerEvent', parsed);
        } catch (e) {
          // ignore parse errors (partial chunks)
        }
      });

      socket.on('disconnect', () => {
        try { eventStream.destroy(); } catch (e) {}
      });
    } catch (err) {
      socket.emit('eventError', { error: err.message });
    }
  });

  // Optional: stats per container (stream)
  socket.on('subscribeStats', async ({ id }) => {
    try {
      const container = docker.getContainer(id);
      const statsStream = await container.stats({ stream: true });
      statsStream.on('data', (chunk) => {
        try {
          const s = JSON.parse(chunk.toString('utf8'));
          socket.emit('stats', { id, stats: s });
        } catch (e) {}
      });

      socket.on('disconnect', () => {
        try { statsStream.destroy(); } catch (e) {}
      });

      socket.on('unsubscribeStats', () => {
        try { statsStream.destroy(); } catch (e) {}
      });

    } catch (err) {
      socket.emit('statsError', { error: err.message });
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '127.0.0.1', () => {
  console.log(`Server listening on http://127.0.0.1:${PORT}`);
});
