const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8080;
const wss = new WebSocketServer({ port: PORT });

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

console.log(`LL Remote Signaling Server rodando em ws://localhost:${PORT}`);
