const serverUrlInput = document.getElementById('serverUrlInput');
const reconnectBtn = document.getElementById('reconnectBtn');
const statusBadge = document.getElementById('statusBadge');
const openSettingsBtn = document.getElementById('openSettingsBtn');
const closeSettingsBtn = document.getElementById('closeSettingsBtn');
const settingsModal = document.getElementById('settingsModal');

const myIdDisplay = document.getElementById('myIdDisplay');
const copyIdBtn = document.getElementById('copyIdBtn');
const copyAccessLinkBtn = document.getElementById('copyAccessLinkBtn');
const tempPassDisplay = document.getElementById('tempPassDisplay');
const copyTempPassBtn = document.getElementById('copyTempPassBtn');
const refreshTempPassBtn = document.getElementById('refreshTempPassBtn');
const fixedPasswordInput = document.getElementById('fixedPasswordInput');
const saveFixedPassBtn = document.getElementById('saveFixedPassBtn');
const defaultQualitySelect = document.getElementById('defaultQualitySelect');
const hostStatus = document.getElementById('hostStatus');

const remoteIdInput = document.getElementById('remoteIdInput');
const remotePassInput = document.getElementById('remotePassInput');
const connectBtn = document.getElementById('connectBtn');
const aliasNameInput = document.getElementById('aliasNameInput');
const saveAliasBtn = document.getElementById('saveAliasBtn');
const savedAliasesList = document.getElementById('savedAliasesList');
const clientStatus = document.getElementById('clientStatus');

const homeView = document.getElementById('homeView');
const viewerView = document.getElementById('viewerView');
const sessionTitle = document.getElementById('sessionTitle');
const dimensionSelect = document.getElementById('dimensionSelect');
const viewerQualitySelect = document.getElementById('viewerQualitySelect');
const syncClipboardBtn = document.getElementById('syncClipboardBtn');
const sendFileBtn = document.getElementById('sendFileBtn');
const fileInput = document.getElementById('fileInput');
const fullscreenBtn = document.getElementById('fullscreenBtn');
const disconnectBtn = document.getElementById('disconnectBtn');
const viewerToast = document.getElementById('viewerToast');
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

const QUALITY_PRESETS = {
  high: { maxWidth: 1920, maxHeight: 1080, maxFrameRate: 30 },
  medium: { maxWidth: 1280, maxHeight: 720, maxFrameRate: 24 },
  low: { maxWidth: 854, maxHeight: 480, maxFrameRate: 15 }
};

let ws = null;
let myId = null;
let tempPassword = '';
let peerConnection = null;
let dataChannel = null;
let activeRemoteId = null;
let pendingRequesterId = null;
let localStream = null;
let isHost = false;
const incomingFiles = new Map();

function formatId(id) {
  const clean = String(id || '').replace(/\D/g, '');
  return clean.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3');
}

function generateTempPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let pass = '';
  for (let i = 0; i < 6; i++) {
    pass += chars[Math.floor(Math.random() * chars.length)];
  }
  tempPassword = pass;
  tempPassDisplay.textContent = pass;
}

function showToast(msg) {
  viewerToast.textContent = msg;
  viewerToast.classList.remove('hidden');
  setTimeout(() => viewerToast.classList.add('hidden'), 3000);
}

function sendSignal(payload) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function loadSettings() {
  const savedUrl = localStorage.getItem('ll_remote_server_url');
  if (savedUrl) serverUrlInput.value = savedUrl;

  const savedFixedPass = localStorage.getItem('ll_remote_fixed_password') || '';
  fixedPasswordInput.value = savedFixedPass;

  const savedQuality = localStorage.getItem('ll_remote_default_quality') || 'medium';
  defaultQualitySelect.value = savedQuality;
  viewerQualitySelect.value = savedQuality;
}

function renderAliases() {
  const aliases = JSON.parse(localStorage.getItem('ll_remote_aliases') || '[]');
  savedAliasesList.innerHTML = '';

  if (aliases.length === 0) {
    savedAliasesList.innerHTML = '<span class="info-text">Nenhum acesso salvo ainda.</span>';
    return;
  }

  aliases.forEach((item, index) => {
    const el = document.createElement('div');
    el.className = 'alias-item';
    el.innerHTML = `
      <div class="alias-info">
        <strong>${item.alias}</strong>
        <span>${formatId(item.id)}</span>
      </div>
      <div class="mini-actions">
        <button class="btn btn-primary btn-sm" data-connect="${item.id}">Conectar</button>
        <button class="btn btn-secondary btn-sm" data-remove="${index}">X</button>
      </div>
    `;
    savedAliasesList.appendChild(el);
  });

  savedAliasesList.querySelectorAll('[data-connect]').forEach((btn) => {
    btn.addEventListener('click', () => {
      remoteIdInput.value = formatId(btn.dataset.connect);
      connectBtn.click();
    });
  });

  savedAliasesList.querySelectorAll('[data-remove]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const list = JSON.parse(localStorage.getItem('ll_remote_aliases') || '[]');
      list.splice(Number(btn.dataset.remove), 1);
      localStorage.setItem('ll_remote_aliases', JSON.stringify(list));
      renderAliases();
    });
  });
}

function connectSignaling() {
  if (ws) ws.close();
  const url = serverUrlInput.value.trim() || 'wss://ll-remote.onrender.com';
  localStorage.setItem('ll_remote_server_url', url);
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

      case 'incoming-request': {
        const fixedPass = localStorage.getItem('ll_remote_fixed_password') || '';
        const provided = msg.password || '';

        if (provided) {
          const valid = provided === tempPassword || (fixedPass && provided === fixedPass);
          if (valid) {
            await startHostSession(msg.fromId);
            sendSignal({ type: 'connect-response', targetId: msg.fromId, accepted: true });
          } else {
            sendSignal({ type: 'connect-response', targetId: msg.fromId, accepted: false });
          }
          return;
        }

        pendingRequesterId = msg.fromId;
        incomingFromId.textContent = formatId(msg.fromId);
        incomingModal.classList.remove('hidden');
        break;
      }

      case 'connect-response':
        if (msg.accepted) {
          clientStatus.textContent = 'Conexão aceita! Iniciando sessão...';
          await startClientSession(msg.fromId);
        } else {
          clientStatus.textContent = 'Conexão recusada ou senha incorreta.';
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
      sendSignal({ type: 'signal', targetId, data: { candidate: e.candidate } });
    }
  };

  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
      endSession('Conexão perdida.');
    }
  };

  return pc;
}

async function handleDataMessage(raw) {
  let msg;
  try {
    msg = JSON.parse(raw);
  } catch {
    return;
  }

  if (msg.type === 'clipboard-text') {
    window.llRemote.writeClipboardText(msg.text || '');
    if (!isHost) showToast('Texto recebido na área de transferência!');
    return;
  }

  if (msg.type === 'file-start') {
    incomingFiles.set(msg.id, { name: msg.name, chunks: new Array(msg.totalChunks), received: 0, total: msg.totalChunks });
    return;
  }

  if (msg.type === 'file-chunk') {
    const file = incomingFiles.get(msg.id);
    if (!file) return;
    file.chunks[msg.index] = msg.data;
    file.received++;
    return;
  }

  if (msg.type === 'file-end') {
    const file = incomingFiles.get(msg.id);
    if (!file) return;
    incomingFiles.delete(msg.id);
    const dataBase64 = file.chunks.join('');
    const savedPath = await window.llRemote.saveReceivedFile({ name: file.name, dataBase64 });
    if (!isHost) showToast(`Arquivo salvo em Downloads: ${file.name}`);
    console.log('Arquivo salvo:', savedPath);
    return;
  }

  if (isHost && msg.type === 'set-quality') {
    const preset = QUALITY_PRESETS[msg.quality] || QUALITY_PRESETS.medium;
    const videoTrack = localStream?.getVideoTracks()[0];
    if (videoTrack) {
      await videoTrack.applyConstraints({
        width: { max: preset.maxWidth },
        height: { max: preset.maxHeight },
        frameRate: { max: preset.maxFrameRate }
      });
    }
    return;
  }

  if (isHost) {
    window.llRemote.sendInputEvent(msg);
  }
}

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

  dataChannel = peerConnection.createDataChannel('control');
  dataChannel.onmessage = (e) => handleDataMessage(e.data);

  peerConnection.addTransceiver('video', { direction: 'recvonly' });
  const offer = await peerConnection.createOffer();
  await peerConnection.setLocalDescription(offer);

  sendSignal({ type: 'signal', targetId, data: { sdp: peerConnection.localDescription } });
}

async function startHostSession(targetId) {
  isHost = true;
  activeRemoteId = targetId;
  hostStatus.textContent = `Compartilhando tela com ${formatId(targetId)}`;

  const preset = QUALITY_PRESETS[defaultQualitySelect.value] || QUALITY_PRESETS.medium;
  const sourceId = await window.llRemote.getScreenSourceId();
  localStream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      mandatory: {
        chromeMediaSource: 'desktop',
        chromeMediaSourceId: sourceId,
        maxWidth: preset.maxWidth,
        maxHeight: preset.maxHeight,
        maxFrameRate: preset.maxFrameRate
      }
    }
  });

  peerConnection = createPeerConnection(targetId);
  localStream.getTracks().forEach((track) => peerConnection.addTrack(track, localStream));

  peerConnection.ondatachannel = (event) => {
    dataChannel = event.channel;
    dataChannel.onmessage = (e) => handleDataMessage(e.data);
  };
}

async function handleWebRTCSignal(fromId, data) {
  if (!peerConnection && isHost) return;

  if (data.sdp) {
    await peerConnection.setRemoteDescription(new RTCSessionDescription(data.sdp));
    if (data.sdp.type === 'offer') {
      const answer = await peerConnection.createAnswer();
      await peerConnection.setLocalDescription(answer);
      sendSignal({ type: 'signal', targetId: fromId, data: { sdp: peerConnection.localDescription } });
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

// Configurações
openSettingsBtn.addEventListener('click', () => settingsModal.classList.remove('hidden'));
closeSettingsBtn.addEventListener('click', () => settingsModal.classList.add('hidden'));
reconnectBtn.addEventListener('click', () => {
  connectSignaling();
  settingsModal.classList.add('hidden');
});

saveFixedPassBtn.addEventListener('click', () => {
  localStorage.setItem('ll_remote_fixed_password', fixedPasswordInput.value);
  saveFixedPassBtn.textContent = 'Salvo!';
  setTimeout(() => (saveFixedPassBtn.textContent = 'Salvar'), 1500);
});

defaultQualitySelect.addEventListener('change', () => {
  localStorage.setItem('ll_remote_default_quality', defaultQualitySelect.value);
});

// ID e Senha Temporária
copyIdBtn.addEventListener('click', () => {
  if (myId) {
    navigator.clipboard.writeText(myId);
    copyIdBtn.textContent = 'Copiado!';
    setTimeout(() => (copyIdBtn.textContent = 'Copiar'), 1500);
  }
});

copyTempPassBtn.addEventListener('click', () => {
  navigator.clipboard.writeText(tempPassword);
  copyTempPassBtn.textContent = 'Copiada!';
  setTimeout(() => (copyTempPassBtn.textContent = 'Copiar'), 1500);
});

refreshTempPassBtn.addEventListener('click', generateTempPassword);

copyAccessLinkBtn.addEventListener('click', () => {
  if (!myId) return;
  const wsUrl = (serverUrlInput.value.trim() || 'wss://ll-remote.onrender.com')
    .replace(/^wss:\/\//i, 'https://')
    .replace(/^ws:\/\//i, 'http://')
    .replace(/\/$/, '');
  const link = `${wsUrl}/conectar/${myId}?senha=${encodeURIComponent(tempPassword)}`;
  navigator.clipboard.writeText(link);
  copyAccessLinkBtn.textContent = 'Link Copiado!';
  setTimeout(() => (copyAccessLinkBtn.textContent = 'Copiar Link de Acesso (Navegador)'), 2000);
});

// Conexão e Alias
connectBtn.addEventListener('click', () => {
  const target = remoteIdInput.value.replace(/\D/g, '');
  if (target.length !== 9) {
    clientStatus.textContent = 'Digite um ID válido de 9 dígitos.';
    return;
  }
  clientStatus.textContent = 'Aguardando aprovação da máquina remota...';
  sendSignal({
    type: 'connect-request',
    targetId: target,
    password: remotePassInput.value
  });
});

saveAliasBtn.addEventListener('click', () => {
  const target = remoteIdInput.value.replace(/\D/g, '');
  const alias = aliasNameInput.value.trim();
  if (target.length !== 9 || !alias) {
    clientStatus.textContent = 'Informe um ID válido (9 dígitos) e um Alias para salvar.';
    return;
  }
  const list = JSON.parse(localStorage.getItem('ll_remote_aliases') || '[]');
  list.push({ alias, id: target });
  localStorage.setItem('ll_remote_aliases', JSON.stringify(list));
  aliasNameInput.value = '';
  renderAliases();
  clientStatus.textContent = `Acesso "${alias}" salvo!`;
});

// Modal de acesso recebido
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

// Controles do Visualizador
dimensionSelect.addEventListener('change', () => {
  remoteVideo.classList.remove('dim-original', 'dim-fill');
  if (dimensionSelect.value === 'original') remoteVideo.classList.add('dim-original');
  if (dimensionSelect.value === 'fill') remoteVideo.classList.add('dim-fill');
});

viewerQualitySelect.addEventListener('change', () => {
  sendInput({ type: 'set-quality', quality: viewerQualitySelect.value });
  showToast(`Qualidade alterada para: ${viewerQualitySelect.options[viewerQualitySelect.selectedIndex].text}`);
});

syncClipboardBtn.addEventListener('click', async () => {
  const text = await window.llRemote.readClipboardText();
  if (!text) {
    showToast('Área de transferência vazia.');
    return;
  }
  sendInput({ type: 'clipboard-text', text });
  showToast('Texto enviado para a máquina remota!');
});

sendFileBtn.addEventListener('click', () => fileInput.click());

fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  if (!file || !dataChannel || dataChannel.readyState !== 'open') return;

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  const base64 = btoa(binary);

  const chunkSize = 16000;
  const totalChunks = Math.ceil(base64.length / chunkSize);
  const fileId = `${Date.now()}`;

  sendInput({ type: 'file-start', id: fileId, name: file.name, size: file.size, totalChunks });
  for (let i = 0; i < totalChunks; i++) {
    const chunk = base64.slice(i * chunkSize, (i + 1) * chunkSize);
    sendInput({ type: 'file-chunk', id: fileId, index: i, data: chunk });
  }
  sendInput({ type: 'file-end', id: fileId });
  showToast(`Arquivo "${file.name}" enviado!`);
  fileInput.value = '';
});

disconnectBtn.addEventListener('click', () => endSession('Você encerrou a sessão.'));

fullscreenBtn.addEventListener('click', () => {
  if (!document.fullscreenElement) viewerView.requestFullscreen();
  else document.exitFullscreen();
});

// Captura de mouse e teclado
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
  if (now - lastMove < 16) return;
  lastMove = now;
  const { x, y } = getNormalizedCoords(e);
  sendInput({ type: 'mousemove', x, y });
});

remoteVideo.addEventListener('mousedown', (e) => {
  const { x, y } = getNormalizedCoords(e);
  sendInput({ type: 'mousedown', x, y, button: e.button });
});

remoteVideo.addEventListener('mouseup', (e) => sendInput({ type: 'mouseup', button: e.button }));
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

loadSettings();
generateTempPassword();
renderAliases();
connectSignaling();

let pendingAutoConnect = null;
window.llRemote.onDeepLinkConnect(({ id, pass }) => {
  remoteIdInput.value = formatId(id);
  remotePassInput.value = pass || '';
  if (ws && ws.readyState === WebSocket.OPEN && myId) {
    connectBtn.click();
  } else {
    pendingAutoConnect = { id, pass };
    const waitTimer = setInterval(() => {
      if (ws && ws.readyState === WebSocket.OPEN && myId && pendingAutoConnect) {
        clearInterval(waitTimer);
        pendingAutoConnect = null;
        connectBtn.click();
      }
    }, 300);
  }
});
