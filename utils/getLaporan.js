const fs = require('fs');
const path = require('path');

const getLaporan = () => {
    const dbPath = path.join(__dirname, '../database/laporangrup.json');
    try {
        const data = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
        return data || null;
    } catch (error) {
        return null;
    }
};
module.exports = getLaporan;
