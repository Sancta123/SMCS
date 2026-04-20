const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

const PORT = process.env.PORT || 5500;
const JWT_SECRET = process.env.JWT_SECRET || 'smcs_secret_2024';

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ─── IN-MEMORY DATABASE (replace with MySQL in production) ───
const db = {
  users: [
    { id: 'u1', name: 'Sgt. James Carter', username: 'soldier1', password: bcrypt.hashSync('password', 10), role: 'soldier', unit: 'Alpha Squad', status: 'online', avatar: 'JC' },
    { id: 'u2', name: 'Lt. Sarah Mitchell', username: 'soldier2', password: bcrypt.hashSync('password', 10), role: 'soldier', unit: 'Bravo Squad', status: 'offline', avatar: 'SM' },
    { id: 'u3', name: 'Col. David Harris', username: 'commander1', password: bcrypt.hashSync('password', 10), role: 'commander', unit: 'Command HQ', status: 'online', avatar: 'DH' },
    { id: 'u4', name: 'Emily Carter', username: 'family1', password: bcrypt.hashSync('password', 10), role: 'family', unit: '', status: 'online', avatar: 'EC' },
    { id: 'u5', name: 'Admin', username: 'admin', password: bcrypt.hashSync('password', 10), role: 'admin', unit: 'HQ', status: 'online', avatar: 'AD' },
  ],
  messages: [],
  offlineQueue: [],
  missions: [
    { id: 'm1', title: 'Operation Desert Shield', status: 'active', priority: 'high', location: 'Northern Sector', description: 'Secure the northern perimeter. Report any movement.', createdBy: 'u3', createdAt: new Date(Date.now() - 86400000).toISOString(), updates: [
      { id: 'upd1', text: 'Units deployed at 0600 hours. Perimeter established.', by: 'Col. David Harris', at: new Date(Date.now() - 80000000).toISOString() },
      { id: 'upd2', text: 'Checkpoint Alpha secured. No enemy contact.', by: 'Sgt. James Carter', at: new Date(Date.now() - 40000000).toISOString() },
    ]},
    { id: 'm2', title: 'Supply Route Bravo', status: 'pending', priority: 'medium', location: 'Eastern Corridor', description: 'Escort supply convoy through eastern corridor.', createdBy: 'u3', createdAt: new Date(Date.now() - 3600000).toISOString(), updates: [] },
    { id: 'm3', title: 'Recon Mission Echo', status: 'completed', priority: 'low', location: 'Southern Hills', description: 'Reconnaissance of southern hills completed successfully.', createdBy: 'u3', createdAt: new Date(Date.now() - 172800000).toISOString(), updates: [
      { id: 'upd3', text: 'Mission completed. All units accounted for.', by: 'Col. David Harris', at: new Date(Date.now() - 100000000).toISOString() },
    ]},
  ],
  sosAlerts: [],
};

// Pre-seed some messages
db.messages.push(
  { id: uuidv4(), from: 'u1', to: 'u4', text: 'Hi Emily, everything is fine here. Stay safe back home.', timestamp: new Date(Date.now() - 3600000).toISOString(), read: true, type: 'family' },
  { id: uuidv4(), from: 'u4', to: 'u1', text: 'Miss you James! The kids are asking about you. Come back soon ❤️', timestamp: new Date(Date.now() - 3000000).toISOString(), read: true, type: 'family' },
  { id: uuidv4(), from: 'u3', to: 'u1', text: 'Sgt. Carter, report your position at 1800 hours.', timestamp: new Date(Date.now() - 1800000).toISOString(), read: false, type: 'military' },
);

// Track online sockets
const onlineSockets = {}; // userId -> socketId

// ─── AUTH ROUTES ───
app.post('/api/auth/login', (req, res) => {
  const { username, password } = req.body;
  const user = db.users.find(u => u.username === username);
  if (!user || !bcrypt.compareSync(password, user.password))
    return res.status(401).json({ error: 'Invalid credentials' });
  const token = jwt.sign({ id: user.id, role: user.role }, JWT_SECRET, { expiresIn: '24h' });
  const { password: _, ...safeUser } = user;
  res.json({ token, user: safeUser });
});

app.post('/api/auth/register', (req, res) => {
  const { name, username, password, role, unit } = req.body;
  if (db.users.find(u => u.username === username))
    return res.status(400).json({ error: 'Username already exists' });
  const newUser = {
    id: uuidv4(), name, username,
    password: bcrypt.hashSync(password, 10),
    role: role || 'soldier', unit: unit || '',
    status: 'offline', avatar: name.split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase()
  };
  db.users.push(newUser);
  const { password: _, ...safeUser } = newUser;
  res.json({ user: safeUser });
});

// ─── MIDDLEWARE ───
function auth(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch { res.status(401).json({ error: 'Invalid token' }); }
}

// ─── USER ROUTES ───
app.get('/api/users', auth, (req, res) => {
  const users = db.users.filter(u => u.id !== req.user.id).map(({ password, ...u }) => u);
  res.json(users);
});

app.get('/api/users/me', auth, (req, res) => {
  const user = db.users.find(u => u.id === req.user.id);
  if (!user) return res.status(404).json({ error: 'Not found' });
  const { password, ...safe } = user;
  res.json(safe);
});

// ─── MESSAGE ROUTES ───
app.get('/api/messages/:partnerId', auth, (req, res) => {
  const { partnerId } = req.params;
  const msgs = db.messages.filter(m =>
    (m.from === req.user.id && m.to === partnerId) ||
    (m.from === partnerId && m.to === req.user.id)
  ).sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
  res.json(msgs);
});

app.post('/api/messages', auth, (req, res) => {
  const { to, text, offline } = req.body;
  const msg = {
    id: uuidv4(), from: req.user.id, to, text,
    timestamp: new Date().toISOString(), read: false,
    type: req.body.type || 'general', offline: !!offline
  };
  db.messages.push(msg);

  // Try to deliver in real-time
  const recipientSocket = onlineSockets[to];
  if (recipientSocket) {
    io.to(recipientSocket).emit('new_message', msg);
  } else {
    db.offlineQueue.push(msg);
  }
  res.json(msg);
});

// Flush offline queue for a user
app.post('/api/messages/flush', auth, (req, res) => {
  const pending = db.offlineQueue.filter(m => m.to === req.user.id);
  db.offlineQueue = db.offlineQueue.filter(m => m.to !== req.user.id);
  res.json({ flushed: pending.length, messages: pending });
});

// ─── MISSION ROUTES ───
app.get('/api/missions', auth, (req, res) => {
  res.json(db.missions);
});

app.post('/api/missions', auth, (req, res) => {
  if (req.user.role !== 'commander' && req.user.role !== 'admin')
    return res.status(403).json({ error: 'Only commanders can create missions' });
  const mission = {
    id: uuidv4(),
    title: req.body.title,
    status: req.body.status || 'pending',
    priority: req.body.priority || 'medium',
    location: req.body.location || '',
    description: req.body.description || '',
    createdBy: req.user.id,
    createdAt: new Date().toISOString(),
    updates: []
  };
  db.missions.unshift(mission);
  io.emit('mission_update', { type: 'new_mission', mission });
  res.json(mission);
});

app.post('/api/missions/:id/update', auth, (req, res) => {
  const mission = db.missions.find(m => m.id === req.params.id);
  if (!mission) return res.status(404).json({ error: 'Mission not found' });
  const sender = db.users.find(u => u.id === req.user.id);
  const update = {
    id: uuidv4(), text: req.body.text,
    by: sender?.name || 'Unknown',
    at: new Date().toISOString()
  };
  if (req.body.status) mission.status = req.body.status;
  mission.updates.push(update);
  io.emit('mission_update', { type: 'mission_updated', mission });
  res.json(mission);
});

// ─── SOS ROUTES ───
app.post('/api/sos', auth, (req, res) => {
  const sender = db.users.find(u => u.id === req.user.id);
  const alert = {
    id: uuidv4(), from: req.user.id, senderName: sender?.name,
    location: req.body.location || 'Unknown', message: req.body.message || 'EMERGENCY SOS',
    timestamp: new Date().toISOString(), resolved: false
  };
  db.sosAlerts.unshift(alert);
  io.emit('sos_alert', alert);
  res.json(alert);
});

app.get('/api/sos', auth, (req, res) => {
  res.json(db.sosAlerts);
});

app.patch('/api/sos/:id/resolve', auth, (req, res) => {
  const alert = db.sosAlerts.find(a => a.id === req.params.id);
  if (alert) alert.resolved = true;
  io.emit('sos_resolved', { id: req.params.id });
  res.json(alert);
});

// ─── PAGE ROUTES ───
const pages = ['login','register','dashboard','chat','missions','admin','family'];
pages.forEach(p => {
  app.get(`/${p === 'login' ? '' : p}`, (req, res) => {
    res.sendFile(path.join(__dirname, 'pages', `${p === 'login' ? 'login' : p}.html`));
  });
});
app.get('/login', (req, res) => res.sendFile(path.join(__dirname, 'pages', 'login.html')));

// ─── SOCKET.IO ───
io.on('connection', (socket) => {
  socket.on('auth', (userId) => {
    onlineSockets[userId] = socket.id;
    const user = db.users.find(u => u.id === userId);
    if (user) user.status = 'online';
    io.emit('user_status', { userId, status: 'online' });

    // Flush offline queue
    const pending = db.offlineQueue.filter(m => m.to === userId);
    if (pending.length > 0) {
      pending.forEach(m => socket.emit('new_message', m));
      db.offlineQueue = db.offlineQueue.filter(m => m.to !== userId);
    }
  });

  socket.on('typing', ({ to, from }) => {
    const s = onlineSockets[to];
    if (s) io.to(s).emit('typing', { from });
  });

  socket.on('stop_typing', ({ to }) => {
    const s = onlineSockets[to];
    if (s) io.to(s).emit('stop_typing');
  });

  socket.on('disconnect', () => {
    const userId = Object.keys(onlineSockets).find(k => onlineSockets[k] === socket.id);
    if (userId) {
      delete onlineSockets[userId];
      const user = db.users.find(u => u.id === userId);
      if (user) user.status = 'offline';
      io.emit('user_status', { userId, status: 'offline' });
    }
  });
});

server.listen(PORT, () => console.log(`SMCS running → http://localhost:${PORT}`));
