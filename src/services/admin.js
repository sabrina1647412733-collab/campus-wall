const {Repository}=require('../repository');
const {ensure,id,text,page}=require('../domain');
class AdminService{
  constructor(db){this.db=db;this.repo=new Repository(db);}
  async stats(user){
    this.repo.moderate(user);
    const row=await this.db.one("SELECT (SELECT COUNT(*) FROM users) users,(SELECT COUNT(*) FROM posts WHERE status='published') posts,(SELECT COUNT(*) FROM review_tasks WHERE status='pending') reviews,(SELECT COUNT(*) FROM reports WHERE status='pending') reports,(SELECT COUNT(*) FROM products WHERE status='available') products,(SELECT COUNT(*) FROM orders) orders,(SELECT COUNT(*) FROM appeals WHERE status='pending') appeals,(SELECT COUNT(*) FROM disputes WHERE status='pending') disputes");
    row.postStates=await this.db.query('SELECT status,COUNT(*) count FROM posts GROUP BY status');
    row.orderStates=await this.db.query('SELECT status,COUNT(*) count FROM orders GROUP BY status');
    return row;
  }
  async users(user){this.repo.admin(user);return this.db.query('SELECT id,username,nickname,real_name,student_id,role,verified,created_at FROM users ORDER BY created_at LIMIT 300');}
  async role(user,userId,body){
    this.repo.admin(user);await this.repo.authorize(user,'manage');ensure(user.id!==userId,'不能修改自己的管理角色');
    ensure(['student','moderator','admin'].includes(body.role),'角色不正确');
    return this.db.transaction(async db=>{
      const target=await db.one('SELECT * FROM users WHERE id=? FOR UPDATE',[userId]);ensure(target,'用户不存在',404);
      ensure(target.verified,'未认证用户不能获得管理权限');
      await db.query('UPDATE users SET role=? WHERE id=?',[body.role,userId]);
      await new Repository(db).audit(user.id,'修改用户角色','user',userId,{before:target.role,after:body.role});return {message:'角色已更新'};
    });
  }
  async restrict(user,userId,body){
    this.repo.admin(user);await this.repo.authorize(user,'manage');ensure(user.id!==userId,'不能限制自己的账号');
    ensure(['mute','ban','trade'].includes(body.kind),'限制类型不正确');
    const reason=text(body.reason,'限制理由',500),hours=Math.min(720,Math.max(1,Number(body.hours)||24));
    const target=await this.db.one('SELECT id FROM users WHERE id=?',[userId]);ensure(target,'用户不存在',404);
    return this.db.transaction(async db=>{
      const restriction=id(),action=id();
      await db.query('INSERT INTO restrictions(id,user_id,kind,reason,ends_at) VALUES(?,?,?,?,DATE_ADD(UTC_TIMESTAMP(3),INTERVAL ? HOUR))',[restriction,userId,body.kind,reason,hours]);
      await db.query("INSERT INTO moderation_actions(id,actor_id,user_id,target_type,target_id,action,reason,restriction_id) VALUES(?,?,?,'user',?,?,?,?)",[action,user.id,userId,userId,body.kind,reason,restriction]);
      const repo=new Repository(db);await repo.notify(userId,'moderation','账号权限发生变化',reason,'action',action);await repo.audit(user.id,'设置账号限制','user',userId,{kind:body.kind,reason,hours});return {actionId:action};
    });
  }
  async trace(user,body){
    this.repo.admin(user);await this.repo.authorize(user,'manage');const reason=text(body.reason,'溯源事由',500,5);
    let owner;
    if(body.targetType==='post'||body.targetType==='comment'){
      const table=body.targetType==='post'?'posts':'comments',row=await this.db.one('SELECT author_id FROM '+table+' WHERE id=?',[body.targetId]);owner=row?.author_id;
    }else if(body.targetType==='conversation'){
      const row=await this.db.one('SELECT user_id FROM conversation_members WHERE conversation_id=? AND member_id=?',[body.targetId,body.memberId||'']);owner=row?.user_id;
    }
    ensure(owner,'溯源目标不存在');
    return this.db.transaction(async db=>{
      await new Repository(db).audit(user.id,'查看匿名真实身份',body.targetType,body.targetId,{reason,memberId:body.memberId||null});
      return db.one('SELECT nickname,real_name,student_id,username FROM users WHERE id=?',[owner]);
    });
  }
  async audit(user,query={}){this.repo.admin(user);const p=page(query);const total=await this.db.one('SELECT COUNT(*) count FROM audit_logs');const items=await this.db.query('SELECT a.*,u.nickname actor_name FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC LIMIT '+p.pageSize+' OFFSET '+p.offset);return {items,total:total.count,...p};}
  async categories(user,body,categoryId=null){
    this.repo.admin(user);await this.repo.authorize(user,'manage');const name=text(body.name,'分类名称',40);ensure(['post','product'].includes(body.kind),'分类类型不正确');
    const value=categoryId||id();
    await this.db.transaction(async db=>{
      if(categoryId)await db.query('UPDATE categories SET name=?,enabled=? WHERE id=?',[name,body.enabled===false?0:1,value]);
      else await db.query('INSERT INTO categories(id,name,kind) VALUES(?,?,?)',[value,name,body.kind]);
      await new Repository(db).audit(user.id,'管理分类','category',value,{name,enabled:body.enabled!==false});
    });return {id:value};
  }
  async words(user){this.repo.admin(user);return this.db.query('SELECT * FROM sensitive_words ORDER BY word');}
  async word(user,body,wordId=null){
    this.repo.admin(user);await this.repo.authorize(user,'manage');const word=text(body.word,'敏感词',80);ensure(['block','review'].includes(body.level),'敏感词级别不正确');
    const value=wordId||id();
    await this.db.transaction(async db=>{
      if(wordId)await db.query('UPDATE sensitive_words SET word=?,level=?,enabled=? WHERE id=?',[word,body.level,body.enabled===false?0:1,value]);
      else await db.query('INSERT INTO sensitive_words(id,word,level) VALUES(?,?,?)',[value,word,body.level]);
      await new Repository(db).audit(user.id,'管理敏感词','word',value,{word,level:body.level,enabled:body.enabled!==false});
    });return {id:value};
  }
  async notifications(user,query={}){
    const p=page(query),total=await this.db.one('SELECT COUNT(*) count FROM notifications WHERE user_id=?',[user.id]);
    const unread=await this.db.one('SELECT COUNT(*) count FROM notifications WHERE user_id=? AND is_read=0',[user.id]);
    const items=await this.db.query('SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT '+p.pageSize+' OFFSET '+p.offset,[user.id]);
    return {items,total:total.count,unread:unread.count,...p};
  }
  async readNotifications(user,body){
    if(body.all)await this.db.query('UPDATE notifications SET is_read=1 WHERE user_id=?',[user.id]);
    else await this.db.query('UPDATE notifications SET is_read=1 WHERE user_id=? AND id=?',[user.id,body.id||'']);
    return {message:'通知已标记已读'};
  }
}
module.exports={AdminService};
