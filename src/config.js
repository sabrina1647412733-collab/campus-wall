const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
if (fs.existsSync(path.join(root, '.env'))) process.loadEnvFile(path.join(root, '.env'));
const database = process.env.DB_NAME || 'campus_wall';
if (!/^[a-zA-Z0-9_]+$/.test(database)) throw new Error('数据库名称只能使用字母、数字和下划线');
module.exports = {
  root, host: process.env.HOST || '127.0.0.1', port: Number(process.env.PORT || 3100),
  db: { host: process.env.DB_HOST || '127.0.0.1', port: Number(process.env.DB_PORT || 3307),
    user: process.env.DB_USER || 'campus_wall_app', password: process.env.DB_PASSWORD || '',
    database, charset: 'utf8mb4', timezone: 'Z', dateStrings: true, connectionLimit: 10,
    decimalNumbers: true, supportBigNumbers: true }
};
