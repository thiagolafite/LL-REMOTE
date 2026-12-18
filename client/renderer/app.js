const serverUrlInput = document.getElementById('serverUrlInput');
const reconnectBtn = document.getElementById('reconnectBtn');
const statusBadge = document.getElementById('statusBadge');
const myIdDisplay = document.getElementById('myIdDisplay');
const copyIdBtn = document.getElementById('copyIdBtn');
const hostStatus = document.getElementById('hostStatus');
const remoteIdInput = document.getElementById('remoteIdInput');
const connectBtn = document.getElementById('connectBtn');
const clientStatus = document.getElementById('clientStatus');

const homeView = document.getElementById('homeView');
const viewerView = document.getElementById('viewerView');
const sessionTitle = document.getElementById('sessionTitle');
const fullscreenBtn = document.getElementById('fullscreenBtn');
const disconnectBtn = document.getElementById('disconnectBtn');
const remoteVideo = document.getElementById('remoteVideo');

const incomingModal = document.getElementById('incomingModal');
const incomingFromId = document.getElementById('incomingFromId');
const acceptBtn = document.getElementById('acceptBtn');
const rejectBtn = document.getElementById('rejectBtn');

const ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ]
};

let ws = null;
let myId = null;
let peerConnection = null;
let dataChannel = null;
let activeRemoteId = null;
let pendingRequesterId = null;
let localStream = null;
let isHost = false;

function formatId(id) {
  const clean = String(id || '').replace(/\D/g, '');
  return clean.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3');
}

function sendSignal(payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function connectSignaling() {
  if (ws) {
    ws.close();
  }
  const url = serverUrlInput.value.trim() || 'ws://localhost:8080';
  ws = new WebSocket(url);

  ws.onopen = () => {
    statusBadge.textContent = 'Online';
    statusBadge.className = 'badge online';
    const savedId = localStorage.getItem('ll_remote_id') || '';
    sendSignal({ type: 'register', preferredId: savedId });
  };

  ws.onmessage = async (event) => {
    const msg = JSON.parse(event.data);

    switch (msg.type) {
      case 'registered':
        myId = msg.id;
        localStorage.setItem('ll_remote_id', myId);
        myIdDisplay.textContent = formatId(myId);
        break;

      case 'error':
        clientStatus.textContent = msg.message;
        break;

      case 'incoming-request':
        pendingRequesterId = msg.fromId;
        incomingFromId.textContent = formatId(msg.fromId);
        incomingModal.classList.remove('hidden');
        break;

      case 'connect-response':
        if (msg.accepted) {
          clientStatus.textContent = 'Conexão aceita! Iniciando sessão...';
          await startClientSession(msg.fromId);
        } else {
          clientStatus.textContent = 'Conexão recusada pela máquina remota.';
        }
        break;

      case 'signal':
        await handleWebRTCSignal(msg.fromId, msg.data);
        break;

      case 'session-ended':
        endSession('Sessão encerrada pelo outro computador.');
        break;
    }
  };

  ws.onclose = () => {
    statusBadge.textContent = 'Desconectado';
    statusBadge.className = 'badge offline';
    myIdDisplay.textContent = '--- --- ---';
  };
}

function createPeerConnection(targetId) {
  const pc = new RTCPeerConnection(ICE_CONFIG);

  pc.onicecandidate = (e) => {
    if (e.candidate) {
      sendSignal({
        type: 'signal',
        targetId,
        data: { candidate: e.candidate }
      });
    }
  };

  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
      endSession('Conexão perdida.');
    }
  };

  return pc;
}

// Cliente: quem solicita o acesso e visualiza a tela remota
async function startClientSession(targetId) {
  isHost = false;
  activeRemoteId = targetId;
  peerConnection = createPeerConnection(targetId);

  peerConnection.ontrack = (event) => {
    remoteVideo.srcObject = event.streams[0];
    homeView.classList.add('hidden');
    viewerView.classList.remove('hidden');
    sessionTitle.textContent = `Conectado a ${formatId(targetId)}`;
    remoteVideo.focus();
  };

  dataChannel = peerConnection.createDataChannel('input');

  peerConnection.addTransceiver('video', { direction: 'recvonly' });
  const offer = await peerConnection.createOffer();
  await peerConnection.setLocalDescription(offer);

  sendSignal({
    type: 'signal',
    targetId,
    data: { sdp: peerConnection.localDescription }
  });
}

// Host: quem compartilha a tela e recebe comandos de mouse/teclado
async function startHostSession(targetId) {
  isHost = true;
  activeRemoteId = targetId;
  hostStatus.textContent = `Compartilhando tela com ${formatId(targetId)}`;

  const sourceId = await window.llRemote.getScreenSourceId();
  localStream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      mandatory: {
        chromeMediaSource: 'desktop',
        chromeMediaSourceId: sourceId,
        maxFrameRate: 30
      }
    }
  });

  peerConnection = createPeerConnection(targetId);
  localStream.getTracks().forEach((track) => peerConnection.addTrack(track, localStream));

  peerConnection.ondatachannel = (event) => {
    const channel = event.channel;
    channel.onmessage = (e) => {
      try {
        const inputEvent = JSON.parse(e.data);
        window.llRemote.sendInputEvent(inputEvent);
      } catch {}
    };
  };
}

async function handleWebRTCSignal(fromId, data) {
  if (!peerConnection && isHost) return;

  if (data.sdp) {
    await peerConnection.setRemoteDescription(new RTCSessionDescription(data.sdp));
    if (data.sdp.type === 'offer') {
      const answer = await peerConnection.createAnswer();
      await peerConnection.setLocalDescription(answer);
      sendSignal({
        type: 'signal',
        targetId: fromId,
        data: { sdp: peerConnection.localDescription }
      });
    }
  } else if (data.candidate) {
    await peerConnection.addIceCandidate(new RTCIceCandidate(data.candidate));
  }
}

function endSession(reason = '') {
  if (activeRemoteId) {
    sendSignal({ type: 'disconnect-session', targetId: activeRemoteId });
  }
  if (peerConnection) {
    peerConnection.close();
    peerConnection = null;
  }
  if (localStream) {
    localStream.getTracks().forEach((t) => t.stop());
    localStream = null;
  }
  dataChannel = null;
  activeRemoteId = null;
  isHost = false;

  remoteVideo.srcObject = null;
  viewerView.classList.add('hidden');
  homeView.classList.remove('hidden');
  hostStatus.textContent = 'Aguardando conexões...';
  if (reason) clientStatus.textContent = reason;
}

// Eventos da UI
reconnectBtn.addEventListener('click', connectSignaling);

copyIdBtn.addEventListener('click', () => {
  if (myId) {
    navigator.clipboard.writeText(myId);
    copyIdBtn.textContent = 'Copiado!';
    setTimeout(() => (copyIdBtn.textContent = 'Copiar'), 1500);
  }
});

connectBtn.addEventListener('click', () => {
  const target = remoteIdInput.value.replace(/\D/g, '');
  if (target.length !== 9) {
    clientStatus.textContent = 'Digite um ID válido de 9 dígitos.';
    return;
  }
  clientStatus.textContent = 'Aguardando aprovação da máquina remota...';
  sendSignal({ type: 'connect-request', targetId: target });
});

acceptBtn.addEventListener('click', async () => {
  incomingModal.classList.add('hidden');
  const requester = pendingRequesterId;
  pendingRequesterId = null;
  await startHostSession(requester);
  sendSignal({ type: 'connect-response', targetId: requester, accepted: true });
});

rejectBtn.addEventListener('click', () => {
  incomingModal.classList.add('hidden');
  if (pendingRequesterId) {
    sendSignal({ type: 'connect-response', targetId: pendingRequesterId, accepted: false });
    pendingRequesterId = null;
  }
});

disconnectBtn.addEventListener('click', () => endSession('Você encerrou a sessão.'));

fullscreenBtn.addEventListener('click', () => {
  if (!document.fullscreenElement) {
    viewerView.requestFullscreen();
  } else {
    document.exitFullscreen();
  }
});

// Captura de mouse e teclado no vídeo remoto
function getNormalizedCoords(e) {
  const rect = remoteVideo.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
    y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height))
  };
}

function sendInput(payload) {
  if (dataChannel && dataChannel.readyState === 'open') {
    dataChannel.send(JSON.stringify(payload));
  }
}

let lastMove = 0;
remoteVideo.addEventListener('mousemove', (e) => {
  const now = performance.now();
  if (now - lastMove < 16) return; // ~60fps cap
  lastMove = now;
  const { x, y } = getNormalizedCoords(e);
  sendInput({ type: 'mousemove', x, y });
});

remoteVideo.addEventListener('mousedown', (e) => {
  const { x, y } = getNormalizedCoords(e);
  sendInput({ type: 'mousedown', x, y, button: e.button });
});

remoteVideo.addEventListener('mouseup', (e) => {
  sendInput({ type: 'mouseup', button: e.button });
});

remoteVideo.addEventListener('contextmenu', (e) => e.preventDefault());

remoteVideo.addEventListener('wheel', (e) => {
  e.preventDefault();
  sendInput({ type: 'wheel', deltaY: Math.sign(e.deltaY) * 120 });
});

remoteVideo.addEventListener('keydown', (e) => {
  e.preventDefault();
  sendInput({ type: 'keydown', vk: e.keyCode });
});

remoteVideo.addEventListener('keyup', (e) => {
  e.preventDefault();
  sendInput({ type: 'keyup', vk: e.keyCode });
});

connectSignaling();
