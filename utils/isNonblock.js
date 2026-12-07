const fs = require('fs');
const path = require('path');

const dbPath = path.join(__dirname, '../database/nonblock.json');

function normalizeNumber(value) {
    return String(value || '')
        .split('@')[0]
        .replace(/\D/g, '');
}

const isNonblock = (jid) => {
    if (!jid) return false;

    if (!fs.existsSync(dbPath)) {
        fs.writeFileSync(dbPath, '[]');
    }

    try {
        const data = JSON.parse(fs.readFileSync(dbPath, 'utf8'));

        if (!Array.isArray(data)) return false;

        const target = String(jid).trim().toLowerCase();
        const targetNumber = normalizeNumber(target);

        return data.some(item => {
            const saved = String(item).trim().toLowerCase();

            // Cocokkan JID grup atau JID kontak secara langsung
            if (saved === target) return true;

            // Nomor polos di database cocok dengan nomor pengirim
            if (!saved.includes('@')) {
                const savedNumber = normalizeNumber(saved);

                return savedNumber !== '' &&
                    savedNumber === targetNumber;
            }

            return false;
        });

    } catch (error) {
        console.error('[NONBLOCK ERROR]', error);
        return false;
    }
};

module.exports = isNonblock;
