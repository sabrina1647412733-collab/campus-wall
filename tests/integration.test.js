process.env.DB_NAME='campus_wall_test';
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {Database}=require('../src/db');
const {createApp}=require('../src/app');
const {initialize}=require('../scripts/init-db');
const {id,digest}=require('../src/domain');
const db=new Database();let server,base;const clients={};let anonymousPost,reviewedProduct,orderValue,orderBuyer;
class Client{
 constructor(){this.cookie='';this.csrf='';this.user=null;}
 async call(method,url,body,expected=200){
  const headers={};if(this.cookie)headers.Cookie=this.cookie;if(this.csrf)headers['X-CSRF-Token']=this.csrf;
  if(body&&!(body instanceof FormData)){headers['Content-Type']='application/json';body=JSON.stringify(body);}
  const r=await fetch(base+'/api'+url,{method,headers,body:body&&method!=='GET'?body:undefined});
  const cookie=r.headers.get('set-cookie');if(cookie)this.cookie=cookie.split(';')[0];
  const data=await r.json();
  if(Array.isArray(expected)){assert(expected.includes(r.status),method+' '+url+' '+JSON.stringify(data));return {status:r.status,data};}
  assert.equal(r.status,expected,method+' '+url+' '+JSON.stringify(data));return data;
 }
 get(url,expected){return this.call('GET',url,null,expected);}
 post(url,body={},expected){return this.call('POST',url,body,expected);}
 async login(username){const r=await this.post('/auth/login',{username,password:'Campus123!'});this.csrf=r.csrfToken;this.user=r.user;return this;}
}
const guest=new Client();
async function approve(type,target){const list=await clients.mod.get('/reviews');const task=list.find(r=>r.targetId===target&&r.targetType===type);assert(task);return clients.mod.post('/reviews/'+task.id,{decision:'approve',reason:'测试审核：内容符合发布规则'});}
async function newProduct(seller=clients.student2,price=12500){const p=await seller.post('/products',{title:'集成测试闲置 '+id().slice(0,8),description:'可当面或物流交付的课程测试物品',categoryId:'pc_digital',condition:'九成新',priceCents:price,images:[],deliveryModes:['meetup','shipping']});await approve('product',p.id);return p;}
async function createOrder(product,buyer=clients.student1,mode='meetup'){return buyer.post('/orders',{productId:product.id,deliveryMode:mode,delivery:mode==='meetup'?{place:'图书馆正门',time:'演示时间 18:00'}:{recipient:'测试收件同学',phone:'13800000000',address:'演示校区测试楼，不是真实地址'}});}
before(async()=>{
 assert.equal(process.env.DB_NAME,'campus_wall_test');
 const name=await db.one('SELECT DATABASE() name');assert.equal(name.name,'campus_wall_test');
 const conn=await db.executor.getConnection();
 try{await conn.query('SET FOREIGN_KEY_CHECKS=0');const [tables]=await conn.query('SHOW TABLES');for(const row of tables){const table=Object.values(row)[0];assert(/^[a-z_]+$/.test(table));await conn.query('DROP TABLE `'+table+'`');}}
 finally{await conn.query('SET FOREIGN_KEY_CHECKS=1');conn.release();}
 await initialize(db);
 const {app}=createApp(db);server=app.listen(0,'127.0.0.1');await once(server,'listening');base='http://127.0.0.1:'+server.address().port;
 for(const [key,name]of Object.entries({student1:'student1',student2:'student2',student3:'student3',student4:'student4',student5:'student5',mod:'moderator',admin:'admin'}))clients[key]=await new Client().login(name);
});
after(async()=>{if(server)await new Promise(resolve=>server.close(resolve));await db.close();});
test('游客可浏览公开内容，匿名帖子及版主详情不返回真实身份',async()=>{
 const h=await guest.get('/health');assert.equal(h.database,'MySQL');
 const data=await guest.get('/posts');assert.equal(data.total,12);assert(data.items.every(p=>p.status==='published'));
 const anonymous=data.items.find(p=>p.author.anonymous);assert(anonymous);anonymousPost=anonymous.id;
 for(const client of[guest,clients.mod]){const p=await client.get('/posts/'+anonymous.id);assert.equal(p.author.anonymous,true);assert(!('author_id'in p));assert(!('realAuthorName'in p));assert(!('studentId'in p.author));}
 await guest.post('/posts',{},401);await clients.student1.get('/admin/users',403);
 const cats=await guest.get('/categories');assert.equal(cats.filter(c=>c.kind==='product').length,4);
});
test('注册、验证码错误计数、认证、学号唯一与会话 CSRF',async()=>{
 const c=new Client();await c.post('/auth/register',{username:'test_verify',password:'Campus123!',nickname:'新同学'});await c.login('test_verify');
 assert.equal(c.user.verified,false);await c.post('/posts',{},403);
 const code=await c.post('/auth/code',{studentId:'2026999999'});assert.match(code.demoCode,/^\d{6}$/);
 await c.post('/auth/code',{studentId:'2026999999'},429);
 await c.post('/auth/verify',{code:code.demoCode==='000000'?'111111':'000000',realName:'演示姓名'},400);
 const attempts=await db.one('SELECT attempts FROM verification_codes WHERE user_id=?',[c.user.id]);assert.equal(attempts.attempts,1);
 await c.post('/auth/verify',{code:code.demoCode,realName:'演示认证姓名'});const me=await c.get('/me');assert(me.user.verified&&me.user.anonymous);
 const another=new Client();await another.post('/auth/register',{username:'test_duplicate',password:'Campus123!',nickname:'另一同学'});await another.login('test_duplicate');await another.post('/auth/code',{studentId:'2026999999'},400);
 const csrf=c.csrf;c.csrf='';await c.post('/profile',{nickname:'未授权更改'},403);c.csrf=csrf;
 clients.new=c;
});
test('帖子草稿、版本审核、编辑下线与过期任务保护',async()=>{
 const c=clients.student1;
 const p=await c.post('/posts',{title:'集成测试匿名帖子',content:'寻找安静的自习室，一起认真学习。',categoryId:'cat_2',identityMode:'anonymous',tags:['复习'],images:[],draft:true});assert.equal(p.status,'draft');
 await guest.get('/posts/'+p.id,404);
 const submit=await c.call('PATCH','/posts/'+p.id,{title:'集成测试匿名帖子',content:'寻找安静的自习室，一起认真学习。',categoryId:'cat_2',identityMode:'anonymous',images:[],version:1});assert.equal(submit.status,'pending');
 const oldTask=(await clients.mod.get('/reviews')).find(r=>r.targetId===p.id);
 await c.call('PATCH','/posts/'+p.id,{title:'新版匿名帖子',content:'已补充具体的自习时间。',categoryId:'cat_2',identityMode:'anonymous',images:[],version:2});
 await clients.mod.post('/reviews/'+oldTask.id,{decision:'approve',reason:'不应通过旧版本'},409);
 await approve('post',p.id);const visible=await guest.get('/posts/'+p.id);assert.equal(visible.version,3);assert(visible.author.anonymous);
 await c.call('PATCH','/posts/'+p.id,{title:'再次修改的匿名帖子',content:'修改后必须下线并重新审核。',categoryId:'cat_2',identityMode:'anonymous',images:[],version:3});
 await guest.get('/posts/'+p.id,404);await approve('post',p.id);anonymousPost=p.id;
 await c.call('PATCH','/posts/'+p.id,{title:'过期编辑',content:'过期编辑',categoryId:'cat_2',identityMode:'anonymous',images:[],version:1},409);
 const withdraw=await c.post('/posts',{title:'撤回测试',content:'未公开内容',categoryId:'cat_1',images:[]});await c.post('/posts/'+withdraw.id+'/actions/withdraw');assert.equal((await c.get('/posts/'+withdraw.id)).status,'draft');
 const own=await clients.mod.post('/posts',{title:'审核职责分离测试',content:'管理人员发布的内容应由另一位审核人员处理。',categoryId:'cat_1',images:[]});
 const ownTask=(await clients.mod.get('/reviews')).find(r=>r.targetId===own.id);
 await clients.mod.post('/reviews/'+ownTask.id,{decision:'approve',reason:'不能自行审核自己的内容'},403);
 await clients.admin.post('/reviews/'+ownTask.id,{decision:'approve',reason:'由另一位管理人员审核通过'});
});
test('评论直接发布、敏感审核、禁止词、回复校验与幂等点赞收藏',async()=>{
 const c=clients.student2;
 const normal=await c.post('/posts/'+anonymousPost+'/comments',{content:'图书馆三楼很安静。',identityMode:'anonymous'});assert.equal(normal.status,'published');
 const pending=await c.post('/posts/'+anonymousPost+'/comments',{content:'未经证实的信息，交给版主判断。'});assert.equal(pending.status,'pending');
 assert(!(await guest.get('/posts/'+anonymousPost)).comments.some(r=>r.id===pending.id));await approve('comment',pending.id);
 await c.post('/posts/'+anonymousPost+'/comments',{content:'禁止词演示'},400);
 await c.post('/posts/'+anonymousPost+'/comments',{content:'跨帖子回复不合法',parentId:'c_01'},400);
 for(let i=0;i<2;i++)await c.post('/posts/'+anonymousPost+'/actions/like',{active:true});
 const count=await db.one("SELECT COUNT(*) count FROM reactions WHERE user_id=? AND post_id=? AND kind='like'",[c.user.id,anonymousPost]);assert.equal(count.count,1);
 await c.post('/posts/'+anonymousPost+'/actions/favorite',{active:true});assert((await c.get('/posts?view=favorites')).items.some(p=>p.id===anonymousPost));
 await clients.student4.post('/posts/'+anonymousPost+'/comments',{content:'禁言用户不允许评论'},403);
});
test('匿名与普通私信隔离、越权读取拦截、跨身份拉黑',async()=>{
 const a=clients.student2,b=clients.student1;
 const anon=await a.post('/conversations',{postId:anonymousPost}),normal=await a.post('/conversations',{userId:b.user.id});assert.notEqual(anon.id,normal.id);
 await a.post('/conversations/'+anon.id+'/messages',{content:'你好，这是匿名会话测试。'});
 const messages=await b.get('/conversations/'+anon.id+'/messages');const wire=JSON.stringify(messages);
 assert.equal(messages.identityMode,'anonymous');assert(!wire.includes(a.user.id));assert(!wire.includes(b.user.id));assert(!wire.includes(a.user.realName));
 await clients.student3.get('/conversations/'+anon.id+'/messages',403);await clients.student3.post('/conversations/'+anon.id+'/messages',{content:'越权消息'},403);
 await b.post('/conversations/'+anon.id+'/block',{active:true});
 await a.post('/conversations/'+normal.id+'/messages',{content:'不能换普通身份绕过拉黑'},403);
 await a.post('/conversations',{postId:anonymousPost},403);
 await b.post('/conversations/'+anon.id+'/block',{active:false});await a.post('/conversations/'+normal.id+'/messages',{content:'解除后可以正常交流'});
 await b.post('/conversations/'+anon.id+'/read');
});
test('举报、处置、指定处罚申诉与保留其他有效限制',async()=>{
 const reporter=clients.student2,owner=clients.student1;
 const r=await reporter.post('/reports',{targetType:'post',targetId:anonymousPost,reason:'测试举报：内容需要核查'});
 await reporter.post('/reports',{targetType:'post',targetId:anonymousPost,reason:'重复举报'},409);
 await owner.post('/reports',{targetType:'post',targetId:anonymousPost,reason:'不能举报自己'},400);
 const handled=await clients.mod.post('/reports/'+r.id+'/handle',{action:'mute',reason:'测试禁言处罚',hours:24});
 const second=await clients.admin.post('/admin/users/'+owner.user.id+'/restrict',{kind:'trade',reason:'另一项独立的交易限制',hours:24});assert(second.actionId);
 const appeal=await owner.post('/appeals',{actionId:handled.actionId,reason:'测试申诉：此处罚需要复核'});
 await clients.admin.post('/appeals/'+appeal.id+'/handle',{decision:'approve',reason:'撤销对应禁言，其他限制保留'});
 const me=await owner.get('/me');assert(!me.user.restrictions.some(r=>r.kind==='mute'));assert(me.user.restrictions.some(r=>r.kind==='trade'));
 const secondAppeal=await owner.post('/appeals',{actionId:second.actionId,reason:'为后续交易测试解除第二项限制'});await clients.admin.post('/appeals/'+secondAppeal.id+'/handle',{decision:'approve',reason:'复核后撤销交易限制'});
 await clients.mod.post('/admin/trace',{targetType:'post',targetId:anonymousPost,reason:'无权溯源'},403);
 const trace=await clients.admin.post('/admin/trace',{targetType:'post',targetId:anonymousPost,reason:'课程集成测试核对匿名身份权限'});assert.equal(trace.student_id,owner.user.studentId);
 const audit=await db.one("SELECT COUNT(*) count FROM audit_logs WHERE action='查看匿名真实身份' AND target_id=?",[anonymousPost]);assert.equal(audit.count,1);
});
test('商品审核、并发抢购、重复付款与托管金额一致',async()=>{
 reviewedProduct=await newProduct();
 await clients.student2.post('/orders',{productId:reviewedProduct.id,deliveryMode:'meetup',delivery:{place:'测试地点',time:'明天'}},400);
 const body={productId:reviewedProduct.id,deliveryMode:'meetup',delivery:{place:'测试地点',time:'明天'}};
 const buyers=[clients.student1,clients.student3];
 const results=await Promise.all(buyers.map(c=>c.post('/orders',body,[200,409])));
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 const winner=results.findIndex(r=>r.status===200);orderBuyer=buyers[winner];orderValue=results[winner].data.id;
 const before=(await orderBuyer.get('/wallet')).balanceCents;
 await Promise.all([orderBuyer.post('/orders/'+orderValue+'/pay'),orderBuyer.post('/orders/'+orderValue+'/pay')]);
 const after=(await orderBuyer.get('/wallet')).balanceCents;assert.equal(before-after,12500);
 assert.equal((await orderBuyer.get('/orders/'+orderValue)).escrowCents,12500);
 const p=await db.one('SELECT COUNT(*) count FROM payments WHERE order_id=?',[orderValue]);assert.equal(p.count,1);
 await buyers[1-winner].get('/orders/'+orderValue,403);
});
test('当面交付确认收货，仅结算一次',async()=>{
 const seller=clients.student2,buyer=orderBuyer,before=(await seller.get('/wallet')).balanceCents;
 await buyer.post('/orders/'+orderValue+'/actions/confirm',{},409);
 await seller.post('/orders/'+orderValue+'/actions/deliver');
 await Promise.all([buyer.post('/orders/'+orderValue+'/actions/confirm'),buyer.post('/orders/'+orderValue+'/actions/confirm')]);
 const o=await buyer.get('/orders/'+orderValue);assert.equal(o.status,'completed');assert.equal(o.escrowCents,0);assert.equal((await seller.get('/wallet')).balanceCents-before,12500);
});
test('物流交付保存信息、隐私隔离与确认收货',async()=>{
 const p=await newProduct(clients.student2,2500),o=await createOrder(p,clients.student3,'shipping');await clients.student3.post('/orders/'+o.id+'/pay');
 await clients.student2.post('/orders/'+o.id+'/actions/deliver',{carrier:'演示快递',trackingNumber:'DEMO20261025'});
 const detail=await clients.student3.get('/orders/'+o.id);assert.equal(detail.delivery.trackingNumber,'DEMO20261025');assert(detail.delivery.address);
 await clients.student1.get('/orders/'+o.id,403);await clients.student3.post('/orders/'+o.id+'/actions/confirm');assert.equal((await clients.student3.get('/orders/'+o.id)).status,'completed');
});
test('未交付退款与重复退款不重复入账',async()=>{
 const p=await newProduct(clients.student2,3300),o=await createOrder(p),before=(await clients.student1.get('/wallet')).balanceCents;
 await clients.student1.post('/orders/'+o.id+'/pay');await clients.student1.post('/orders/'+o.id+'/actions/request-refund',{reason:'测试未交付退款'});
 await clients.student2.post('/orders/'+o.id+'/actions/approve-refund');await clients.student2.post('/orders/'+o.id+'/actions/approve-refund');
 assert.equal((await clients.student1.get('/wallet')).balanceCents,before);assert.equal((await clients.student1.get('/orders/'+o.id)).status,'refunded');
 assert.equal((await guest.get('/products/'+p.id)).status,'available');
});
test('交付后争议冻结款项，管理员裁决退款',async()=>{
 const p=await newProduct(clients.student2,4400),o=await createOrder(p),before=(await clients.student1.get('/wallet')).balanceCents;
 await clients.student1.post('/orders/'+o.id+'/pay');await clients.student2.post('/orders/'+o.id+'/actions/deliver');
 await clients.student1.post('/orders/'+o.id+'/actions/dispute',{reason:'测试物品与描述有差异'});await clients.student2.post('/orders/'+o.id+'/actions/respond',{reason:'卖家已收到退回物品，同意退款'});
 await clients.student1.post('/orders/'+o.id+'/actions/confirm',{},409);
 const disputes=await clients.admin.get('/admin/disputes'),d=disputes.find(d=>d.order_id===o.id);assert(d);
 await clients.mod.post('/admin/disputes/'+d.id,{decision:'refund',reason:'版主无裁决权限'},403);
 await clients.admin.post('/admin/disputes/'+d.id,{decision:'refund',reason:'核对双方说明后同意退款'});assert.equal((await clients.student1.get('/wallet')).balanceCents,before);
});
test('未支付超时释放商品，余额不足与演示充值幂等',async()=>{
 const p=await newProduct(clients.student2,99999999),o=await createOrder(p);
 await clients.student1.post('/orders/'+o.id+'/pay',{},409);assert.equal((await clients.student1.get('/orders/'+o.id)).status,'unpaid');
 await db.query('UPDATE orders SET expires_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 MINUTE) WHERE id=?',[o.id]);
 assert.equal((await clients.student1.get('/orders/'+o.id)).status,'cancelled');assert.equal((await guest.get('/products/'+p.id)).status,'available');
 const before=(await clients.student1.get('/wallet')).balanceCents,key=id();
 await Promise.all([clients.student1.post('/wallet/topup',{amountCents:10000,requestKey:key}),clients.student1.post('/wallet/topup',{amountCents:10000,requestKey:key})]);
 assert.equal((await clients.student1.get('/wallet')).balanceCents-before,10000);
});
test('上传检查、未公开图片权限与公开后可见',async()=>{
 const c=clients.student1,data=new FormData();data.append('images',new Blob(['<svg onload=alert(1)>'],{type:'image/svg+xml'}),'bad.svg');await c.post('/media',data,400);
 const valid=new FormData();valid.append('images',new Blob([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Z1xkAAAAASUVORK5CYII=','base64')],{type:'image/png'}),'pixel.png');
 const uploaded=await c.post('/media',valid);assert.equal(uploaded.images.length,1);
 const publicBefore=await fetch(base+uploaded.images[0]);assert.equal(publicBefore.status,404);
 const p=await c.post('/posts',{title:'图片权限测试',content:'审核前图片不可公开读取',categoryId:'cat_1',images:uploaded.images});
 await approve('post',p.id);assert.equal((await fetch(base+uploaded.images[0])).status,200);
});
test('通知所有权、分类敏感词管理及密码更新撤销旧会话',async()=>{
 const notifications=await clients.student1.get('/notifications');assert(notifications.items.length);
 await clients.student2.post('/notifications/read',{id:notifications.items[0].id});const n=await db.one('SELECT is_read FROM notifications WHERE id=?',[notifications.items[0].id]);assert.equal(n.is_read,0);
 await clients.student1.post('/notifications/read',{all:true});assert.equal((await clients.student1.get('/notifications')).unread,0);
 const cat=await clients.admin.post('/admin/categories',{name:'集成测试分类',kind:'post'});await clients.admin.call('PATCH','/admin/categories/'+cat.id,{name:'集成测试分类',kind:'post',enabled:false});
 assert(!(await guest.get('/categories')).some(c=>c.id===cat.id));await clients.student1.post('/admin/words',{word:'越权',level:'block'},403);
 const me=clients.new;await me.post('/auth/password',{oldPassword:'Campus123!',newPassword:'CampusUpdated123!'});assert.equal((await me.get('/me')).user,null);
 const noSession=await db.one('SELECT COUNT(*) count FROM sessions WHERE user_id=?',[me.user.id]);assert.equal(noSession.count,0);
});
test('商品编辑审核、预订限制与历史订单快照保持不变',async()=>{
 const seller=clients.student2,p=await newProduct(seller,5600),o=await createOrder(p,clients.student5);
 const detail=await seller.get('/products/'+p.id);
 const body={title:'新版本商品',description:'更新后的商品说明',categoryId:'pc_digital',condition:'九成新',priceCents:7800,deliveryModes:['meetup','shipping'],images:[],version:detail.version};
 await seller.call('PATCH','/products/'+p.id,body,409);
 await clients.student5.post('/orders/'+o.id+'/actions/cancel');
 const updated=await seller.call('PATCH','/products/'+p.id,body);assert.equal(updated.status,'pending');
 await guest.get('/products/'+p.id,404);await approve('product',p.id);
 assert.equal((await guest.get('/products/'+p.id)).priceCents,7800);assert.equal((await clients.student5.get('/orders/'+o.id)).amountCents,5600);
 await seller.post('/products/'+p.id+'/off');await guest.get('/products/'+p.id,404);
});
test('隐藏内容的申诉恢复与有期限限制自动到期',async()=>{
 const author=clients.student2,p=await author.post('/posts',{title:'隐藏与恢复测试',content:'本内容用于测试处置后复核恢复。',categoryId:'cat_1',identityMode:'anonymous',images:[]});await approve('post',p.id);
 const report=await clients.student3.post('/reports',{targetType:'post',targetId:p.id,reason:'测试举报，需要人工核对'});
 const action=await clients.mod.post('/reports/'+report.id+'/handle',{action:'hide',reason:'暂时隐藏并等待复核'});
 await guest.get('/posts/'+p.id,404);const ap=await author.post('/appeals',{actionId:action.actionId,reason:'提供进一步说明，请复核恢复'});
 await clients.admin.post('/appeals/'+ap.id+'/handle',{decision:'approve',reason:'复核后恢复原发布状态'});assert.equal((await guest.get('/posts/'+p.id)).status,'published');
 const restriction=await clients.admin.post('/admin/users/'+author.user.id+'/restrict',{kind:'mute',reason:'到期测试',hours:1});
 const row=await db.one('SELECT restriction_id FROM moderation_actions WHERE id=?',[restriction.actionId]);await db.query('UPDATE restrictions SET ends_at=DATE_SUB(UTC_TIMESTAMP(),INTERVAL 1 MINUTE) WHERE id=?',[row.restriction_id]);
 assert(!(await author.get('/me')).user.restrictions.some(r=>r.id===row.restriction_id));
});
test('已结算售后退款校验卖家资金，余额不足时全量回滚',async()=>{
 const buyer=clients.student1,seller=clients.student2,p=await newProduct(seller,3000),o=await createOrder(p,buyer),before=(await buyer.get('/wallet')).balanceCents;
 await buyer.post('/orders/'+o.id+'/pay');await seller.post('/orders/'+o.id+'/actions/deliver');await buyer.post('/orders/'+o.id+'/actions/confirm');
 const balance=(await seller.get('/wallet')).balanceCents,drainProduct=await newProduct(clients.student5,balance),drain=await createOrder(drainProduct,seller);
 await seller.post('/orders/'+drain.id+'/pay');assert.equal((await seller.get('/wallet')).balanceCents,0);
 await buyer.post('/orders/'+o.id+'/actions/dispute',{reason:'交易完成后申请售后退款'});const d=(await clients.admin.get('/admin/disputes')).find(r=>r.order_id===o.id);
 await clients.admin.post('/admin/disputes/'+d.id,{decision:'refund',reason:'余额不足时应拒绝扣款'},409);
 assert.equal((await buyer.get('/orders/'+o.id)).status,'disputed');assert.equal((await seller.get('/wallet')).balanceCents,0);assert.equal((await buyer.get('/wallet')).balanceCents,before-3000);
 await seller.post('/orders/'+drain.id+'/actions/request-refund',{reason:'恢复测试托管资金'});await clients.student5.post('/orders/'+drain.id+'/actions/approve-refund');
 await clients.admin.post('/admin/disputes/'+d.id,{decision:'refund',reason:'卖家可用模拟余额充足，同意售后退款'});
 assert.equal((await buyer.get('/wallet')).balanceCents,before);assert.equal((await buyer.get('/orders/'+o.id)).status,'refunded');assert.equal((await seller.get('/wallet')).balanceCents,balance-3000);
});
test('数据库备份可恢复到空测试库，并排除旧会话',async()=>{
 const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');const {exportData}=require('../scripts/backup');
 const config=require('../src/config'),backup=path.join(config.root,'.runtime/restore-integration');fs.mkdirSync(backup,{recursive:true});
 const beforePosts=(await db.one('SELECT COUNT(*) count FROM posts')).count,beforeLedger=(await db.one('SELECT COUNT(*) count FROM ledger_entries')).count;
 fs.writeFileSync(path.join(backup,'data.sql'),await exportData(db));fs.copyFileSync(path.join(config.root,'database/schema.sql'),path.join(backup,'schema.sql'));
 assert.equal((await db.one('SELECT DATABASE() name')).name,'campus_wall_test');
 const conn=await db.executor.getConnection();try{await conn.query('SET FOREIGN_KEY_CHECKS=0');const[tables]=await conn.query('SHOW TABLES');for(const row of tables){const table=Object.values(row)[0];assert(/^[a-z_]+$/.test(table));await conn.query('DROP TABLE `'+table+'`');}}finally{await conn.query('SET FOREIGN_KEY_CHECKS=1');conn.release();}
 const result=spawnSync(process.execPath,[path.join(config.root,'scripts/restore.js'),backup,'--into-empty-database'],{cwd:config.root,env:{...process.env,DB_NAME:'campus_wall_test'},encoding:'utf8',windowsHide:true});
 assert.equal(result.status,0,result.stdout+' '+result.stderr);
 assert.equal((await db.one('SELECT COUNT(*) count FROM posts')).count,beforePosts);assert.equal((await db.one('SELECT COUNT(*) count FROM ledger_entries')).count,beforeLedger);assert.equal((await db.one('SELECT COUNT(*) count FROM sessions')).count,0);
 const duplicate=spawnSync(process.execPath,[path.join(config.root,'scripts/restore.js'),backup,'--into-empty-database'],{cwd:config.root,env:{...process.env,DB_NAME:'campus_wall_test'},encoding:'utf8',windowsHide:true});assert.equal(duplicate.status,1);assert.match(duplicate.stderr,/不为空/);
});
