const delay = require('../utils/delay');
const settings = require('../config/settings');
const isAdmin = require('../utils/isAdmin');
const isFamily = require('../utils/isFamily');
const isNonblock = require('../utils/isNonblock');
const getStatus = require('../utils/getStatus'); 
const getLaporan = require('../utils/getLaporan');

const userSpamData = new Map(); 
const userPendingAction = new Map();
const userOtpData = new Map(); 

async function eksekusiHukuman(sock, msg, sender, from, isGroup, alasan) {
    const laporanId = getLaporan();
    try { await sock.sendMessage(from, { delete: msg.key }); } catch (e) {}

    if (isGroup) {
        try { await sock.groupParticipantsUpdate(from, [sender], "remove"); } catch (e) {}
    } else {
        await sock.sendPresenceUpdate('available', from);
        await sock.sendMessage(from, { text: settings.warningText }).catch(() => {});
        await delay(settings.delayTime);
        try { await sock.updateBlockStatus(sender, "block"); } catch (e) {}
    }

    if (laporanId) {
        await sock.sendMessage(laporanId, { 
            text: `🚨 *LAPORAN PELANGGARAN*\n\nNomor: ${sender.split('@')[0]}\nAlasan: ${alasan}\nAksi: ${isGroup ? 'Kick & Hapus' : 'Blokir & Hapus'}` 
        }).catch(() => {});
    }
}

module.exports = async (sock, msg, sender, text) => {
    const from = msg.key.remoteJid;
    const isGroup = from.endsWith('@g.us');

    if (sender.includes('@g.us')) return; 

    if (isNonblock(from)) return;
    if (isAdmin(sender, msg.key.fromMe) || isFamily(sender)) return; 

    const status = getStatus(); 
    const now = Date.now();
    
    let isForwarded = false;
    if (msg.message.extendedTextMessage?.contextInfo?.isForwarded) isForwarded = true;
    if (msg.message.imageMessage?.contextInfo?.isForwarded) isForwarded = true;
    if (msg.message.videoMessage?.contextInfo?.isForwarded) isForwarded = true;
    if (msg.message.documentMessage?.contextInfo?.isForwarded) isForwarded = true;
    if (msg.message.stickerMessage?.contextInfo?.isForwarded) isForwarded = true;
    if (msg.message.audioMessage?.contextInfo?.isForwarded) isForwarded = true;

    const isViewOnce = msg.message.viewOnceMessageV2 || msg.message.viewOnceMessage || false;
    const isMedia = msg.message.imageMessage || msg.message.videoMessage;
    const isDoc = msg.message.documentMessage;
    const isVn = msg.message.audioMessage && msg.message.audioMessage.ptt;
    const isSticker = !!msg.message.stickerMessage;
    const isLink = text.includes("http://") || text.includes("https://");
    
    const isLargeDoc = isDoc && Number(isDoc.fileLength) > (15 * 1024 * 1024);

    const hasAlphaNumeric = /[a-zA-Z0-9]/.test(text);
    const isExcessiveRepeat = /(.)\1{14,}/.test(text);
    const totalDigits = (text.match(/\d/g) || []).length;
    const isNumberSpam = totalDigits > 15; 
    const isVirtex = (text.length > 200) || (text.length > 5 && !hasAlphaNumeric && !text.includes('@g.us')) || isExcessiveRepeat || isNumberSpam;

    const isBankKeyword = /\b(bca|bri|bni|mandiri|bsi|dana|ovo|gopay|shopeepay|linkaja|rekening|norek)\b/i.test(text);
    const hasAccountNumber = /\d{8,}/.test(text);
    const isRekeningSpam = isBankKeyword && hasAccountNumber;

    const isOtpText = /otp|kode verifikasi|verification code|kode rahasia|jangan bagikan|jangan berikan kode/i.test(text);
    const isOfficial = msg.verifiedBizName ? true : false; 

    const isForwardedVirtex = isForwarded && isVirtex;
    const isFakeOtp = isOtpText && !isOfficial;

    if ((isVirtex && status.antispam) || isViewOnce || isLargeDoc || isForwardedVirtex || isFakeOtp || isRekeningSpam) {
        if (!userPendingAction.has(sender)) {
            userPendingAction.set(sender, true);
            
            let alasan = "Virtex / Teks Sampah";
            if (isViewOnce) alasan = "Mengirim View Once";
            if (isLargeDoc) alasan = "Spam Dokumen Besar (>15MB)";
            if (isForwardedVirtex) alasan = "Pesan Forward Virtex";
            if (isFakeOtp) alasan = "Spam OTP Palsu";
            if (isRekeningSpam) alasan = "Spam Rekening / E-Wallet";
            
            await eksekusiHukuman(sock, msg, sender, from, isGroup, alasan);
            userPendingAction.delete(sender);
            await sock.sendPresenceUpdate('unavailable', from);
        }
        return; 
    }

    if (isOtpText && isOfficial) {
        let otpData = userOtpData.get(sender) || { count: 0, lastSeen: now };
        if (now - otpData.lastSeen > settings.spamResetTime) otpData.count = 0;
        otpData.count += 1;
        otpData.lastSeen = now;
        userOtpData.set(sender, otpData);

        if (otpData.count >= 3) {
            try { await sock.sendMessage(from, { delete: msg.key }); } catch (e) {}
            const laporanId = getLaporan();
            if (laporanId) {
                await sock.sendMessage(laporanId, { 
                    text: `🗑️ *AUTO DELETE OTP*\n\nNomor Resmi: ${sender.split('@')[0]}\nAlasan: Spam OTP 3x dalam 3 Menit` 
                }).catch(() => {});
            }
            userOtpData.delete(sender); 
        }
        return; 
    }

    const isCountableActivity = isLink || isMedia || isDoc || isVn || isForwarded || isSticker || text.length > 0; 
    
    if (isCountableActivity && (status.antispam || (isLink && status.antigrup))) {
        let data = userSpamData.get(sender) || { count: 0, lastSeen: now };
        if (now - data.lastSeen > settings.spamResetTime) data.count = 0; 

        data.count += 1;
        data.lastSeen = now;
        userSpamData.set(sender, data);

        if (data.count >= settings.maxSpamCount && !userPendingAction.has(sender)) {
            userPendingAction.set(sender, true);
            
            if (isGroup) {
                await sock.sendPresenceUpdate('available', from);
                await sock.sendMessage(from, { text: settings.warningText }, { quoted: msg });
                await delay(settings.delayTime);
            }
            
            let alasan = "Spam Beruntun";
            if (isLink) alasan = "Spam Link";
            if (isForwarded) alasan = "Spam Pesan Forward";
            if (isSticker) alasan = "Spam Stiker";
            
            await eksekusiHukuman(sock, msg, sender, from, isGroup, alasan);
            userSpamData.delete(sender);
            userPendingAction.delete(sender);
            await sock.sendPresenceUpdate('unavailable', from);
        }
    }
};
