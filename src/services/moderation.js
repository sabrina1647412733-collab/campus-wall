const { Repository }=require('../repository');
const { ContentService }=require('./content');
const { ensure,id,text,json,date }=require('../domain');
const targetTables={post:'posts',comment:'comments',product:'products',message:'messages'};
class ModerationService {
  constructor(db){this.db=db;this.repo=new Repository(db);}
  async reviewList(user){
    this.repo.moderate(user);
    const tasks=await this.db.query("SELECT * FROM review_tasks WHERE status='pending' ORDER BY created_at LIMIT 150");
    const content=new ContentService(this.db), result=[];
    for(const t of tasks){
      let preview;
      if(t.target_type==='post') {const p=await content.post(t.target_id,user);preview={title:p.title,content:p.content,images:json(p.images),author:await this.repo.identity(p.author_id,p.identity_mode)};}
      else if(t.target_type==='product'){const p=await content.product(t.target_id,user);preview={title:p.title,content:p.description,images:p.images,author:p.seller};}
      else {const c=await this.db.one('SELECT * FROM comments WHERE id=?',[t.target_id]);if(!c)continue;preview={title:'待审核评论',content:c.content,images:[],author:await this.repo.identity(c.author_id,c.identity_mode)};}
      result.push({id:t.id,targetType:t.target_type,targetId:t.target_id,version:t.target_version,createdAt:t.created_at,preview});
    }
    return result;
  }
  async review(user,taskId,body){
    this.repo.moderate(user);await this.repo.authorize(user,'manage');
    ensure(['approve','return','reject'].includes(body.decision),'审核决定不正确');
    const reason=text(body.reason||'内容符合发布要求','审核说明',500);
    return this.db.transaction(async db=>{
      const task=await db.one('SELECT * FROM review_tasks WHERE id=? FOR UPDATE',[taskId]);ensure(task&&task.status==='pending','任务已处理或已失效',409);
      const table=targetTables[task.target_type],target=await db.one('SELECT * FROM '+table+' WHERE id=? FOR UPDATE',[task.target_id]);
      ensure(target&&target.status==='pending'&&(target.version||1)===task.target_version,'内容已修改，请刷新审核队列',409);
      ensure((target.author_id||target.seller_id)!==user.id,'请由另一名审核人员处理自己发布的内容',403);
      const status=body.decision==='approve'?(task.target_type==='product'?'available':'published'):(body.decision==='return'&&task.target_type!=='comment'?'returned':'rejected');
      if(task.target_type==='comment') await db.query('UPDATE comments SET status=? WHERE id=?',[status,target.id]);
      else await db.query('UPDATE '+table+' SET status=?,review_note=?,updated_at=UTC_TIMESTAMP(3) WHERE id=?',[status,reason,target.id]);
      await db.query('UPDATE review_tasks SET status=?,reviewer_id=?,reason=?,reviewed_at=UTC_TIMESTAMP(3) WHERE id=?',[body.decision==='approve'?'approved':body.decision==='return'?'returned':'rejected',user.id,reason,taskId]);
      const repo=new Repository(db),author=target.author_id||target.seller_id;
      await repo.notify(author,'review',body.decision==='approve'?'内容审核通过':'内容审核结果',reason,task.target_type==='comment'?'post':task.target_type,task.target_type==='comment'?target.post_id:target.id);
      await repo.audit(user.id,'审核内容',task.target_type,target.id,{decision:body.decision,reason,version:task.target_version});
      return {message:'审核已完成',status};
    });
  }
  async target(type,targetId,user,db=this.db){
    const table=targetTables[type];ensure(table,'举报对象类型不正确');
    const t=await db.one('SELECT * FROM '+table+' WHERE id=?',[targetId]);ensure(t,'举报对象不存在',404);
    const owner=t.author_id||t.seller_id||t.sender_id;
    if(type==='message'){
      const member=await db.one('SELECT c.identity_mode FROM conversation_members m JOIN conversations c ON c.id=m.conversation_id WHERE m.conversation_id=? AND m.user_id=?',[t.conversation_id,user.id]);
      ensure(member,'无权举报该消息',403);t.identity_mode=member.identity_mode;
    }else if(type==='post')ensure(t.status==='published','内容当前不可举报');
    else if(type==='product')ensure(['available','reserved','sold'].includes(t.status),'商品当前不可举报');
    else {
      const post=await db.one("SELECT id FROM posts WHERE id=? AND status='published'",[t.post_id]);ensure(t.status==='published'&&post,'评论当前不可举报');
    }
    return {target:t,owner};
  }
  async report(user,body){
    await this.repo.authorize(user,'manage');
    const reason=text(body.reason,'举报说明',500);
    return this.db.transaction(async db=>{
      await db.one('SELECT id FROM users WHERE id=? FOR UPDATE',[user.id]);
      const {target,owner}=await this.target(body.targetType,body.targetId,user,db);ensure(owner!==user.id,'不能举报自己的内容');
      ensure(!await db.one("SELECT id FROM reports WHERE reporter_id=? AND target_type=? AND target_id=? AND status='pending'",[user.id,body.targetType,body.targetId]),'你已举报该内容，请等待处理',409);
      const repo=new Repository(db),value=id(),identity=await repo.identity(owner,target.identity_mode||'normal');
      const evidence={title:target.title||'消息或评论',content:target.content||target.description,images:json(target.images),authorName:identity.name};
      await db.query('INSERT INTO reports(id,reporter_id,target_type,target_id,reason,evidence) VALUES(?,?,?,?,?,?)',[value,user.id,body.targetType,body.targetId,reason,JSON.stringify(evidence)]);
      await repo.notify(user.id,'report','举报已提交','审核人员会根据相关内容和证据处理。');
      return {id:value};
    });
  }
  async reports(user){
    this.repo.moderate(user);
    const rows=await this.db.query('SELECT id,target_type,target_id,reason,evidence,status,result,created_at FROM reports ORDER BY status,created_at DESC LIMIT 150');
    return rows.map(r=>({...r,evidence:json(r.evidence,{})}));
  }
  async handleReport(user,reportId,body){
    this.repo.moderate(user);await this.repo.authorize(user,'manage');
    const reason=text(body.reason,'处理理由',500),action=body.action;
    ensure(['dismiss','warn','hide','delete','mute','ban','trade'].includes(action),'处置方式不正确');
    if(action==='ban')this.repo.admin(user);
    return this.db.transaction(async db=>{
      const report=await db.one('SELECT * FROM reports WHERE id=? FOR UPDATE',[reportId]);ensure(report&&report.status==='pending','举报已处理',409);
      const table=targetTables[report.target_type],target=await db.one('SELECT * FROM '+table+' WHERE id=? FOR UPDATE',[report.target_id]);ensure(target,'对象不存在');
      const owner=target.author_id||target.seller_id||target.sender_id,ownerUser=await db.one('SELECT role FROM users WHERE id=?',[owner]);
      ensure(owner!==user.id,'不能处理涉及自己内容的举报',403);
      if(user.role!=='admin')ensure(ownerUser.role==='student','对管理人员的举报由管理员处理',403);
      const repo=new Repository(db),value=id();let restriction=null;
      if(['mute','ban','trade'].includes(action)){
        const hours=Math.min(720,Math.max(1,Number(body.hours)||24));restriction=id();
        await db.query('INSERT INTO restrictions(id,user_id,kind,reason,ends_at) VALUES(?,?,?,?,?)',[restriction,owner,action,reason,date(new Date(Date.now()+hours*3600000))]);
      }
      if(['hide','delete'].includes(action)){
        ensure(report.target_type!=='message','私信证据保留，请使用警告或账号限制');
        if(report.target_type==='product')ensure(!['reserved','sold'].includes(target.status),'有交易的商品请通过交易争议或交易限制处理',409);
        await db.query('UPDATE '+table+' SET status=? WHERE id=?',[report.target_type==='product'?'hidden':action==='hide'?'hidden':'deleted',target.id]);
        await db.query("UPDATE review_tasks SET status='superseded' WHERE target_type=? AND target_id=? AND status='pending'",[report.target_type,target.id]);
      }
      if(action!=='dismiss'){
        await db.query('INSERT INTO moderation_actions(id,actor_id,user_id,target_type,target_id,action,reason,before_state,restriction_id) VALUES(?,?,?,?,?,?,?,?,?)',[value,user.id,owner,report.target_type,target.id,action,reason,target.status||null,restriction]);
        await repo.notify(owner,'moderation','收到内容处置结果',reason,'action',value);
      }
      const related=await db.query("SELECT id,reporter_id FROM reports WHERE target_type=? AND target_id=? AND status='pending'",[report.target_type,target.id]);
      await db.query("UPDATE reports SET status='resolved',result=?,handler_id=? WHERE target_type=? AND target_id=? AND status='pending'",[reason,user.id,report.target_type,target.id]);
      for(const r of related)await repo.notify(r.reporter_id,'report','举报处理完成',reason);
      await repo.audit(user.id,'处理举报',report.target_type,target.id,{action,reason});
      return {message:'举报处理完成',actionId:action==='dismiss'?null:value};
    });
  }
  async actions(user){
    return this.db.query('SELECT a.*,ap.status appeal_status FROM moderation_actions a LEFT JOIN appeals ap ON ap.action_id=a.id WHERE a.user_id=? ORDER BY a.created_at DESC',[user.id]);
  }
  async appeal(user,body){
    const action=await this.db.one('SELECT * FROM moderation_actions WHERE id=? AND user_id=? AND revoked_at IS NULL',[body.actionId,user.id]);ensure(action,'无可申诉的对应处罚');
    const value=id();await this.db.query('INSERT INTO appeals(id,user_id,action_id,reason) VALUES(?,?,?,?)',[value,user.id,action.id,text(body.reason,'申诉理由',1000)]);
    return {id:value,message:'申诉已提交，等待管理员复核'};
  }
  async appeals(user){
    const isAdmin=user.role==='admin';
    return this.db.query('SELECT ap.*,a.action,a.reason action_reason FROM appeals ap JOIN moderation_actions a ON a.id=ap.action_id'+(isAdmin?'':' WHERE ap.user_id=?')+' ORDER BY ap.created_at DESC LIMIT 150',isAdmin?[]:[user.id]);
  }
  async decideAppeal(user,appealId,body){
    this.repo.admin(user);await this.repo.authorize(user,'manage');
    ensure(['approve','reject'].includes(body.decision),'复核决定不正确');const result=text(body.reason,'复核说明',1000);
    return this.db.transaction(async db=>{
      const ap=await db.one('SELECT * FROM appeals WHERE id=? FOR UPDATE',[appealId]);ensure(ap&&ap.status==='pending','申诉已处理',409);
      const action=await db.one('SELECT * FROM moderation_actions WHERE id=? FOR UPDATE',[ap.action_id]);
      if(body.decision==='approve'){
        await db.query('UPDATE moderation_actions SET revoked_at=UTC_TIMESTAMP(3) WHERE id=?',[action.id]);
        if(action.restriction_id)await db.query('UPDATE restrictions SET revoked_at=UTC_TIMESTAMP(3) WHERE id=?',[action.restriction_id]);
        if(['hide','delete'].includes(action.action)){
          const other=await db.one("SELECT COUNT(*) count FROM moderation_actions WHERE target_type=? AND target_id=? AND revoked_at IS NULL AND action IN('hide','delete')",[action.target_type,action.target_id]);
          if(!other.count){
            const table=targetTables[action.target_type],old=await db.one('SELECT * FROM '+table+' WHERE id=? FOR UPDATE',[action.target_id]);
            if(old&&['hidden','deleted'].includes(old.status)){
              await db.query('UPDATE '+table+' SET status=? WHERE id=?',[action.before_state,old.id]);
              if(action.before_state==='pending')await new Repository(db).task(action.target_type,old.id,old.version||1);
            }
          }
        }
      }
      await db.query('UPDATE appeals SET status=?,result=?,handler_id=? WHERE id=?',[body.decision==='approve'?'approved':'rejected',result,user.id,appealId]);
      await new Repository(db).notify(ap.user_id,'appeal','申诉复核完成',result);
      await new Repository(db).audit(user.id,'复核申诉','appeal',appealId,{decision:body.decision,reason:result});
      return {message:'申诉复核完成'};
    });
  }
}
module.exports={ModerationService};
