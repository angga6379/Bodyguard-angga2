const fs = require('fs');
const path = require('path');

const getStatus = () => {
    const dbPath = path.join(__dirname, '../database/status.json');
    
    // Kalau file status.json belum ada, bot otomatis bikinin
    if (!fs.existsSync(dbPath)) {
        fs.writeFileSync(dbPath, JSON.stringify({ antigrup: true, antidesah: true, antispam: true }, null, 2));
    }
    
    try {
        return JSON.parse(fs.readFileSync(dbPath, 'utf8'));
    } catch (error) {
        return { antigrup: true, antidesah: true, antispam: true };
    }
};

module.exports = getStatus;
