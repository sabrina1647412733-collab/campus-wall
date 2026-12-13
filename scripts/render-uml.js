const fs=require('node:fs');const path=require('node:path');const{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),folder=path.join(root,'docs/uml'),out=path.join(root,'docs/diagrams');fs.mkdirSync(out,{recursive:true});
const theme='\n!pragma layout smetana\n!theme plain\nskinparam defaultFontName Microsoft YaHei\nskinparam defaultFontSize 14\nskinparam backgroundColor white\nskinparam shadowing false\nskinparam dpi 170\nskinparam ArrowColor #55685a\nskinparam classBackgroundColor #f4f6f1\nskinparam classBorderColor #526956\nskinparam stateBackgroundColor #f4f6f1\nskinparam stateBorderColor #526956\n';
const titles={'analysis-classes':'领域分析类图','design-classes':'设计类与服务职责','state-post':'帖子状态图','state-product':'商品状态图','state-order':'订单状态图','sequence-verification':'模拟校园认证时序图','sequence-anonymous-chat':'匿名私信时序图','sequence-payment':'模拟付款与结算时序图','sequence-refund':'退款与争议时序图','er-main':'主要数据关联图','activity-post-review':'帖子发布与审核活动图','activity-comment-report':'评论举报与申诉活动图','use-cases':'校园墙核心用例图'};
const activities={
 'activity-post-review':`start\n:检查登录、认证与账号限制;\n:填写标题正文、图片、分类与身份;\n+while (内容校验通过?) is (否)\n+:提示修改并保留输入;\n+:修改内容;\n+endwhile (是)\n+if (保存草稿?) then (是)\n+:保存草稿和版本快照;\n+stop\n+else (否)\n+:保存待审核版本与审核任务;\n+endif\n+:版主读取当前版本;\n+if (任务与版本仍有效?) then (否)\n+:拒绝过期操作;\n+stop\n+else (是)\n+if (审核通过?) then (是)\n+:公开帖子;\n+else (否)\n+:退回修改或拒绝并保存理由;\n+endif\n+:通知作者并记录审计;\n+stop`,
 'activity-comment-report':`start\n+:检查帖子公开、认证与禁言状态;\n+:提交评论;\n+if (明确禁止内容?) then (是)\n+:拒绝并提示修改;\n+stop\n+else (否)\n+if (疑似敏感?) then (是)\n+:保存待审核评论;\n+:人工审核后公开或拒绝;\n+else (否)\n+:直接公开评论;\n+endif\n+endif\n+if (收到举报?) then (是)\n+:保存证据快照;\n+:审核人员判断并处置;\n+:通知相关用户并记录具体处罚;\n+if (作者提交一次申诉?) then (是)\n+:管理员复核对应处罚;\n+if (申诉通过?) then (是)\n+:仅撤销该处罚并恢复应恢复的状态;\n+else (否)\n+:保留处罚并解释原因;\n+endif\n+endif\n+endif\n+stop`
};
for(const filename of fs.readdirSync(folder).filter(n=>n.endsWith('.mmd'))){
 const name=filename.slice(0,-4);let source=fs.readFileSync(path.join(folder,filename),'utf8'),body;
 if(activities[name])body=activities[name].split('\n').map(s=>s.startsWith('+')?s.slice(1):s).join('\n');
 else if(source.startsWith('classDiagram'))body=source.replace(/^classDiagram\s*/, '');
 else if(source.startsWith('stateDiagram-v2')){
  body=source.replace(/^stateDiagram-v2\s*/, '');
  const states={draft:'草稿',pending:'待审核',returned:'退回修改',rejected:'已拒绝',published:'已发布',hidden:'已隐藏',deleted:'已删除',available:'在售',reserved:'已预订',sold:'已售出',off:'已下架',unpaid:'待付款',cancelled:'已关闭',paid:'已付款待交付',delivered:'已交付待确认',completed:'交易完成',refund_requested:'退款处理中',refunded:'已退款',disputed:'争议处理中'};
  const used=[...new Set([...body.matchAll(/\b[a-z_]+\b/g)].map(m=>m[0]).filter(s=>states[s]))];
  body=used.map(s=>'state "'+states[s]+'" as '+s).join('\n')+'\n'+body;
 }else if(source.startsWith('sequenceDiagram')){
  body=source.replace(/^sequenceDiagram\s*/, '').replace(/^(\s*)(actor|participant) (\w+) as (.+)$/gm,(_,space,type,alias,label)=>space+type+' "'+label+'" as '+alias).replace(/Note over /g,'note over ');
 }else if(source.startsWith('erDiagram')){
  body=source.replace(/^erDiagram\s*/, '');
  const names=[...new Set(body.split('\n').filter(s=>s.trim()).flatMap(s=>{const tokens=s.trim().split(/\s+/);return[tokens[0],tokens[2]];}))];
  body=names.map(n=>'entity '+n).join('\n')+'\n'+body;
 }else throw new Error('不支持的模型 '+name);
 const uml='@startuml\n'+theme+'title '+titles[name]+'\n'+body+'\n@enduml\n';fs.writeFileSync(path.join(folder,name+'.puml'),uml);
}
const useCase=path.join(folder,'use-cases.puml');let use=fs.readFileSync(useCase,'utf8');if(!use.includes('!pragma layout smetana')){use=use.replace('@startuml','@startuml'+theme+'title 校园墙核心用例图\n');fs.writeFileSync(useCase,use);}
const jar=process.env.PLANTUML_JAR||path.join(root,'.runtime/tools/plantuml.jar');if(!fs.existsSync(jar))throw new Error('请从 PlantUML 官网下载 jar，并设置 PLANTUML_JAR 或放入 .runtime/tools/plantuml.jar');
const result=spawnSync('java',['-jar',jar,'-charset','UTF-8','-tpng','-o',out,...fs.readdirSync(folder).filter(n=>n.endsWith('.puml')).map(n=>path.join(folder,n))],{encoding:'utf8',windowsHide:true,maxBuffer:10*1024*1024});
if(result.status!==0)throw new Error(result.stdout+'\n'+result.stderr);
console.log('已渲染 '+fs.readdirSync(out).filter(n=>n.endsWith('.png')).length+' 张 UML PNG。');
