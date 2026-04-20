# SMCS — Secure Military Communication System

## Setup

```bash
npm install
node server.js
# Open: http://localhost:5000
```

## Demo Accounts
| Role       | Username    | Password |
|------------|-------------|----------|
| Soldier    | soldier1    | password |
| Soldier 2  | soldier2    | password |
| Commander  | commander1  | password |
| Family     | family1     | password |
| Admin      | admin       | password |

## Features
- ✅ Real-time messaging (Socket.IO)
- ✅ Offline message queue (localStorage + auto-flush on reconnect)
- ✅ Commander ↔ Soldier communication
- ✅ Family secure portal
- ✅ Mission management with live updates
- ✅ SOS emergency alerts
- ✅ JWT authentication
- ✅ Role-based access (soldier, commander, family, admin)
- ✅ SMCS Helpbot assistant
- ✅ Network status banner

## File Structure
```
smcs/
├── server.js          ← Express + Socket.IO backend
├── pages/
│   ├── login.html     ← Auth page
│   ├── dashboard.html ← Main dashboard
│   ├── chat.html      ← Messaging
│   ├── missions.html  ← Mission management
│   ├── admin.html     ← Admin panel
│   └── family.html    ← Family portal
└── public/
    ├── css/main.css   ← Shared styles
    └── js/app.js      ← Shared logic (auth, socket, offline, helpbot)
```

## Production Upgrades
- Replace in-memory DB with MySQL
- Add bcrypt key stretching
- Add HTTPS / SSL
- Add rate limiting
- Add message read receipts DB persistence
