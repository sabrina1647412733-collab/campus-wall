const crypto = require('node:crypto');
const { Repository } = require('../repository');
const { ensure, id, digest, passwordHash, passwordMatches, text, date } = require('../domain');
class AuthService {
  constructor(db) { this.db = db; this.repo = new Repository(db); }
  async register(body) {
    const username = text(body.username, '账号', 30, 3).toLowerCase();
    ensure(/^[a-z0-9_]+$/.test(username), '账号只能包含英文字母、数字和下划线');
    const password = text(body.password, '密码', 100, 8);
    const nickname = text(body.nickname, '公开昵称', 30);
    const hash = await passwordHash(password);
    await this.db.transaction(async db => {
      const user = id();
      await db.query('INSERT INTO users(id,username,password_hash,nickname) VALUES(?,?,?,?)', [user, username, hash, nickname]);
      await db.query('INSERT INTO wallets(user_id) VALUES(?)', [user]);
    });
    return { message: '注册成功，请登录并完成模拟校园认证' };
  }
  async login(body) {
    const username = text(body.username, '账号', 40).toLowerCase();
    const password = text(body.password, '密码', 100);
    const user = await this.db.one('SELECT * FROM users WHERE username=?', [username]);
    ensure(user && await passwordMatches(password, user.password_hash), '账号或密码不正确', 401);
    const token = crypto.randomBytes(32).toString('hex');
    const csrfToken = crypto.randomBytes(32).toString('hex');
    await this.db.query('INSERT INTO sessions(token_hash,user_id,csrf_token,expires_at) VALUES(?,?,?,?)', [digest(token), user.id, csrfToken, date(new Date(Date.now() + 8 * 3600000))]);
    return { token, csrfToken, user: await this.profile(user) };
  }
  async profile(user) {
    if (!user) return null;
    const anonymous = await this.db.one('SELECT public_id,nickname FROM anonymous_identities WHERE user_id=?', [user.id]);
    return { id: user.id, username: user.username, nickname: user.nickname, realName: user.real_name,
      studentId: user.student_id, role: user.role, verified: !!user.verified, bio: user.bio,
      anonymous: anonymous ? { name: anonymous.nickname, publicId: anonymous.public_id } : null,
      restrictions: await this.repo.restrictions(user.id) };
  }
  async sendCode(user, body) {
    const studentId = text(body.studentId, '学号', 20, 6);
    ensure(/^\d{6,20}$/.test(studentId), '学号应为 6～20 位数字');
    ensure(!user.verified, '当前账号已完成认证', 409);
    ensure(!await this.db.one('SELECT id FROM users WHERE student_id=?', [studentId]), '该学号已经认证过');
    const old = await this.db.one('SELECT sent_at FROM verification_codes WHERE user_id=?', [user.id]);
    if (old) ensure(Date.now() - new Date(old.sent_at.replace(' ', 'T') + 'Z').getTime() >= 60000, '验证码发送过于频繁，请等待一分钟', 429);
    const code = String(crypto.randomInt(100000, 1000000));
    await this.db.query('INSERT INTO verification_codes(user_id,student_id,code_hash,expires_at,sent_at) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE student_id=VALUES(student_id),code_hash=VALUES(code_hash),expires_at=VALUES(expires_at),sent_at=VALUES(sent_at),attempts=0',
      [user.id, studentId, digest(user.id + ':' + code), date(new Date(Date.now() + 300000)), date()]);
    return { demoCode: code, expiresIn: 300, message: '演示验证码，不会发送真实短信或邮件' };
  }
  async verify(user, body) {
    const code = text(body.code, '验证码', 6, 6);
    // Failed attempts must commit even though the verification itself fails.
    const result = await this.db.transaction(async db => {
      const current = await db.one('SELECT verified FROM users WHERE id=? FOR UPDATE', [user.id]);
      ensure(!current.verified, '当前账号已完成认证', 409);
      const item = await db.one('SELECT * FROM verification_codes WHERE user_id=? AND expires_at>UTC_TIMESTAMP(3) FOR UPDATE', [user.id]);
      ensure(item && item.attempts < 5, '验证码已过期或尝试次数已用完');
      if (item.code_hash !== digest(user.id + ':' + code)) {
        await db.query('UPDATE verification_codes SET attempts=attempts+1 WHERE user_id=?', [user.id]);
        return false;
      }
      await db.query('UPDATE users SET verified=1,student_id=?,real_name=? WHERE id=?', [item.student_id, text(body.realName || user.nickname, '认证姓名', 40), user.id]);
      const publicId = id();
      await db.query('INSERT INTO anonymous_identities(user_id,public_id,nickname) VALUES(?,?,?)', [user.id, publicId, '匿名青叶' + publicId.slice(0, 5)]);
      await db.query('DELETE FROM verification_codes WHERE user_id=?', [user.id]);
      await new Repository(db).notify(user.id, 'system', '模拟校园认证完成', '现在可以发帖、私信并使用二手集市。');
      return true;
    });
    ensure(result, '验证码不正确');
    return { message: '模拟校园认证完成' };
  }
  async update(user, body) {
    const nickname = text(body.nickname, '公开昵称', 30);
    const bio = text(body.bio || '', '个人介绍', 240, 0);
    await this.db.query('UPDATE users SET nickname=?,bio=? WHERE id=?', [nickname, bio, user.id]);
    return this.profile(await this.db.one('SELECT * FROM users WHERE id=?', [user.id]));
  }
  async password(user, body) {
    ensure(await passwordMatches(text(body.oldPassword, '原密码', 100), user.password_hash), '原密码不正确');
    const hash = await passwordHash(text(body.newPassword, '新密码', 100, 8));
    await this.db.transaction(async db => {
      await db.query('UPDATE users SET password_hash=? WHERE id=?', [hash, user.id]);
      await db.query('DELETE FROM sessions WHERE user_id=?', [user.id]);
      await new Repository(db).audit(user.id, '修改密码', 'user', user.id);
    });
    return { message: '密码已更新，请重新登录' };
  }
}
module.exports = { AuthService };
