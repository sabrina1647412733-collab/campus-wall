const express=require('express');
const multer=require('multer');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const config=require('./config');
const {Repository}=require('./repository');
const {AuthService}=require('./services/auth');
const {ContentService}=require('./services/content');
const {ModerationService}=require('./services/moderation');
const {MessagingService}=require('./services/messaging');
const {TradeService}=require('./services/trade');
const {AdminService}=require('./services/admin');
const {ensure,id,digest,AppError}=require('./domain');
function createApp(db){
  const app=express(),auth=new AuthService(db),content=new ContentService(db),moderation=new ModerationService(db),messaging=new MessagingService(db),trade=new TradeService(db),admin=new AdminService(db),repo=new Repository(db);
  app.disable('x-powered-by');
  app.use((req,res,next)=>{
    res.set({'X-Content-Type-Options':'nosniff','Referrer-Policy':'same-origin','X-Frame-Options':'DENY',
      'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"});
    if(req.path.startsWith('/api/'))res.set('Cache-Control','no-store');
    if(!['GET','HEAD','OPTIONS'].includes(req.method)&&req.headers.origin){
      try{ensure(new URL(req.headers.origin).host===req.headers.host,'请求来源不允许',403);}catch(error){return next(error);}
    }next();
  });
  const rates=new Map();
  app.use('/api',(req,res,next)=>{
    const key=req.socket.remoteAddress+':'+(req.path.startsWith('/auth/')?req.path:'general');
    const limit=req.path==='/auth/login'?30:req.path==='/auth/register'?15:1500;
    const now=Date.now();let r=rates.get(key);if(!r||r.until<now)r={count:0,until:now+60000};r.count++;rates.set(key,r);
    if(rates.size>5000)for(const[k,v]of rates)if(v.until<now)rates.delete(k);
    if(r.count>limit)return next(new AppError('操作过于频繁，请稍后重试',429));next();
  });
  app.use(express.json({limit:'256kb'}));
  app.use('/api',async(req,res,next)=>{
    try{
      const token=(req.headers.authorization||'').replace(/^Bearer /,'')||(/(?:^|;\s*)campus_session=([a-f0-9]+)/.exec(req.headers.cookie||'')||[])[1];
      if(token){const session=await db.one('SELECT s.csrf_token,u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>UTC_TIMESTAMP(3)',[digest(token)]);if(session){req.user=session;req.csrfToken=session.csrf_token;req.token=token;}}
      if(req.user&&!['GET','HEAD','OPTIONS'].includes(req.method)&&!['/auth/login','/auth/register'].includes(req.path))ensure(req.headers['x-csrf-token']===req.csrfToken,'会话校验失败，请刷新页面',403);
      next();
    }catch(e){next(e);}
  });
  const required=(req,res,next)=>{try{ensure(req.user,'请先登录',401);next();}catch(e){next(e);}};
  const run=fn=>async(req,res)=>res.json(await fn(req));
  app.use(['/api/admin','/api/reviews'],required,async(req,res,next)=>{try{repo.moderate(req.user);await repo.authorize(req.user,'manage');next();}catch(error){next(error);}});
  app.get('/api/health',run(async()=>{await db.query('SELECT 1');return {ok:true,database:'MySQL',version:'2.0.0'};}));
  app.get('/api/me',run(async r=>({user:await auth.profile(r.user),csrfToken:r.csrfToken||null})));
  app.post('/api/auth/register',run(r=>auth.register(r.body)));
  app.post('/api/auth/login',async(req,res)=>{
    const result=await auth.login(req.body);res.cookie('campus_session',result.token,{httpOnly:true,sameSite:'strict',secure:req.secure,maxAge:8*3600000,path:'/'});
    delete result.token;res.json(result);
  });
  app.post('/api/auth/logout',required,async(req,res)=>{await db.query('DELETE FROM sessions WHERE token_hash=?',[digest(req.token)]);res.clearCookie('campus_session',{path:'/'});res.json({message:'已退出登录'});});
  app.post('/api/auth/code',required,run(r=>auth.sendCode(r.user,r.body)));
  app.post('/api/auth/verify',required,run(r=>auth.verify(r.user,r.body)));
  app.patch('/api/profile',required,run(r=>auth.update(r.user,r.body)));
  app.post('/api/auth/password',required,run(r=>auth.password(r.user,r.body)));
  app.get('/api/categories',run(async r=>{const manage=r.query.all==='1'&&r.user?.role==='admin';return db.query('SELECT * FROM categories'+(manage?'':' WHERE enabled=1')+' ORDER BY kind,id');}));
  app.get('/api/posts',run(r=>content.listPosts(r.user,r.query)));
  app.get('/api/posts/:id',run(async r=>content.postView(await content.post(r.params.id,r.user),r.user,true)));
  app.post('/api/posts',required,run(r=>content.writePost(r.user,r.body)));
  app.patch('/api/posts/:id',required,run(r=>content.writePost(r.user,r.body,r.params.id)));
  app.post('/api/posts/:id/actions/:action',required,run(r=>content.postAction(r.user,r.params.id,r.params.action,r.body)));
  app.post('/api/posts/:id/comments',required,run(r=>content.comment(r.user,r.params.id,r.body)));
  app.delete('/api/comments/:id',required,run(r=>content.deleteComment(r.user,r.params.id)));
  app.get('/api/products',run(r=>content.listProducts(r.user,r.query)));
  app.get('/api/products/:id',run(r=>content.product(r.params.id,r.user)));
  app.post('/api/products',required,run(r=>content.writeProduct(r.user,r.body)));
  app.patch('/api/products/:id',required,run(r=>content.writeProduct(r.user,r.body,r.params.id)));
  app.post('/api/products/:id/off',required,run(r=>content.offProduct(r.user,r.params.id)));
  app.get('/api/reviews',required,run(r=>moderation.reviewList(r.user)));
  app.post('/api/reviews/:id',required,run(r=>moderation.review(r.user,r.params.id,r.body)));
  app.get('/api/reports',required,run(r=>moderation.reports(r.user)));
  app.post('/api/reports',required,run(r=>moderation.report(r.user,r.body)));
  app.post('/api/reports/:id/handle',required,run(r=>moderation.handleReport(r.user,r.params.id,r.body)));
  app.get('/api/actions',required,run(r=>moderation.actions(r.user)));
  app.get('/api/appeals',required,run(r=>moderation.appeals(r.user)));
  app.post('/api/appeals',required,run(r=>moderation.appeal(r.user,r.body)));
  app.post('/api/appeals/:id/handle',required,run(r=>moderation.decideAppeal(r.user,r.params.id,r.body)));
  app.get('/api/conversations',required,run(r=>messaging.list(r.user)));
  app.post('/api/conversations',required,run(r=>messaging.start(r.user,r.body)));
  app.get('/api/conversations/:id/messages',required,run(r=>messaging.messages(r.user,r.params.id,r.query)));
  app.post('/api/conversations/:id/messages',required,run(r=>messaging.send(r.user,r.params.id,r.body)));
  app.post('/api/conversations/:id/read',required,run(r=>messaging.read(r.user,r.params.id)));
  app.post('/api/conversations/:id/block',required,run(r=>messaging.block(r.user,r.params.id,r.body.active!==false)));
  app.get('/api/orders',required,run(r=>trade.list(r.user,r.query)));
  app.post('/api/orders',required,run(r=>trade.create(r.user,r.body)));
  app.get('/api/orders/:id',required,run(r=>trade.detail(r.user,r.params.id)));
  app.post('/api/orders/:id/pay',required,run(r=>trade.pay(r.user,r.params.id)));
  app.post('/api/orders/:id/actions/:action',required,run(r=>trade.action(r.user,r.params.id,r.params.action,r.body)));
  app.get('/api/wallet',required,run(r=>trade.wallet(r.user)));
  app.post('/api/wallet/topup',required,run(r=>trade.topup(r.user,r.body)));
  app.get('/api/notifications',required,run(r=>admin.notifications(r.user,r.query)));
  app.post('/api/notifications/read',required,run(r=>admin.readNotifications(r.user,r.body)));
  app.get('/api/admin/stats',required,run(r=>admin.stats(r.user)));
  app.get('/api/admin/users',required,run(r=>admin.users(r.user)));
  app.patch('/api/admin/users/:id/role',required,run(r=>admin.role(r.user,r.params.id,r.body)));
  app.post('/api/admin/users/:id/restrict',required,run(r=>admin.restrict(r.user,r.params.id,r.body)));
  app.post('/api/admin/trace',required,run(r=>admin.trace(r.user,r.body)));
  app.get('/api/admin/audit',required,run(r=>admin.audit(r.user,r.query)));
  app.post('/api/admin/categories',required,run(r=>admin.categories(r.user,r.body)));
  app.patch('/api/admin/categories/:id',required,run(r=>admin.categories(r.user,r.body,r.params.id)));
  app.get('/api/admin/words',required,run(r=>admin.words(r.user)));
  app.post('/api/admin/words',required,run(r=>admin.word(r.user,r.body)));
  app.patch('/api/admin/words/:id',required,run(r=>admin.word(r.user,r.body,r.params.id)));
  app.get('/api/admin/disputes',required,run(r=>trade.disputes(r.user)));
  app.post('/api/admin/disputes/:id',required,run(r=>trade.resolve(r.user,r.params.id,r.body)));
  const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:5*1024*1024,files:6}});
  const uploadFolder=path.join(config.root,'uploads');fs.mkdirSync(uploadFolder,{recursive:true});
  app.post('/api/media',required,upload.array('images',6),async(req,res)=>{
    await repo.authorize(req.user);ensure(req.files?.length,'请选择图片');
    const prepared=req.files.map(file=>{
      const b=file.buffer;let mime,extension;
      if(b.length>=8&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))){mime='image/png';extension='png';}
      else if(b.length>=4&&b[0]===255&&b[1]===216&&b[2]===255){mime='image/jpeg';extension='jpg';}
      else if(b.length>=12&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'){mime='image/webp';extension='webp';}
      ensure(mime&&file.mimetype===mime,'仅支持内容与格式一致的 PNG、JPEG、WebP 图片');
      const value=id();return {id:value,mime,filename:value+'.'+extension,buffer:b};
    });
    try{
      await db.transaction(async tx=>{for(const f of prepared){await fs.promises.writeFile(path.join(uploadFolder,f.filename),f.buffer,{flag:'wx'});await tx.query('INSERT INTO media_assets(id,owner_id,filename,mime_type,size_bytes) VALUES(?,?,?,?,?)',[f.id,req.user.id,f.filename,f.mime,f.buffer.length]);}});
    }catch(error){for(const f of prepared)await fs.promises.unlink(path.join(uploadFolder,f.filename)).catch(()=>{});throw error;}
    res.json({images:prepared.map(f=>'/media/'+f.id)});
  });
  app.delete('/api/media/:id',required,async(req,res)=>{
    const f=await db.one('SELECT * FROM media_assets WHERE id=? AND owner_id=?',[req.params.id,req.user.id]);ensure(f,'图片不存在',404);
    const url='/media/'+f.id;
    const used=await db.one('SELECT (SELECT COUNT(*) FROM posts WHERE JSON_CONTAINS(images,JSON_QUOTE(?)))+(SELECT COUNT(*) FROM products WHERE JSON_CONTAINS(images,JSON_QUOTE(?))) count',[url,url]);
    ensure(!used.count,'图片已用于内容，不能直接删除');await db.query('DELETE FROM media_assets WHERE id=?',[f.id]);await fs.promises.unlink(path.join(uploadFolder,f.filename)).catch(()=>{});res.json({message:'已删除'});
  });
  // Upload access is checked against the linked content, including moderation and ownership.
  app.get('/media/:id',async(req,res)=>{
    const token=(/(?:^|;\s*)campus_session=([a-f0-9]+)/.exec(req.headers.cookie||'')||[])[1];let viewer=null;
    if(token)viewer=await db.one('SELECT u.* FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token_hash=? AND s.expires_at>UTC_TIMESTAMP(3)',[digest(token)]);
    const media=await db.one('SELECT * FROM media_assets WHERE id=?',[req.params.id]);ensure(media,'图片不存在',404);
    const url='/media/'+media.id;
    const visible=await db.one("SELECT (SELECT COUNT(*) FROM posts WHERE status='published' AND JSON_CONTAINS(images,JSON_QUOTE(?)))+(SELECT COUNT(*) FROM products WHERE status IN('available','reserved','sold') AND JSON_CONTAINS(images,JSON_QUOTE(?))) count",[url,url]);
    ensure(visible.count||viewer?.id===media.owner_id||['moderator','admin'].includes(viewer?.role),'图片当前不可见',404);
    res.set({'Content-Type':media.mime_type,'Cache-Control':'private, no-store'});res.sendFile(path.join(uploadFolder,media.filename));
  });
  app.use('/api',(req,res)=>res.status(404).json({error:'接口不存在'}));
  app.use(express.static(path.join(config.root,'public'),{index:'index.html'}));
  app.use((error,req,res,next)=>{
    if(res.headersSent)return next(error);
    let status=error.status||400,message=error.message;
    if(error.code==='ER_DUP_ENTRY'){status=409;message='该记录已经存在，请勿重复提交';}
    else if(error.code==='LIMIT_FILE_SIZE'){status=400;message='单张图片不能超过 5 MB';}
    else if(error.code==='ER_LOCK_DEADLOCK'||error.code==='ER_LOCK_WAIT_TIMEOUT'){status=409;message='数据正在更新，请稍后重试';}
    else if(error.sql||(!error.status&&!error.code&&!(error instanceof SyntaxError))){status=500;message='服务暂时不可用，请稍后重试';console.error(error.stack);}
    res.status(Math.min(599,Math.max(400,status))).json({error:message});
  });
  return {app,trade};
}
module.exports={createApp};
