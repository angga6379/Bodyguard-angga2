const isAdmin = require('../utils/isAdmin');

module.exports = async (sock, m, sender, text) => {
    const from = m.key.remoteJid;
    if (!isAdmin(sender, m.key.fromMe)) return;

    // --- KONDISI 1: Lu cuma ngetik .cekid doang ---
    if (text.trim() === '.cekid') {
        let tipe = from.endsWith('@g.us') ? "Grup (Chat Ini)" : "Kontak Pribadi";
        let pesan = `🆔 *INFO ID CHAT INI*\n\nTipe: ${tipe}\nID: \`${from}\`\n\n_(Kalau mau ID grup lain, ketik '.cekid link_grup')_`;
        
        await sock.sendPresenceUpdate('available', from);
        await sock.sendMessage(from, { text: pesan }, { quoted: m });
        await sock.sendPresenceUpdate('unavailable', from);
        return;
    }

    // --- KONDISI 2: Lu ngetik .cekid diikutin link grup ---
    if (text.startsWith('.cekid ') && text.includes('chat.whatsapp.com/')) {
        // Ambil kode link-nya aja
        const url = text.split(' ')[1];
        const inviteCode = url.split('chat.whatsapp.com/')[1].split('?')[0]; 

        try {
            // Bot nanya ke server WA siapa pemilik ID grup ini
            const groupInfo = await sock.groupGetInviteInfo(inviteCode);
            
            let pesan = `🆔 *INFO ID GRUP (DARI LINK)*\n\nNama Grup: *${groupInfo.subject}*\nID: \`${groupInfo.id}\`\n\n_Copy ID di atas buat keperluan '.laporangrup'_`;
            
            await sock.sendPresenceUpdate('available', from);
            await sock.sendMessage(from, { text: pesan }, { quoted: m });
            await sock.sendPresenceUpdate('unavailable', from);
        } catch (error) {
            await sock.sendPresenceUpdate('available', from);
            await sock.sendMessage(from, { text: "❌ Gagal mengambil ID dari link. Pastikan link valid atau bot belum join grup tersebut." }, { quoted: m });
            await sock.sendPresenceUpdate('unavailable', from);
        }
        return;
    }
};
