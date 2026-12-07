
require('dotenv').config();
const isAdmin = (senderJid, isFromMe = false) => {
    // KUNCI UTAMA: Kalo dari HP lu sendiri, anggap Admin
    if (isFromMe) return true; 
    
    if (!senderJid) return false;
    const senderNumber = senderJid.split('@')[0];
    const adminList = (process.env.ADMIN_NUMBERS || "").split(',').map(num => num.trim().replace(/[^0-9]/g, ''));
    return adminList.includes(senderNumber);
};
module.exports = isAdmin;
