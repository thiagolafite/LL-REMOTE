const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8080;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (url.pathname.startsWith('/suporte/')) {
    const supportId = url.pathname.replace('/suporte/', '').replace(/\D/g, '');
    const formattedId = supportId.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3');

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>LL Remote Suporte - ${formattedId}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Segoe UI', sans-serif; }
    body { background: #0f1117; color: #e6edf3; height: 100vh; display: flex; align-items: center; justify-content: center; }
    .card { background: #161b22; border: 1px solid #30363d; border-radius: 12px; padding: 32px; max-width: 440px; text-align: center; }
    h1 { font-size: 22px; margin-bottom: 10px; }
    p { color: #8b949e; font-size: 14px; line-height: 1.5; margin-bottom: 22px; }
    .id { color: #4ade80; font-weight: 700; letter-spacing: 2px; font-size: 18px; display: block; margin: 8px 0; }
    .btn { background: #ef4444; color: #fff; border: none; padding: 12px 24px; border-radius: 8px; font-weight: 600; font-size: 15px; cursor: pointer; }
    .btn:disabled { opacity: 0.6; cursor: not-allowed; }
    .status { margin-top: 16px; font-size: 13px; color: #8b949e; }
  </style>
</head>
<body>
  <div class="card">
    <h1>LL Remote — Suporte</h1>
    <p>Clique abaixo para compartilhar sua tela com o técnico:<span class="id">${formattedId || 'ID inválido'}</span></p>
    <button id="shareBtn" class="btn">Compartilhar Minha Tela</button>
    <div id="statusText" class="status">Aguardando você iniciar o compartilhamento...</div>
  </div>
  <script>
    const SUPPORT_ID = ${JSON.stringify(supportId)};
    const shareBtn = document.getElementById('shareBtn');
    const statusText = document.getElementById('statusText');
    const wsProto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    let ws = null;
    let pc = null;
    let stream = null;

    shareBtn.addEventListener('click', async () => {
      try {
        shareBtn.disabled = true;
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: { displaySurface: 'monitor' },
          audio: false
        });
        statusText.textContent = 'Conectando ao técnico...';

        ws = new WebSocket(wsProto + '//' + location.host);
        ws.onopen = () => ws.send(JSON.stringify({ type: 'register' }));
        ws.onmessage = async (e) => {
          const msg = JSON.parse(e.data);
          if (msg.type === 'registered') {
            pc = new RTCPeerConnection({
              iceServers: [
                { urls: 'stun:stun.l.google.com:19302' },
                { urls: 'stun:stun1.l.google.com:19302' },
                { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
                { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
                { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' }
              ]
            });
            stream.getTracks().forEach((t) => pc.addTrack(t, stream));
            pc.onicecandidate = (ev) => {
              if (ev.candidate) ws.send(JSON.stringify({ type: 'signal', targetId: SUPPORT_ID, data: { candidate: ev.candidate } }));
            };
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            ws.send(JSON.stringify({ type: 'signal', targetId: SUPPORT_ID, data: { sdp: pc.localDescription, reverseSupport: true } }));
            statusText.textContent = 'Tela compartilhada! Você já pode minimizar esta aba.';
          } else if (msg.type === 'signal') {
            if (msg.data.sdp) await pc.setRemoteDescription(new RTCSessionDescription(msg.data.sdp));
            else if (msg.data.candidate) await pc.addIceCandidate(new RTCIceCandidate(msg.data.candidate));
          }
        };
      } catch (err) {
        shareBtn.disabled = false;
        statusText.textContent = 'Compartilhamento cancelado ou não suportado.';
      }
    });
  </script>
</body>
</html>`);
    return;
  }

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
  <title>LL Remote Web - ${formattedId}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Segoe UI', sans-serif; }
    body { background: #0f1117; color: #e6edf3; height: 100vh; display: flex; flex-direction: column; overflow: hidden; }
    .bar { display: flex; align-items: center; justify-content: space-between; padding: 10px 18px; background: #161b22; border-bottom: 1px solid #30363d; }
    .brand { display: flex; align-items: center; gap: 10px; font-weight: 700; }
    .dot { width: 10px; height: 10px; border-radius: 50%; background: #ef4444; }
    .actions { display: flex; gap: 8px; align-items: center; }
    .btn { padding: 7px 14px; border-radius: 6px; border: none; font-size: 13px; font-weight: 600; cursor: pointer; text-decoration: none; }
    .btn-primary { background: #ef4444; color: #fff; }
    .btn-secondary { background: #21262d; color: #e6edf3; border: 1px solid #30363d; }
    .status-wrap { flex: 1; display: flex; align-items: center; justify-content: center; }
    .card { background: #161b22; border: 1px solid #30363d; border-radius: 12px; padding: 28px; max-width: 420px; text-align: center; }
    .card h2 { margin-bottom: 10px; }
    .card p { color: #8b949e; font-size: 14px; margin-bottom: 16px; }
    .viewer { flex: 1; display: none; background: #000; align-items: center; justify-content: center; overflow: hidden; }
    video { width: 100%; height: 100%; object-fit: contain; outline: none; }
  </style>
</head>
<body>
  <div class="bar">
    <div class="brand"><div class="dot"></div><span>LL Remote Web — ${formattedId}</span></div>
    <div class="actions">
      <a class="btn btn-secondary" href="${deepLink}">Abrir no App</a>
      <button id="fsBtn" class="btn btn-secondary">Tela Cheia</button>
      <button id="discBtn" class="btn btn-primary">Desconectar</button>
    </div>
  </div>

  <div id="statusWrap" class="status-wrap">
    <div class="card">
      <h2>Conectando...</h2>
      <p id="statusText">Estabelecendo conexão com ${formattedId}...</p>
    </div>
  </div>

  <div id="viewer" class="viewer">
    <video id="remoteVideo" autoplay playsinline muted tabindex="0"></video>
  </div>

  <script>
    const TARGET_ID = ${JSON.stringify(targetId)};
    const PASSWORD = ${JSON.stringify(pass)};
    const statusWrap = document.getElementById('statusWrap');
    const statusText = document.getElementById('statusText');
    const viewer = document.getElementById('viewer');
    const remoteVideo = document.getElementById('remoteVideo');
    const fsBtn = document.getElementById('fsBtn');
    const discBtn = document.getElementById('discBtn');

    const wsProto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(wsProto + '//' + location.host);
    let pc = null;
    let dc = null;

    function send(payload) {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
    }

    ws.onopen = () => {
      send({ type: 'register' });
    };

    ws.onmessage = async (e) => {
      const msg = JSON.parse(e.data);
      if (msg.type === 'registered') {
        statusText.textContent = 'Solicitando acesso à máquina remota...';
        send({ type: 'connect-request', targetId: TARGET_ID, password: PASSWORD });
      } else if (msg.type === 'error') {
        statusText.textContent = msg.message;
      } else if (msg.type === 'connect-response') {
        if (msg.accepted) {
          statusText.textContent = 'Acesso permitido! Carregando tela...';
          await startWebRTC();
        } else {
          statusText.textContent = 'Acesso recusado ou senha incorreta.';
        }
      } else if (msg.type === 'signal') {
        if (msg.data.sdp) {
          await pc.setRemoteDescription(new RTCSessionDescription(msg.data.sdp));
        } else if (msg.data.candidate) {
          await pc.addIceCandidate(new RTCIceCandidate(msg.data.candidate));
        }
      } else if (msg.type === 'session-ended') {
        statusWrap.style.display = 'flex';
        viewer.style.display = 'none';
        statusText.textContent = 'Sessão encerrada pelo computador remoto.';
      }
    };

    async function startWebRTC() {
      pc = new RTCPeerConnection({
        iceServers: [
          { urls: 'stun:stun.l.google.com:19302' },
          { urls: 'stun:stun1.l.google.com:19302' },
          { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
          { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
          { urls: 'turn:openrelay.metered.ca:443?transport=tcp', username: 'openrelayproject', credential: 'openrelayproject' }
        ]
      });

      pc.onicecandidate = (ev) => {
        if (ev.candidate) send({ type: 'signal', targetId: TARGET_ID, data: { candidate: ev.candidate } });
      };

      pc.ontrack = (ev) => {
        remoteVideo.srcObject = ev.streams[0];
        statusWrap.style.display = 'none';
        viewer.style.display = 'flex';
        remoteVideo.play().catch(() => {});
        remoteVideo.focus();
      };

      dc = pc.createDataChannel('control');
      pc.addTransceiver('video', { direction: 'recvonly' });
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      send({ type: 'signal', targetId: TARGET_ID, data: { sdp: pc.localDescription } });
    }

    function sendInput(payload) {
      if (dc && dc.readyState === 'open') dc.send(JSON.stringify(payload));
    }

    function getCoords(ev) {
      const r = remoteVideo.getBoundingClientRect();
      return {
        x: Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)),
        y: Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height))
      };
    }

    let lastMove = 0;
    remoteVideo.addEventListener('mousemove', (ev) => {
      const now = performance.now();
      if (now - lastMove < 16) return;
      lastMove = now;
      const c = getCoords(ev);
      sendInput({ type: 'mousemove', x: c.x, y: c.y });
    });
    remoteVideo.addEventListener('mousedown', (ev) => {
      const c = getCoords(ev);
      sendInput({ type: 'mousedown', x: c.x, y: c.y, button: ev.button });
    });
    remoteVideo.addEventListener('mouseup', (ev) => sendInput({ type: 'mouseup', button: ev.button }));
    remoteVideo.addEventListener('contextmenu', (ev) => ev.preventDefault());
    remoteVideo.addEventListener('wheel', (ev) => {
      ev.preventDefault();
      sendInput({ type: 'wheel', deltaY: Math.sign(ev.deltaY) * 120 });
    });
    remoteVideo.addEventListener('keydown', (ev) => {
      ev.preventDefault();
      sendInput({ type: 'keydown', vk: ev.keyCode });
    });
    remoteVideo.addEventListener('keyup', (ev) => {
      ev.preventDefault();
      sendInput({ type: 'keyup', vk: ev.keyCode });
    });

    fsBtn.addEventListener('click', () => {
      if (!document.fullscreenElement) viewer.requestFullscreen();
      else document.exitFullscreen();
    });
    discBtn.addEventListener('click', () => {
      send({ type: 'disconnect-session', targetId: TARGET_ID });
      if (pc) pc.close();
      statusWrap.style.display = 'flex';
      viewer.style.display = 'none';
      statusText.textContent = 'Você encerrou a sessão.';
    });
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

      case 'relay-start':
      case 'relay-frame':
      case 'relay-input':
        if (targetWs) {
          send(targetWs, {
            type: msg.type,
            fromId: clientId,
            data: msg.data
          });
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
