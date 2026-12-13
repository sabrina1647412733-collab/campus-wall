const mysql = require('mysql2/promise');
const config = require('./config');
class Database {
  constructor(executor) {
    this.executor = executor || mysql.createPool(config.db);
    if (!executor) this.executor.on('connection', conn => conn.query("SET time_zone = '+00:00'"));
  }
  async query(sql, args = []) { const [rows] = await this.executor.execute(sql, args); return rows; }
  async one(sql, args = []) { return (await this.query(sql, args))[0] || null; }
  async transaction(fn) {
    const conn = await this.executor.getConnection();
    try {
      await conn.query("SET time_zone = '+00:00'");
      await conn.beginTransaction();
      const value = await fn(new Database(conn));
      await conn.commit();
      return value;
    } catch (error) { await conn.rollback(); throw error; }
    finally { conn.release(); }
  }
  close() { return this.executor.end(); }
}
module.exports = { Database };
