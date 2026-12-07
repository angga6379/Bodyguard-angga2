const isAdmin = require('../utils/isAdmin');
const getLaporan = require('../utils/getLaporan');

module.exports = async (sock, m, sender, text) => {
    const from = m.key.remoteJid;
    if (from === getLaporan()) return;
    if (!isAdmin(sender, m.key.fromMe)) return;

    if (text.trim() === '.menu') {
        const menuText = `🤖 *MENU BODYGUARD BOT* 🤖\n_Hanya untuk Admin_\n\n🛡️ *Fitur Keamanan:*\n⚪ .antigrup link\n⚪ .antidesah\n⚪ .antispam\n\n⚙️ *Fitur Sistem:*\n⚪ .cekid\n⚪ .addantiblok\n⚪ .laporangrup [id]\n⚪ .testlaporan\n\n👨‍👩‍👧‍👦 *Manajemen Keluarga (Kebal):*\n⚪ .addkeluarga [nomor]\n⚪ .listkeluarga\n⚪ .delkeluarga [nomor]\n\n🔇 *Zona Aman (Bebas Spam):*\n⚪ .nonblock\n⚪ .aktifblock`;
        // DAK USAH sendPresenceUpdate LAGI, BIAR TETEP KELIATAN OFFLINE + DAK RECONNECT
        await sock.sendMessage(from, { text: menuText }, { quoted: m });
    }
};
    
