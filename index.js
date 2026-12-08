const { default: makeWASocket, DisconnectReason, fetchLatestWaWebVersion } = require("@whiskeysockets/baileys");
const { Pool } = require('pg');
const pino = require("pino");
const cron = require("node-cron");
const fs = require("fs");
const path = require("path");
const express = require("express");
require("dotenv").config();

const messageHandler = require("./handlers/messageHandler");
const menuCommand = require("./commands/menu");
const cekIdCommand = require("./commands/cekid");
const settingsCommand = require("./commands/settings");
const getLaporan = require("./utils/getLaporan");
const isAdmin = require("./utils/isAdmin");
const isFamily = require("./utils/isFamily");

// ========== WEB PANEL ==========
const app = express();
const PORT = process.env.PORT || 3000;
let botStatus = "OFF";
let pairingCode = "";
let lastLogs = [];
let sockGlobal = null;

function catatLog(data) {
  try {
    lastLogs.unshift(data);
    if (lastLogs.length > 50) lastLogs.pop();
    let logs = [];
    if (fs.existsSync(path.join(__dirname, './database/chat_logs.json'))) {
      logs = JSON.parse(fs.readFileSync(path.join(__dirname, './database/chat_logs.json'), 'utf8'));
    }
    logs.push(data);
    fs.writeFileSync(path.join(__dirname, './database/chat_logs.json'), JSON.stringify(logs, null, 2));
  } catch (e) {}
}

app.get('/', (req, res) => {
  res.send(`
  <!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>Panel Bodyguard Angga</title>
  <style>body{font-family:sans-serif;background:#0f172a;color:white;text-align:center;padding:20px} .card{background:#1e293b;padding:20px;border-radius:15px;max-width:500px;margin:auto} .on{color:#22c55e} .off{color:#ef4444} .code{font-size:40px;letter-spacing:8px;background:#000;padding:15px;border-radius:10px;margin:15px 0} button{background:#22c55e;border:none;padding:12px 20px;border-radius:10px;font-weight:bold;cursor:pointer} a{color:white} .log{text-align:left;background:#000;padding:10px;border-radius:10px;font-size:12px;max-height:250px;overflow:auto;margin-top:15px}</style></head>
  <body><div class="card"><h1>🛡️ BODYGUARD ANGGA</h1><h2>Status: <span class="${botStatus === 'ONLINE' ? 'on' : 'off'}">${botStatus}</span></h2>
  ${pairingCode ? `<p>Scan / Masukkan Kode Ini Di WA:</p><div class="code">${pairingCode}</div><p>WA > Linked Device > Link With Phone Number</p>` : `<p>${botStatus === 'ONLINE' ? 'Bot udah nyambung, siap tempur!' : 'Menunggu koneksi...'}</p>`}
  <button onclick="location.reload()">REFRESH</button> <button onclick="fetch('/restart').then(()=>location.reload())" style="background:#ef4444">RESTART BOT</button>
  <div class="log"><b>LOG TERAKHIR:</b><br>${lastLogs.map(l => `[${l.waktu || ''}] ${l.pengirim || ''} : ${l.pesan || l.tipe || ''}`).join('<br>') || 'Belum ada log'}</div>
  <p style="font-size:12px;opacity:0.6">Node 24 | Baileys | Supabase | Northflank</p></div>
  <script>setTimeout(()=>location.reload(), 15000)</script></body></html>`);
});

app.get('/restart', (req, res) => { console.log("Restart dari panel..."); process.exit(1); });
app.get('/health', (req, res) => res.send('OK'));
app.listen(PORT, () => console.log(`🌐 Panel jalan di port ${PORT}`));

// ========== BOT LOGIC (ASLI KAU) ==========
const userCallData = new Map();
const logFile = path.join(__dirname, './database/chat_logs.json');
let reconnectAttempts = 0;
const MAX_RECONNECT_DELAY = 60000;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

async function useSupabaseAuthState() {
    const tableName = 'whatsapp_sessions';
    const botId = 'bodyguard-angga-bot';
    await pool.query(`CREATE TABLE IF NOT EXISTS ${tableName} (bot_id TEXT NOT NULL, key TEXT NOT NULL, value JSONB, PRIMARY KEY (bot_id, key));`);
    const readData = async (key) => {
        const res = await pool.query('SELECT value FROM whatsapp_sessions WHERE bot_id = $1 AND key = $2', [botId, key]);
        return res.rows.length > 0 ? res.rows[0].value : null;
    };
    const writeData = async (data, key) => {
        if (key) {
            await pool.query('INSERT INTO whatsapp_sessions (bot_id, key, value) VALUES ($1, $2, $3) ON CONFLICT (bot_id, key) DO UPDATE SET value = $3', [botId, key, JSON.stringify(data)]);
        } else {
            for (const [k, v] of Object.entries(data)) {
                await pool.query('INSERT INTO whatsapp_sessions (bot_id, key, value) VALUES ($1, $2, $3) ON CONFLICT (bot_id, key) DO UPDATE SET value = $3', [botId, k, JSON.stringify(v)]);
            }
        }
    };
    const removeData = async (key) => { await pool.query('DELETE FROM whatsapp_sessions WHERE bot_id = $1 AND key = $2', [botId, key]); };
    const creds = (await readData('creds')) || {};
    const state = { creds, keys: {
        get: async (type, ids) => { const data = {}; for (const id of ids) { const value = await readData(`${type}-${id}`); if (value) data[id] = value; } return data; },
        set: async (data) => { for (const category in data) { for (const id in data[category]) { const value = data[category][id]; const key = `${category}-${id}`; if (value) await writeData(value, key); else await removeData(key); } } }
    }};
    const saveCreds = async () => { await writeData(creds, 'creds'); };
    return { state, saveCreds };
}

async function startBot() {
    if (reconnectAttempts > 0) {
        const delayMs = Math.min(2000 * Math.pow(2, reconnectAttempts), MAX_RECONNECT_DELAY);
        await new Promise(resolve => setTimeout(resolve, delayMs));
    }
    try { await pool.query('SELECT 1'); console.log("✅ Terhubung ke Supabase PostgreSQL!"); }
    catch (err) { console.log("❌ Gagal konek ke Supabase:", err.message); setTimeout(() => startBot(), 5000); return; }

    const { version } = await fetchLatestWaWebVersion();
    const { state, saveCreds } = await useSupabaseAuthState();
    const sock = makeWASocket({
        logger: pino({ level: "silent" }), printQRInTerminal: false, auth: state, version: version,
        browser: ["Mac OS", "Chrome", "120.0.6099.144"], connectTimeoutMs: 60000, defaultQueryTimeoutMs: 60000, markOnlineOnConnect: false
    });
    sockGlobal = sock;

    if (!sock.authState.creds.registered) {
        sock.ev.on("connection.update", async (update) => {
            if (update.connection === "connecting") {
                setTimeout(async () => {
                    let phoneNumber = process.env.PHONE_NUMBER;
                    if (!phoneNumber) return;
                    phoneNumber = phoneNumber.replace(/[^0-9]/g, '');
                    if (phoneNumber.startsWith('0')) phoneNumber = '62' + phoneNumber.slice(1);
                    try { const code = await sock.requestPairingCode(phoneNumber); pairingCode = code; console.log(`\n⚠️ KODE PAIRING LU: ${code}\n`); } catch (err) {}
                }, 5000);
            }
        });
    }

    sock.ev.on("creds.update", saveCreds);
    sock.ev.on("connection.update", async (update) => {
        const { connection, lastDisconnect } = update;
        if (connection === "open") { console.log("✅ Bot Bodyguard Angga Siap Tempur!"); botStatus = "ONLINE"; pairingCode = ""; reconnectAttempts = 0; sock.sendPresenceUpdate("unavailable"); }
        if (connection === "close") {
            botStatus = "OFF";
            const statusCode = lastDisconnect.error?.output?.statusCode;
            console.log(`[KONEKSI] Terputus. Status: ${statusCode || 'Unknown'}`);
            if (statusCode === DisconnectReason.loggedOut) { await pool.query('DELETE FROM whatsapp_sessions WHERE bot_id = $1', ['bodyguard-angga-bot']); reconnectAttempts = 0; setTimeout(() => startBot(), 3000); }
            else if (statusCode === 440) { reconnectAttempts++; startBot(); }
            else if (statusCode === 515) { setTimeout(() => startBot(), 3000); }
            else { reconnectAttempts++; startBot(); }
        }
    });

    sock.ev.on('call', async (call) => {
        const sender = call.from;
        if (isAdmin(sender, false) || isFamily(sender)) return;
        if (call.status === 'offer') {
            catatLog({ waktu: new Date().toISOString(), pengirim: sender, tipe: "Panggilan Masuk" });
            const now = Date.now();
            let data = userCallData.get(sender) || { count: 0, lastSeen: now };
            if (now - data.lastSeen > (3 * 60 * 1000)) data.count = 0;
            data.count += 1; data.lastSeen = now; userCallData.set(sender, data);
            if (data.count >= 3) {
                try {
                    await sock.updateBlockStatus(sender, "block");
                    const laporanId = getLaporan();
                    if (laporanId) { await sock.sendMessage(laporanId, { text: `🚨 *LAPORAN TELPON*\n\nNomor: ${sender.split('@')[0]}\nAksi: Diblokir otomatis (Spam Telpon 3x)` }).catch(() => {}); }
                } catch (e) {}
                userCallData.delete(sender);
            } else { try { await sock.rejectCall(call.id, call.from); } catch (e) {} }
        }
    });

    cron.schedule("0 0 * * *", async () => {
        const laporanId = getLaporan(); let jumlahHapus = 0;
        try { if (fs.existsSync(logFile)) { let logs = JSON.parse(fs.readFileSync(logFile, 'utf8')); jumlahHapus = logs.length; fs.writeFileSync(logFile, '[]'); } } catch (e) {}
        if (laporanId) { await sock.sendMessage(laporanId, { text: `🧹 *LAPORAN SISTEM* 🧹\n\nBerhasil menghapus *${jumlahHapus} riwayat* chat & telpon dari database panel pada 00:00.` }).catch(() => {}); }
    });

    sock.ev.on("messages.upsert", async (m) => {
        const msg = m.messages[0]; if (!msg.message) return;
        const sender = msg.key.participant || msg.key.remoteJid;
        const text = msg.message.conversation || msg.message.extendedTextMessage?.text || msg.message.imageMessage?.caption || msg.message.videoMessage?.caption || msg.message.documentMessage?.caption || "";
        if (msg.key.fromMe && !text.startsWith('.')) return;
        if (text) catatLog({ waktu: new Date().toISOString(), pengirim: sender, pesan: text });
        await messageHandler(sock, msg, sender, text);
        await menuCommand(sock, msg, sender, text);
        await cekIdCommand(sock, msg, sender, text);
        await settingsCommand(sock, msg, sender, text);
    });
}

startBot();
