const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8080;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname.startsWith('/conectar/')) {
    const targetId = url.pathname.replace('/conectar/', '').replace(/\D/g, '');
    const pass = url.searchParams.get('senha') || '';
    const deepLink = `llremote://connect?id=${encodeURIComponent(targetId)}&pass=${encodeURIComponent(pass)}`;
    const formattedId = targetId.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3');

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>LL Remote - Conectar</title>
  <style>
    body { margin: 0; font-family: 'Segoe UI', sans-serif; background: #0f1117; color: #e6edf3; display: flex; align-items: center; justify-content: center; height: 100vh; }
    .card { background: #161b22; border: 1px solid #30363d; border-radius: 12px; padding: 32px; max-width: 420px; text-align: center; }
    h1 { font-size: 22px; margin-bottom: 10px; }
    p { color: #8b949e; font-size: 14px; line-height: 1.5; margin-bottom: 24px; }
    .id { color: #f87171; font-weight: 700; letter-spacing: 2px; font-size: 20px; display: block; margin: 10px 0; }
    .btn { display: inline-block; background: #ef4444; color: #fff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; font-size: 15px; }
    .hint { margin-top: 18px; font-size: 12px; color: #8b949e; }
  </style>
</head>
<body>
  <div class="card">
    <h1>LL Remote</h1>
    <p>Abrindo o aplicativo para conectar à máquina:<span class="id">${formattedId || 'ID inválido'}</span></p>
    <a class="btn" href="${deepLink}">Abrir LL Remote</a>
    <p class="hint">Se o aplicativo não abrir automaticamente, clique no botão acima ou certifique-se de que o LL Remote está instalado neste computador.</p>
  </div>
  <script>
    window.location.href = ${JSON.stringify(deepLink)};
  </script>
</body>
</html>`);
    return;
  }

  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('LL Remote Signaling Server Online');
});

const wss = new WebSocketServer({ server });

// Map<string, WebSocket>
const peers = new Map();

function generateId() {
  let id;
  do {
    id = String(Math.floor(100000000 + Math.random() * 900000000));
  } while (peers.has(id));
  return id;
}

function send(ws, payload) {
  if (ws && ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

wss.on('connection', (ws) => {
  let clientId = null;

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.type === 'register') {
      const requested = typeof msg.preferredId === 'string' ? msg.preferredId.replace(/\D/g, '') : '';
      clientId = requested.length === 9 && !peers.has(requested) ? requested : generateId();
      peers.set(clientId, ws);
      send(ws, { type: 'registered', id: clientId });
      console.log(`[+] Peer registrado: ${clientId} (total: ${peers.size})`);
      return;
    }

    if (!clientId) return;

    const targetId = typeof msg.targetId === 'string' ? msg.targetId.replace(/\D/g, '') : '';
    const targetWs = peers.get(targetId);

    switch (msg.type) {
      case 'connect-request':
        if (!targetWs || targetId === clientId) {
          send(ws, {
            type: 'error',
            message: targetId === clientId
              ? 'Você não pode conectar ao seu próprio ID.'
              : 'Máquina não encontrada ou offline.'
          });
          return;
        }
        send(targetWs, {
          type: 'incoming-request',
          fromId: clientId,
          password: typeof msg.password === 'string' ? msg.password : ''
        });
        break;

      case 'connect-response':
        if (targetWs) {
          send(targetWs, {
            type: 'connect-response',
            fromId: clientId,
            accepted: Boolean(msg.accepted)
          });
        }
        break;

      case 'signal':
        if (targetWs) {
          send(targetWs, {
            type: 'signal',
            fromId: clientId,
            data: msg.data
          });
        }
        break;

      case 'disconnect-session':
        if (targetWs) {
          send(targetWs, { type: 'session-ended', fromId: clientId });
        }
        break;
    }
  });

  ws.on('close', () => {
    if (clientId && peers.get(clientId) === ws) {
      peers.delete(clientId);
      console.log(`[-] Peer desconectado: ${clientId} (total: ${peers.size})`);
    }
  });
});

server.listen(PORT, () => {
  console.log(`LL Remote Signaling Server rodando na porta ${PORT}`);
});
