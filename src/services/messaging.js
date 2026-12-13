const { Repository } = require('../repository');
const { ensure, id, text, page } = require('../domain');
class MessagingService {
  constructor(db) { this.db=db; this.repo=new Repository(db); }
  async members(conversationId,user,db=this.db) {
    const members=await db.query('SELECT m.*,c.identity_mode,c.source_post_id FROM conversation_members m JOIN conversations c ON c.id=m.conversation_id WHERE m.conversation_id=?',[conversationId]);
    ensure(members.some(m=>m.user_id===user.id),'无权访问该会话',403);
    return members;
  }
  async blocked(a,b,db=this.db) { return db.one('SELECT 1 blocked FROM blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)',[a,b,b,a]); }
  async start(user,body) {
    await this.repo.authorize(user);
    let target, mode='normal', source=null;
    if (body.postId) {
      const post=await this.db.one("SELECT * FROM posts WHERE id=? AND status='published'",[body.postId]); ensure(post,'帖子不可见',404);
      target=post.author_id; mode=post.identity_mode; source=post.id;
    } else {
      ensure(body.userId,'请选择联系对象');
      const person=await this.db.one('SELECT id FROM users WHERE id=? AND verified=1',[body.userId]); ensure(person,'用户不存在',404); target=person.id;
    }
    ensure(target!==user.id,'不能给自己发私信');
    ensure(!await this.blocked(user.id,target),'当前无法建立会话',403);
    const pair=[user.id,target].sort().join(':')+':'+mode;
    return this.db.transaction(async db=>{
      const value=id();
      await db.query('INSERT IGNORE INTO conversations(id,pair_key,identity_mode,source_post_id) VALUES(?,?,?,?)',[value,pair,mode,source]);
      const c=await db.one('SELECT id FROM conversations WHERE pair_key=? FOR UPDATE',[pair]);
      for(const member of [user.id,target]) await db.query('INSERT IGNORE INTO conversation_members(conversation_id,user_id,member_id) VALUES(?,?,?)',[c.id,member,id()]);
      return {id:c.id,identityMode:mode};
    });
  }
  async list(user) {
    const rows=await this.db.query('SELECT c.* FROM conversations c JOIN conversation_members m ON m.conversation_id=c.id WHERE m.user_id=? ORDER BY c.updated_at DESC LIMIT 100',[user.id]);
    return Promise.all(rows.map(async c=>{
      const members=await this.members(c.id,user), other=members.find(m=>m.user_id!==user.id), self=members.find(m=>m.user_id===user.id);
      const last=await this.db.one('SELECT content,created_at FROM messages WHERE conversation_id=? ORDER BY created_at DESC,id DESC LIMIT 1',[c.id]);
      const unread=await this.db.one('SELECT COUNT(*) count FROM messages WHERE conversation_id=? AND sender_id<>? AND (? IS NULL OR created_at>?)',[c.id,user.id,self.read_at,self.read_at]);
      const identity=await this.repo.identity(other.user_id,c.identity_mode);
      // A per-conversation identifier avoids linking an anonymous sender to a normal profile.
      return {id:c.id,identityMode:c.identity_mode,peer:{name:identity.name,memberId:other.member_id,anonymous:c.identity_mode==='anonymous'},lastMessage:last?.content||'开始你们的第一条消息',updatedAt:last?.created_at||c.updated_at,unread:unread.count,blocked:!!await this.blocked(user.id,other.user_id)};
    }));
  }
  async messages(user,conversationId,query={}) {
    const members=await this.members(conversationId,user), mode=members[0].identity_mode;
    const p=page({...query,pageSize:query.pageSize||40});
    const total=await this.db.one('SELECT COUNT(*) count FROM messages WHERE conversation_id=?',[conversationId]);
    const rows=await this.db.query('SELECT * FROM messages WHERE conversation_id=? ORDER BY created_at DESC,id DESC LIMIT '+p.pageSize+' OFFSET '+p.offset,[conversationId]);
    const names=new Map(); for(const m of members) names.set(m.user_id,{memberId:m.member_id,name:(await this.repo.identity(m.user_id,mode)).name});
    const source=members[0].source_post_id?await this.db.one("SELECT id,title FROM posts WHERE id=? AND status='published'",[members[0].source_post_id]):null;
    return {items:rows.reverse().map(m=>({id:m.id,content:m.content,createdAt:m.created_at,mine:m.sender_id===user.id,sender:names.get(m.sender_id)})),identityMode:mode,source,total:total.count,...p};
  }
  async send(user,conversationId,body) {
    await this.repo.authorize(user);
    const content=text(body.content,'消息',2000);
    ensure(await this.repo.sensitive(content)==='published','疑似敏感消息请修改后发送');
    return this.db.transaction(async db=>{
      await db.one('SELECT id FROM users WHERE id=? FOR UPDATE',[user.id]);
      const members=await this.members(conversationId,user,db), peer=members.find(m=>m.user_id!==user.id);
      ensure(!await this.blocked(user.id,peer.user_id,db),'当前无法发送消息',403);
      const message=id();
      await db.query('INSERT INTO messages(id,conversation_id,sender_id,content) VALUES(?,?,?,?)',[message,conversationId,user.id,content]);
      await db.query('UPDATE conversations SET updated_at=UTC_TIMESTAMP(3) WHERE id=?',[conversationId]);
      return {id:message};
    });
  }
  async read(user,conversationId) {
    await this.members(conversationId,user);
    await this.db.query('UPDATE conversation_members SET read_at=UTC_TIMESTAMP(3) WHERE conversation_id=? AND user_id=?',[conversationId,user.id]);
    return {message:'已读'};
  }
  async block(user,conversationId,active) {
    const members=await this.members(conversationId,user), other=members.find(m=>m.user_id!==user.id);
    if(active) await this.db.transaction(async db=>{
      // Same lock as sending closes the send-vs-block race for this account.
      const people=[user.id,other.user_id].sort();
      for(const person of people) await db.one('SELECT id FROM users WHERE id=? FOR UPDATE',[person]);
      await db.query('INSERT IGNORE INTO blocks(blocker_id,blocked_id) VALUES(?,?)',[user.id,other.user_id]);
    });
    else await this.db.query('DELETE FROM blocks WHERE blocker_id=? AND blocked_id=?',[user.id,other.user_id]);
    return {message:active?'已拉黑该账户，所有身份会话均生效':'已解除你设置的拉黑'};
  }
}
module.exports={MessagingService};
