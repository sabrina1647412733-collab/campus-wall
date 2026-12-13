const fs = require('node:fs');
const path = require('node:path');
const { Database } = require('../src/db');
const { seed } = require('./seed');
async function initialize(db, withSeed = true) {
  const source = fs.readFileSync(path.join(__dirname, '../database/schema.sql'), 'utf8');
  for (const sql of source.split(';').map(s => s.trim()).filter(Boolean)) await db.query(sql);
  if (withSeed && !(await db.one('SELECT COUNT(*) count FROM users')).count) await seed(db);
}
if (require.main === module) {
  const db = new Database();
  initialize(db).then(() => console.log('MySQL 表结构与演示数据已就绪。')).catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => db.close());
}
module.exports = { initialize };
