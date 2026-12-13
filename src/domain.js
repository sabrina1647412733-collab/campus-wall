const crypto = require('node:crypto');
const { promisify } = require('node:util');
const scrypt = promisify(crypto.scrypt);
class AppError extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
function ensure(condition, message, status = 400) { if (!condition) throw new AppError(message, status); }
function id() { return crypto.randomUUID(); }
function digest(value) { return crypto.createHash('sha256').update(value).digest('hex'); }
async function passwordHash(value) {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = await scrypt(value, salt, 64);
  return 'scrypt:' + salt + ':' + key.toString('hex');
}
async function passwordMatches(value, stored) {
  const [, salt, expected] = stored.split(':');
  if (!salt || !expected) return false;
  const actual = await scrypt(value, salt, 64);
  const bytes = Buffer.from(expected, 'hex');
  return bytes.length === actual.length && crypto.timingSafeEqual(bytes, actual);
}
function text(value, name, max = 2000, min = 1) {
  ensure(typeof value === 'string', name + '格式不正确');
  const clean = value.trim();
  ensure(clean.length >= min && clean.length <= max, name + '应为 ' + min + '～' + max + ' 个字符');
  return clean;
}
function json(value, fallback = []) { if (value == null) return fallback; return typeof value === 'string' ? JSON.parse(value) : value; }
function utc(value) { return value ? new Date(String(value).replace(' ', 'T') + (String(value).endsWith('Z') ? '' : 'Z')) : null; }
function date(value = new Date()) { return value.toISOString().slice(0, 23).replace('T', ' '); }
function page(query = {}) {
  const number = Math.max(1, Math.min(100000, Math.floor(Number(query.page) || 1)));
  const size = Math.max(1, Math.min(40, Math.floor(Number(query.pageSize) || 12)));
  return { page: number, pageSize: size, offset: (number - 1) * size };
}
class Money {
  constructor(cents) { ensure(Number.isSafeInteger(cents) && cents > 0 && cents <= 100000000, '金额必须是有效的正整数分'); this.cents = cents; }
}
class Order {
  constructor(row) { Object.assign(this, row); }
  requireState(...states) { ensure(states.includes(this.status), '当前订单状态不允许此操作', 409); }
  requireBuyer(user) { ensure(this.buyer_id === user.id, '只有买家可以操作', 403); }
  requireSeller(user) { ensure(this.seller_id === user.id, '只有卖家可以操作', 403); }
}
module.exports = { AppError, ensure, id, digest, passwordHash, passwordMatches, text, json, utc, date, page, Money, Order };
