const fs=require('node:fs');const path=require('node:path');
const {Database}=require('../src/db');const config=require('../src/config');
const tableNotes={users:'账号、公开昵称与受保护的认证信息',anonymous_identities:'固定匿名标识与后台用户关联',sessions:'持久化会话、CSRF 与到期时间',verification_codes:'模拟认证验证码摘要及尝试次数',restrictions:'禁言、封禁、交易限制的期限与撤销记录',categories:'帖子或商品分类与启停状态',posts:'帖子当前版本、身份与审核状态',post_revisions:'帖子各版本的内容快照',comments:'评论、回复、身份与可见状态',reactions:'点赞或收藏的唯一关联',products:'单件二手商品、价格及交付方式',product_revisions:'商品版本快照',review_tasks:'绑定具体版本的审核任务',wallets:'模拟可用余额，单位分',orders:'订单、商品快照、交付信息和托管金额',payments:'每个订单唯一的付款记录',refunds:'每个订单唯一的全额退款记录',ledger_entries:'不可覆盖的业务收支流水与变动后余额',disputes:'交易争议、双方说明和裁决',conversations:'普通或匿名会话的身份模式',conversation_members:'会话成员标识与已读时间',messages:'私信内容，读取需校验会话成员',blocks:'按真实账户生效的拉黑关系',reports:'举报对象与证据快照',moderation_actions:'具体处罚及对应限制',appeals:'针对一项处罚的一次申诉',notifications:'通知内容与未读状态',sensitive_words:'禁止发布或转审核规则',audit_logs:'管理与关键业务操作记录',media_assets:'上传文件归属、类型及大小'};
const clean=v=>String(v??'').replaceAll('|','\\|').replaceAll('\n',' ');
async function main(){
 const db=new Database();try{
  fs.mkdirSync(path.join(config.root,'docs'),{recursive:true});
  const columns=await db.query('SELECT TABLE_NAME,COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT,COLUMN_KEY FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? ORDER BY TABLE_NAME,ORDINAL_POSITION',[config.db.database]);
  const keys=await db.query('SELECT TABLE_NAME,COLUMN_NAME,REFERENCED_TABLE_NAME,REFERENCED_COLUMN_NAME FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=? AND REFERENCED_TABLE_NAME IS NOT NULL',[config.db.database]);
  const tables=[...new Set(columns.map(c=>c.TABLE_NAME))];
  let doc='# 校园墙数据库设计与数据字典\n\n由实际运行的 MySQL 表结构生成，金额统一使用整数分，DATETIME 字段统一存储 UTC。JSON 字段保存图片列表、标签、内容快照和交付详情，具有固定查询关系的实体使用独立表。\n\n实际表数：'+tables.length+'。\n\n';
  for(const table of tables){doc+='## '+table+'\n\n'+(tableNotes[table]||'业务数据')+'\n\n| 字段 | 类型 | 可空 | 键 | 默认值 |\n|---|---|---|---|---|\n';for(const c of columns.filter(c=>c.TABLE_NAME===table))doc+='| '+[c.COLUMN_NAME,c.COLUMN_TYPE,c.IS_NULLABLE,c.COLUMN_KEY,c.COLUMN_DEFAULT].map(clean).join(' | ')+' |\n';doc+='\n';}
  doc+='## 外键关系\n\n| 从表 | 字段 | 主表 | 主键 |\n|---|---|---|---|\n'+keys.map(k=>'| '+[k.TABLE_NAME,k.COLUMN_NAME,k.REFERENCED_TABLE_NAME,k.REFERENCED_COLUMN_NAME].map(clean).join(' | ')+' |').join('\n');
  doc+='\n\n举报目标和审核目标采用受控的多态目标编号，由业务层验证存在性、归属和可见性；不是数据库外键。订单托管余额位于 orders.escrow_cents，未额外创建冗余托管账户表。物流与当面交付详情位于 orders.delivery。\n';
  fs.writeFileSync(path.join(config.root,'docs/数据库设计与数据字典.md'),doc);
  const source=fs.readFileSync(path.join(config.root,'src/app.js'),'utf8');
  const routes=[...source.matchAll(/app\.(get|post|patch|delete)\('([^']+)'/g)].map(m=>[m[1].toUpperCase(),m[2]]);
  let api='# 校园墙接口清单\n\n由 src/app.js 的实际路由声明生成。\n\n除游客浏览、注册和登录外，业务操作需要登录；认证后的写操作需要 X-CSRF-Token。登录通过 HttpOnly、SameSite=Strict Cookie 保持会话。内容与交易操作另行检查认证状态、账号限制、归属与当前状态。\n\n| 方法 | 路径 | 访问范围 |\n|---|---|---|\n';
  for(const[method,url]of routes){let scope='已登录，具体对象按归属校验';if(url.startsWith('/api/admin/'))scope=url.endsWith('/stats')?'版主或管理员':'管理员';else if(url.includes('/reviews')||(url==='/api/reports'&&method==='GET')||url.includes('/reports/:id/handle'))scope='版主或管理员';else if(url.includes('/appeals/:id/handle'))scope='管理员';else if((method==='GET'&&['/api/health','/api/me','/api/categories','/api/posts','/api/posts/:id','/api/products','/api/products/:id','/media/:id'].includes(url))||['/api/auth/register','/api/auth/login'].includes(url))scope='允许游客访问，私有内容仍校验权限';api+='| '+method+' | `'+url+'` | '+scope+' |\n';}
  api+='\n## 常用请求示例\n\n创建帖子字段：title、content、categoryId、identityMode（normal/anonymous）、tags、images、draft。修改时额外提供 version。\n\n创建商品字段：title、description、categoryId、priceCents、condition、deliveryModes（meetup/shipping）、images、draft；修改需 version。\n\n创建订单字段：productId、deliveryMode、delivery；当面交付填写 place、time，物流填写 recipient、phone、address。商品与金额快照由服务端读取。\n\n付款不接受客户端金额。退款、交付、确认、争议使用 orders/:id/actions/:action，action 取 cancel、deliver、confirm、request-refund、approve-refund、reject-refund、dispute、respond。\n\nGET 列表通常支持 page、pageSize，单页最大 40。校园帖子支持 sort、category、q 和 view（mine/favorites）。私信历史分页按最近消息倒序分组、每组内部按时间正序展示。\n\n所有错误返回 JSON 的 error 字段。400 为校验失败，401 为未登录，403 为无权，404 为不存在或不可见，409 为状态冲突或重复记录，429 为频率限制。\n';
  fs.writeFileSync(path.join(config.root,'docs/接口清单.md'),api);console.log('已从实际结构生成 '+tables.length+' 张表的数据字典与 '+routes.length+' 个接口的清单。');
 }finally{await db.close();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
