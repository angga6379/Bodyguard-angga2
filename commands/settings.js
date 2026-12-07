const isAdmin = require('../utils/isAdmin');
const isNonblock = require('../utils/isNonblock'); 
const getStatus = require('../utils/getStatus');
const fs = require('fs');
const path = require('path');
const getLaporan = require('../utils/getLaporan');

let globalAntiblok = false; 

const ensureDb = (fileName, defaultContent) => {
    const dbPath = path.join(__dirname, `../database/${fileName}`);
    if (!fs.existsSync(dbPath)) fs.writeFileSync(dbPath, defaultContent);
    return dbPath;
};

module.exports = async (sock, m, sender, text) => {
    const from = m.key.remoteJid;
    const isGroup = from.endsWith('@g.us');
    const cmd = text.trim(); 

    if (!isAdmin(sender, m.key.fromMe)) return;

    const statusDb = ensureDb('status.json', JSON.stringify({ antigrup: true, antidesah: true, antispam: true }, null, 2));

    if (cmd === '.antigrup link') {
        let status = getStatus();
        status.antigrup = !status.antigrup;
        fs.writeFileSync(statusDb, JSON.stringify(status, null, 2));
        return sock.sendMessage(from, { text: `🛡️ *ANTI LINK*: *${status.antigrup ? 'AKTIF ✅' : 'MATI ❌'}*` }, { quoted: m });
    }
    
    if (cmd === '.antidesah') {
        let status = getStatus();
        status.antidesah = !status.antidesah;
        fs.writeFileSync(statusDb, JSON.stringify(status, null, 2));
        return sock.sendMessage(from, { text: `🛡️ *ANTI DESAH*: *${status.antidesah ? 'AKTIF ✅' : 'MATI ❌'}*` }, { quoted: m });
    }

    if (cmd === '.antispam') {
        let status = getStatus();
        status.antispam = !status.antispam;
        fs.writeFileSync(statusDb, JSON.stringify(status, null, 2));
        return sock.sendMessage(from, { text: `🛡️ *ANTI SPAM*: *${status.antispam ? 'AKTIF ✅' : 'MATI ❌'}*` }, { quoted: m });
    }

    if (cmd === '.nonblock') {
        const dbPath = ensureDb('nonblock.json', '[]');
        let data = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
        if (!data.includes(from)) {
            data.push(from);
            fs.writeFileSync(dbPath, JSON.stringify(data, null, 2));
            return sock.sendMessage(from, { text: "🛡️ *NONBLOCK AKTIF*\n\nChat ini sekarang *KEBAL*. Ketik `.aktifblock` untuk mematikan." }, { quoted: m });
        }
    }

    if (cmd === '.aktifblock') {
        const dbPath = ensureDb('nonblock.json', '[]');
        let data = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
        if (data.includes(from)) {
            data = data.filter(id => id !== from); 
            fs.writeFileSync(dbPath, JSON.stringify(data, null, 2));
            return sock.sendMessage(from, { text: "⚔️ *AKTIFBLOCK AKTIF*\n\nBot kembali galak di chat ini." }, { quoted: m });
        }
    }

    if (cmd.startsWith('.addkeluarga')) {
        const args = text.split(' ')[1];
        if (!args) return sock.sendMessage(from, { text: "⚠️ Contoh: `.addkeluarga 628999999`" }, { quoted: m });
        const newFamilyNumber = args.replace(/[^0-9]/g, '');
        const dbPath = ensureDb('family.json', '[]');
        let familyData = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
        
        if (!familyData.includes(newFamilyNumber)) {
            familyData.push(newFamilyNumber);
            fs.writeFileSync(dbPath, JSON.stringify(familyData, null, 2));
            return sock.sendMessage(from, { text: `✅ Nomor *${newFamilyNumber}* masuk daftar Keluarga.` }, { quoted: m });
        } else {
            return sock.sendMessage(from, { text: `ℹ️ Nomor udah ada.` }, { quoted: m });
        }
    }

    if (cmd === '.listkeluarga') {
        const dbPath = ensureDb('family.json', '[]');
        let familyData = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
        if (familyData.length === 0) return sock.sendMessage(from, { text: "📭 Daftar keluarga kosong." }, { quoted: m });
        
        let listTeks = "👨‍👩‍👧‍👦 *DAFTAR KELUARGA (KEBAL):*\n\n";
        familyData.forEach((num, index) => { listTeks += `${index + 1}. ${num}\n`; });
        return sock.sendMessage(from, { text: listTeks }, { quoted: m });
    }

    if (cmd.startsWith('.delkeluarga')) {
        const args = text.split(' ')[1];
        if (!args) return sock.sendMessage(from, { text: "⚠️ Contoh: `.delkeluarga 628999999`" }, { quoted: m });
        const targetNumber = args.replace(/[^0-9]/g, '');
        const dbPath = ensureDb('family.json', '[]');
        let familyData = JSON.parse(fs.readFileSync(dbPath, 'utf8'));

        if (familyData.includes(targetNumber)) {
            familyData = familyData.filter(num => num !== targetNumber);
            fs.writeFileSync(dbPath, JSON.stringify(familyData, null, 2));
            return sock.sendMessage(from, { text: `🗑️ Nomor *${targetNumber}* dihapus dari Keluarga.` }, { quoted: m });
        } else {
            return sock.sendMessage(from, { text: `ℹ️ Nomor gak ada di daftar.` }, { quoted: m });
        }
    }

    if (cmd === '.addantiblok') {
        if (isGroup) return sock.sendMessage(from, { text: "❌ *KHUSUS CHAT PRIBADI*" }, { quoted: m });
        globalAntiblok = !globalAntiblok;
        let status = globalAntiblok ? "AKTIF ✅" : "MATI ❌";
        return sock.sendMessage(from, { text: `🛡️ *ANTI BLOKIR*: *${status}*` }, { quoted: m });
    }

    if (cmd.startsWith('.laporangrup')) {
        if (isGroup) return sock.sendMessage(from, { text: "❌ *KHUSUS CHAT PRIBADI*" }, { quoted: m });
        const args = text.split(' ')[1];
        if (!args || !args.endsWith('@g.us')) return sock.sendMessage(from, { text: "⚠️ Gunakan ID grup (berakhiran @g.us)." }, { quoted: m });
        
        const dbPath = ensureDb('laporangrup.json', '""');
        fs.writeFileSync(dbPath, JSON.stringify(args, null, 2));
        return sock.sendMessage(from, { text: `✅ Grup laporan di-set ke:\n\`${args}\`` }, { quoted: m });
    }

    if (cmd.startsWith('.testlapor')) {
        if (isGroup) return sock.sendMessage(from, { text: "❌ *KHUSUS CHAT PRIBADI*" }, { quoted: m });
        const laporanId = getLaporan();
        if (!laporanId) return sock.sendMessage(from, { text: "⚠️ Lu belum nge-set grup laporan!" }, { quoted: m });
        
        try {
            await sock.sendMessage(laporanId, { text: `🧪 *TES LAPORAN SISTEM* 🧪\n\nHalo Admin! Fitur laporan berfungsi dengan baik.` });
            return sock.sendMessage(from, { text: "✅ Pesan tes berhasil dikirim ke grup laporan!" }, { quoted: m });
        } catch (error) {
            return sock.sendMessage(from, { text: "❌ Gagal tes. Pastikan bot sudah join grup laporan." }, { quoted: m });
        }
    }
};

module.exports.getAntiblokStatus = () => globalAntiblok;
