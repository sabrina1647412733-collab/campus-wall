const { id, ensure, json } = require('./domain');
class Repository {
  constructor(db) { this.db = db; }
  async audit(actor, action, type, target, detail = {}) {
    await this.db.query('INSERT INTO audit_logs (id,actor_id,action,target_type,target_id,detail) VALUES (?,?,?,?,?,?)',
      [id(), actor || null, action, type, target, JSON.stringify(detail)]);
  }
  async notify(user, kind, title, content, type = null, target = null) {
    await this.db.query('INSERT INTO notifications (id,user_id,kind,title,content,target_type,target_id) VALUES (?,?,?,?,?,?,?)',
      [id(), user, kind, title, content, type, target]);
  }
  async restrictions(user) {
    return this.db.query('SELECT id,kind,reason,ends_at FROM restrictions WHERE user_id=? AND revoked_at IS NULL AND starts_at<=UTC_TIMESTAMP(3) AND (ends_at IS NULL OR ends_at>UTC_TIMESTAMP(3))', [user]);
  }
  async authorize(user, action = 'interact') {
    ensure(user, '请先登录', 401);
    if (action === 'read') return;
    ensure(user.verified, '请先完成模拟校园认证', 403);
    const active = await this.restrictions(user.id);
    ensure(!active.some(r => r.kind === 'ban'), '账号已封禁，仅可查看记录和申诉', 403);
    if (action === 'interact') ensure(!active.some(r => r.kind === 'mute'), '当前处于禁言期', 403);
    if (action === 'trade') ensure(!active.some(r => r.kind === 'trade'), '当前交易权限受限', 403);
  }
  moderate(user) { ensure(user && ['moderator', 'admin'].includes(user.role), '需要版主或管理员权限', 403); }
  admin(user) { ensure(user && user.role === 'admin', '需要管理员权限', 403); }
  async identity(userId, mode) {
    if (mode === 'anonymous') {
      const a = await this.db.one('SELECT public_id,nickname FROM anonymous_identities WHERE user_id=?', [userId]);
      return { name: a?.nickname || '匿名同学', publicId: a?.public_id, anonymous: true };
    }
    const u = await this.db.one('SELECT id,nickname,verified FROM users WHERE id=?', [userId]);
    return { name: u?.nickname || '同学', publicId: u?.id, anonymous: false, verified: !!u?.verified };
  }
  async sensitive(content) {
    const words = await this.db.query('SELECT word,level FROM sensitive_words WHERE enabled=1');
    const matches = words.filter(w => content.toLowerCase().includes(w.word.toLowerCase()));
    ensure(!matches.some(w => w.level === 'block'), '内容包含禁止发布的词语，请修改后重试');
    return matches.some(w => w.level === 'review') ? 'pending' : 'published';
  }
  async validateImages(images, user) {
    ensure(Array.isArray(images) && images.length <= 6, '最多上传 6 张图片');
    for (const item of images) {
      ensure(typeof item === 'string' && item.startsWith('/media/'), '请使用本机上传的图片');
      const media = await this.db.one('SELECT id FROM media_assets WHERE id=? AND owner_id=?', [item.slice(7), user]);
      ensure(media, '图片不存在或不属于当前用户');
    }
    return images;
  }
  async task(type, target, version) {
    await this.db.query("UPDATE review_tasks SET status='superseded' WHERE target_type=? AND target_id=? AND status='pending'", [type, target]);
    await this.db.query('INSERT INTO review_tasks (id,target_type,target_id,target_version) VALUES (?,?,?,?)', [id(), type, target, version]);
  }
  async ledger(user, amount, kind, key, order = null) {
    const wallet = await this.db.one('SELECT * FROM wallets WHERE user_id=? FOR UPDATE', [user]);
    ensure(wallet && wallet.balance_cents + amount >= 0, '模拟余额不足', 409);
    const next = wallet.balance_cents + amount;
    await this.db.query('UPDATE wallets SET balance_cents=? WHERE user_id=?', [next, user]);
    await this.db.query('INSERT INTO ledger_entries (id,user_id,order_id,business_key,kind,amount_cents,balance_after_cents) VALUES (?,?,?,?,?,?,?)',
      [id(), user, order, key, kind, amount, next]);
    return next;
  }
}
module.exports = { Repository };
