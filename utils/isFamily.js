const fs = require('fs');
const path = require('path');

const isFamily = (senderJid) => {
    if (!senderJid) return false;
    const senderNumber = senderJid.split('@')[0];
    const dbPath = path.join(__dirname, '../database/family.json');
    
    try {
        const data = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
        return data.includes(senderNumber);
    } catch (error) {
        return false;
    }
};
module.exports = isFamily;
