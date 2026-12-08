const { default: makeWASocket, DisconnectReason, Browsers, fetchLatestWaWebVersion } = require("@whiskeysockets/baileys");
const { Pool } = require('pg');
const pino = require("pino");
const cron = require("node-cron");
const fs = require("fs");
const path = require("path");
require("dotenv").config();

const messageHandler = require("./handlers/messageHandler");
const menuCommand = require("./commands/menu");
const cekIdCommand = require("./commands/cekid");
const settingsCommand = require("./commands/settings");
const getLaporan = require("./utils/getLaporan");
const isAdmin = require("./utils/isAdmin");
const isFamily = require("./utils/isFamily");

const userCallData = new Map();
const logFile = path.join(__dirname, './database/chat_logs.json');

let reconnectAttempts = 0;
const MAX_RECONNECT_DELAY = 60000;

// --- KONEKSI KE SUPABASE (POSTGRESQL) ---
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

// --- FUNGSI UNTUK AUTH STATE DI SUPABASE ---
async function useSupabaseAuthState() {
    const tableName = 'whatsapp_sessions';
    const botId = 'bodyguard-angga-bot';

    await pool.query(`
        CREATE TABLE IF NOT EXISTS ${tableName} (
            bot_id TEXT NOT NULL,
            key TEXT NOT NULL,
            value JSONB,
            PRIMARY KEY (bot_id, key)
        );
    `);

    const readData = async (key) => {
        const res = await pool.query('SELECT value FROM whatsapp_sessions WHERE bot_id = $1 AND key = $2', [botId, key]);
        if (res.rows.length > 0) return res.rows[0].value;
        return null;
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

    const removeData = async (key) => {
        await pool.query('DELETE FROM whatsapp_sessions WHERE bot_id = $1 AND key = $2', [botId, key]);
    };

    const creds = (await readData('creds')) || {};
    const state = {
        creds,
        keys: {
            get: async (type, ids) => {
                const data = {};
                for (const id of ids) {
                    const value = await readData(`${type}-${id}`);
                    if (value) data[id] = value;
                }
                return data;
            },
            set: async (data) => {
                for (const category in data) {
                    for (const id in data[category]) {
                        const value = data[category][id];
                        const key = `${category}-${id}`;
                        if (value) await writeData(value, key);
                        else await removeData(key);
                    }
                }
            }
        }
    };

    const saveCreds = async () => {
        await writeData(creds, 'creds');
    };

    return { state, saveCreds };
}

async function startBot() {
    if (reconnectAttempts > 0) {
        const delayMs = Math.min(2000 * Math.pow(2, reconnectAttempts), MAX_RECONNECT_DELAY);
        await new Promise(resolve => setTimeout(resolve, delayMs));
    }

    try {
        await pool.query('SELECT 1'); 
        console.log("✅ Terhubung ke Supabase PostgreSQL!");
    } catch (err) {
        console.log("❌ Gagal konek ke Supabase:", err.message);
        setTimeout(() => startBot(), 5000);
        return;
    }

    const { version } = await fetchLatestWaWebVersion();
    const { state, saveCreds } = await useSupabaseAuthState();
    
    const sock = makeWASocket({
        logger: pino({ level: "silent" }), 
        printQRInTerminal: false, 
        auth: state,
        version: version,
        browser: ["Mac OS", "Chrome", "120.0.6099.144"], 
        connectTimeoutMs: 60000,
        defaultQueryTimeoutMs: 60000,
        markOnlineOnConnect: false 
    });

    if (!sock.authState.creds.registered) {
        sock.ev.on("connection.update", async (update) => {
            const { connection } = update;
            if (connection === "connecting") {
                setTimeout(async () => {
                    let phoneNumber = process.env.PHONE_NUMBER;
                    if (!phoneNumber) return;
                    phoneNumber = phoneNumber.replace(/[^0-9]/g, '');
                    if (phoneNumber.startsWith('0')) phoneNumber = '62' + phoneNumber.slice(1);
                    try {
                        const code = await sock.requestPairingCode(phoneNumber);
                        console.log(`\n⚠️ KODE PAIRING LU: ${code}\n`);
                    } catch (err) {}
                }, 5000); 
            }
        });
    }

    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("connection.update", async (update) => {
        const { connection, lastDisconnect } = update;
        
        if (connection === "open") {
            console.log("✅ Bot Bodyguard Angga Siap Tempur!");
            reconnectAttempts = 0; 
            sock.sendPresenceUpdate("unavailable"); 
        }
        
        if (connection === "close") {
            const statusCode = lastDisconnect.error?.output?.statusCode;
            console.log(`[KONEKSI] Terputus. Status: ${statusCode || 'Unknown'}`);

            if (statusCode === DisconnectReason.loggedOut) {
                await pool.query('DELETE FROM whatsapp_sessions WHERE bot_id = $1', ['bodyguard-angga-bot']);
                reconnectAttempts = 0;
                setTimeout(() => startBot(), 3000);
            } 
            else if (statusCode === 440) {
                console.log("⚠️ Sesi bentrok (440)! Pastikan tidak ada bot lain.");
                reconnectAttempts++;
                startBot(); 
            }
            else if (statusCode === 515) {
                setTimeout(() => startBot(), 3000);
            }
            else {
                reconnectAttempts++;
                startBot(); 
            }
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
            data.count += 1;
            data.lastSeen = now;
            userCallData.set(sender, data);

            if (data.count >= 3) {
                try {
                    await sock.updateBlockStatus(sender, "block");
                    const laporanId = getLaporan();
                    if (laporanId) {
                        await sock.sendMessage(laporanId, { 
                            text: `🚨 *LAPORAN TELPON*\n\nNomor: ${sender.split('@')[0]}\nAksi: Diblokir otomatis (Spam Telpon 3x)` 
                        }).catch(() => {});
                    }
                } catch (e) {}
                userCallData.delete(sender);
            } else {
                try { await sock.rejectCall(call.id, call.from); } catch (e) {}
            }
        }
    });

    cron.schedule("0 0 * * *", async () => {
        const laporanId = getLaporan();
        let jumlahHapus = 0;
        try {
            if (fs.existsSync(logFile)) {
                let logs = JSON.parse(fs.readFileSync(logFile, 'utf8'));
                jumlahHapus = logs.length;
                fs.writeFileSync(logFile, '[]'); 
            }
        } catch (e) {}
        if (laporanId) {
            await sock.sendMessage(laporanId, { 
                text: `🧹 *LAPORAN SISTEM* 🧹\n\nBerhasil menghapus *${jumlahHapus} riwayat* chat & telpon dari database panel pada 00:00.` 
            }).catch(() => {});
        }
    });

    sock.ev.on("messages.upsert", async (m) => {
        const msg = m.messages[0];
        if (!msg.message) return;

        const sender = msg.key.participant || msg.key.remoteJid;
        
        const text = msg.message.conversation || 
                     msg.message.extendedTextMessage?.text || 
                     msg.message.imageMessage?.caption || 
                     msg.message.videoMessage?.caption || 
                     msg.message.documentMessage?.caption || "";

        if (msg.key.fromMe && !text.startsWith('.')) return; 
        if (text) catatLog({ waktu: new Date().toISOString(), pengirim: sender, pesan: text });

        await messageHandler(sock, msg, sender, text);
        await menuCommand(sock, msg, sender, text);
        await cekIdCommand(sock, msg, sender, text);
        await settingsCommand(sock, msg, sender, text);
    });
}

startBot(); (msg.key.fromMe && !text.startsWith('.')) return; 
        if (text) catatLog({ waktu: new Date().toISOString(), pengirim: sender, pesan: text });

        await messageHandler(sock, msg, sender, text);
        await menuCommand(sock, msg, sender, text);
        await cekIdCommand(sock, msg, sender, text);
        await settingsCommand(sock, msg, sender, text);
    });
}

startBot();
