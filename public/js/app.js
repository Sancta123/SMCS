// ─── SMCS Shared App Logic ───
const API = '';
let socket = null;
let currentUser = null;
let isOnline = navigator.onLine;
let offlineQueue = JSON.parse(localStorage.getItem('smcs_offline_queue') || '[]');
let unreadCounts = {};

// ─── TOKEN ───
function getToken() { return localStorage.getItem('smcs_token'); }
function setToken(t) { localStorage.setItem('smcs_token', t); }
function clearAuth() { localStorage.removeItem('smcs_token'); localStorage.removeItem('smcs_user'); }

async function fetchMe() {
  if (!getToken()) return null;
  try {
    const r = await apiFetch('/api/users/me');
    currentUser = r;
    localStorage.setItem('smcs_user', JSON.stringify(r));
    return r;
  } catch { return null; }
}

function getSavedUser() {
  try { return JSON.parse(localStorage.getItem('smcs_user')); } catch { return null; }
}

// ─── API HELPER ───
async function apiFetch(url, opts = {}) {
  const res = await fetch(API + url, {
    ...opts,
    headers: { 'Content-Type':'application/json', 'Authorization': `Bearer ${getToken()}`, ...(opts.headers||{}) }
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || 'Request failed');
  }
  return res.json();
}

// ─── SOCKET INIT ───
function initSocket(userId) {
  socket = io();
  socket.emit('auth', userId);

  socket.on('new_message', (msg) => {
    showToast('📨 New Message', `From ${getUserName(msg.from)}`, 'info');
    document.dispatchEvent(new CustomEvent('smcs_message', { detail: msg }));
    updateBadge('chat', 1);
  });

  socket.on('mission_update', (data) => {
    showToast('🎯 Mission Update', data.mission.title, 'warning');
    document.dispatchEvent(new CustomEvent('smcs_mission', { detail: data }));
  });

  socket.on('sos_alert', (alert) => {
    if (currentUser?.role === 'commander' || currentUser?.role === 'admin') {
      showSOSAlert(alert);
    }
  });

  socket.on('sos_resolved', (data) => {
    document.dispatchEvent(new CustomEvent('smcs_sos_resolved', { detail: data }));
  });

  socket.on('user_status', ({ userId, status }) => {
    document.dispatchEvent(new CustomEvent('smcs_status', { detail: { userId, status } }));
    const dot = document.querySelector(`[data-user-status="${userId}"]`);
    if (dot) { dot.className = status === 'online' ? 'online-dot' : 'offline-dot'; }
  });

  socket.on('typing', ({ from }) => {
    document.dispatchEvent(new CustomEvent('smcs_typing', { detail: { from } }));
  });
  socket.on('stop_typing', () => {
    document.dispatchEvent(new CustomEvent('smcs_stop_typing'));
  });
}

// ─── OFFLINE / ONLINE ───
function setupNetworkWatcher() {
  const banner = document.querySelector('.network-banner');
  if (!banner) return;

  function setStatus() {
    isOnline = navigator.onLine;
    if (!isOnline) {
      banner.textContent = '⚠️  You are offline — messages will be queued and sent when reconnected';
      banner.className = 'network-banner show';
    } else {
      banner.textContent = '✅  Back online — sending queued messages...';
      banner.className = 'network-banner show online-banner';
      flushOfflineQueue();
      setTimeout(() => banner.classList.remove('show'), 3000);
    }
  }

  window.addEventListener('online', setStatus);
  window.addEventListener('offline', setStatus);
  if (!navigator.onLine) setStatus();
}

async function flushOfflineQueue() {
  if (offlineQueue.length === 0) return;
  const toSend = [...offlineQueue];
  offlineQueue = [];
  localStorage.setItem('smcs_offline_queue', '[]');
  for (const msg of toSend) {
    try {
      await apiFetch('/api/messages', { method:'POST', body: JSON.stringify(msg) });
    } catch (e) {
      offlineQueue.push(msg);
    }
  }
  localStorage.setItem('smcs_offline_queue', JSON.stringify(offlineQueue));
  if (toSend.length > 0) showToast('✅ Queued Messages Sent', `${toSend.length} message(s) delivered`, 'success');
}

async function sendMessage(to, text, type = 'general') {
  const msg = { to, text, type, offline: !isOnline };
  if (!isOnline) {
    offlineQueue.push(msg);
    localStorage.setItem('smcs_offline_queue', JSON.stringify(offlineQueue));
    showToast('📦 Queued', 'Message saved — will send when online', 'warning');
    return { ...msg, id: Date.now().toString(), from: currentUser?.id, timestamp: new Date().toISOString(), queued: true };
  }
  return apiFetch('/api/messages', { method:'POST', body: JSON.stringify(msg) });
}

// ─── AUTH GUARD ───
async function requireAuth(allowedRoles = []) {
  if (!getToken()) { window.location.href='/'; return null; }
  const user = await fetchMe();
  if (!user) { clearAuth(); window.location.href='/'; return null; }
  if (allowedRoles.length && !allowedRoles.includes(user.role)) {
    window.location.href='/dashboard';
    return null;
  }
  return user;
}

// ─── SIDEBAR ───
function renderSidebar(user, activePage) {
  const sidebar = document.querySelector('.sidebar');
  if (!sidebar) return;

  const roleNav = {
    soldier: [
      { icon:'🏠', label:'Dashboard', href:'/dashboard', key:'dashboard' },
      { icon:'💬', label:'Messages', href:'/chat', key:'chat' },
      { icon:'🎯', label:'Missions', href:'/missions', key:'missions' },
    ],
    commander: [
      { icon:'🏠', label:'Dashboard', href:'/dashboard', key:'dashboard' },
      { icon:'💬', label:'Messages', href:'/chat', key:'chat' },
      { icon:'🎯', label:'Missions', href:'/missions', key:'missions' },
      { icon:'🚨', label:'SOS Alerts', href:'/dashboard#sos', key:'sos' },
    ],
    family: [
      { icon:'🏠', label:'Home', href:'/dashboard', key:'dashboard' },
      { icon:'💬', label:'Messages', href:'/chat', key:'chat' },
    ],
    admin: [
      { icon:'🏠', label:'Dashboard', href:'/dashboard', key:'dashboard' },
      { icon:'💬', label:'Messages', href:'/chat', key:'chat' },
      { icon:'🎯', label:'Missions', href:'/missions', key:'missions' },
      { icon:'⚙️', label:'Admin Panel', href:'/admin', key:'admin' },
    ],
  };

  const items = roleNav[user.role] || roleNav.soldier;
  const avatarColor = { soldier:'', commander:'commander', family:'family', admin:'brown' }[user.role] || '';

  sidebar.innerHTML = `
    <div class="sidebar-logo">
      <h1>SM<span>CS</span></h1>
      <p>Secure Military Comms</p>
    </div>
    <div class="sidebar-user">
      <div class="user-avatar avatar ${avatarColor}">${user.avatar || user.name[0]}</div>
      <div class="user-info">
        <div class="user-name">${user.name}</div>
        <div class="user-role">${user.role} ${user.unit ? '· '+user.unit : ''}</div>
      </div>
    </div>
    <nav class="sidebar-nav">
      <div class="nav-group">
        <div class="nav-group-label">Navigation</div>
        ${items.map(item => `
          <a href="${item.href}" class="nav-item ${activePage===item.key?'active':''}">
            <span class="nav-icon">${item.icon}</span>
            <span>${item.label}</span>
            ${item.key==='chat' ? '<span class="nav-badge" id="chat-badge" style="display:none">0</span>' : ''}
            ${item.key==='sos' ? '<span class="nav-badge" id="sos-badge" style="display:none">!</span>' : ''}
          </a>
        `).join('')}
      </div>
    </nav>
    <div class="sidebar-footer">
      <button class="nav-item" onclick="logout()" style="color:rgba(255,200,200,0.7)">
        <span class="nav-icon">🚪</span> Logout
      </button>
      <div style="padding:8px 12px;font-size:0.72rem;color:rgba(255,255,255,0.2)">
        <span class="online-dot" id="conn-dot"></span> Connected
      </div>
    </div>
  `;
}

function updateBadge(key, count) {
  const el = document.getElementById(`${key}-badge`);
  if (!el) return;
  unreadCounts[key] = (unreadCounts[key] || 0) + count;
  el.textContent = unreadCounts[key];
  el.style.display = unreadCounts[key] > 0 ? 'inline-flex' : 'none';
}

function logout() {
  clearAuth();
  if (socket) socket.disconnect();
  window.location.href = '/';
}

// ─── TOAST ───
function showToast(title, msg, type = 'info', duration = 4000) {
  let container = document.querySelector('.toast-container');
  if (!container) { container = document.createElement('div'); container.className='toast-container'; document.body.appendChild(container); }
  const icons = { info:'📨', success:'✅', warning:'⚠️', danger:'🚨' };
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `<span class="toast-icon">${icons[type]||'ℹ️'}</span><div class="toast-body"><div class="toast-title">${title}</div><div class="toast-msg">${msg}</div></div>`;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), duration);
}

// ─── SOS ALERT ───
function showSOSAlert(alert) {
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(192,57,43,0.2);z-index:9999;display:flex;align-items:center;justify-content:center;backdrop-filter:blur(4px)';
  overlay.innerHTML = `
    <div style="background:#fff;border-radius:16px;padding:36px;max-width:420px;width:90%;border:3px solid #c0392b;text-align:center;animation:fadeIn 0.3s">
      <div style="font-size:3rem;margin-bottom:12px"></div>
      <h2 style="color:#c0392b;font-family:'Playfair Display',serif;margin-bottom:8px">SOS ALERT</h2>
      <p style="font-weight:600;margin-bottom:6px">${alert.senderName}</p>
      <p style="color:#666;margin-bottom:4px"> ${alert.location}</p>
      <p style="color:#666;margin-bottom:20px">${alert.message}</p>
      <button onclick="this.closest('[style]').remove()" style="background:#c0392b;color:#fff;border:none;padding:10px 28px;border-radius:8px;cursor:pointer;font-size:0.9rem;font-weight:600">Acknowledge</button>
    </div>`;
  document.body.appendChild(overlay);
}

// ─── HELPBOT ───
const botKnowledge = {
  'how to send message': 'Go to the  Messages section from the sidebar. Select a contact, type your message, and press Send. If you\'re offline, the message will be queued and sent automatically when you reconnect.',
  'offline': 'SMCS has offline support! When you lose internet, messages are saved locally and automatically delivered when your connection returns. Look for the orange banner at the bottom of the screen.',
  'sos': 'Press the  SOS button in the top bar to send an emergency alert. This instantly notifies all commanders with your name and location.',
  'mission': 'Missions are found in the Missions section. Commanders can create and update missions. Soldiers and commanders can both post updates.',
  'family': 'Family members have a dedicated secure portal. They can only see messages — no operational or mission data is shared with them.',
  'password': 'Contact your System Administrator to reset your password. The admin panel allows user management.',
  'login': 'Use your assigned username and password. Default demo credentials: soldier1/password, commander1/password, family1/password.',
  'encryption': 'All messages in SMCS are end-to-end encrypted using AES/RSA. Your communications are secure even over untrusted networks.',
  'roles': 'SMCS has 4 roles: Soldier (messages + missions), Commander (all + create missions + SOS alerts), Family (secure message portal), Admin (full system access).',
  'help': 'I can help with: sending messages, offline mode, SOS alerts, missions, family portal, login, encryption, or roles. What do you need?',
};

function initHelpbot() {
  const btn = document.getElementById('helpbot-btn');
  const panel = document.getElementById('helpbot-panel');
  const input = document.getElementById('helpbot-input');
  const sendBtn = document.getElementById('helpbot-send');
  const msgs = document.getElementById('helpbot-messages');
  const chips = document.querySelectorAll('.chip');
  if (!btn || !panel) return;

  btn.onclick = () => panel.classList.toggle('open');

  function getBotReply(text) {
    const t = text.toLowerCase();
    for (const [key, val] of Object.entries(botKnowledge)) {
      if (t.includes(key) || key.split(' ').some(w => t.includes(w))) return val;
    }
    return "I'm not sure about that. Try asking about: messages, offline mode, SOS, missions, family portal, login, or roles. Or contact your System Administrator.";
  }

  function addMsg(text, who) {
    const div = document.createElement('div');
    div.className = who === 'bot' ? 'bot-msg' : 'user-msg-bot';
    div.textContent = text;
    msgs.appendChild(div);
    msgs.scrollTop = msgs.scrollHeight;
  }

  function sendBot() {
    const text = input.value.trim();
    if (!text) return;
    addMsg(text, 'user');
    input.value = '';
    setTimeout(() => addMsg(getBotReply(text), 'bot'), 500);
  }

  sendBtn.onclick = sendBot;
  input.onkeydown = e => e.key === 'Enter' && sendBot();
  chips.forEach(c => c.onclick = () => { input.value = c.textContent; sendBot(); });
}

// ─── USER NAME HELPER ───
let usersCache = [];
function getUserName(id) {
  const u = usersCache.find(u => u.id === id);
  return u ? u.name : 'Unknown';
}
async function loadUsers() {
  try { usersCache = await apiFetch('/api/users'); } catch {}
}

// ─── INIT ───
document.addEventListener('DOMContentLoaded', () => {
  setupNetworkWatcher();
  initHelpbot();
});
