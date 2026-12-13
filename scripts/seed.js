const {id,passwordHash}=require('../src/domain');
const {Repository}=require('../src/repository');
const {createSeedData}=require('../fixtures/legacy-seed');
async function seed(db){
  const data=createSeedData(), hash=await passwordHash('Campus123!');
  await db.transaction(async tx=>{
    const repo=new Repository(tx),map=new Map();
    let index=0;
    for(const old of data.users){
      const value=id();map.set(old.id,value);index++;
      const nickname=['林同学','陈同学','许同学','周同学','陆同学','校园版主','审核小助手','校园管理员'][index-1]||'同学'+index;
      await tx.query('INSERT INTO users(id,username,password_hash,nickname,real_name,student_id,role,verified,bio) VALUES(?,?,?,?,?,?,?,?,?)',
        [value,old.username,hash,nickname,'演示姓名'+index,'20260000'+String(index).padStart(2,'0'),old.role,1,'记录校园生活，分享身边的小美好。']);
      await tx.query('INSERT INTO anonymous_identities(user_id,public_id,nickname) VALUES(?,?,?)',[value,id(),['匿名梧桐','匿名晚风','匿名晨雾','匿名纸飞机','匿名青柠','匿名松林','匿名溪水','匿名星海'][index-1]||'匿名同学'+index]);
      await tx.query('INSERT INTO wallets(user_id) VALUES(?)',[value]);
      await repo.ledger(value,100000,'initial','initial:'+value);
    }
    for(const c of data.categories)await tx.query('INSERT INTO categories(id,name,kind) VALUES(?,?,?)',[c.id,c.name,'post']);
    const productCategories=[['pc_digital','数码电子'],['pc_books','书籍教材'],['pc_life','生活用品'],['pc_sport','运动户外']];
    for(const c of productCategories)await tx.query('INSERT INTO categories(id,name,kind) VALUES(?,?,?)',[...c,'product']);
    let postIndex=0;
    for(const old of data.posts){
      postIndex++;
      const status=old.status==='removed'?'deleted':old.status==='returned'?'returned':old.status;
      const titles=['图书馆三楼，发现一个安静的自习角落','在二号教学楼附近寻找校园卡','摄影协会招新，周五一起聊聊镜头里的世界','计算机二级备考资料整理','食堂三楼的新窗口值得一试','周末的羽毛球搭子在哪里','寻找一把带小熊挂件的深蓝雨伞','今晚的人工智能讲座，记得提前入场','关于校园勤工助学岗位的咨询','一起组队准备高数期末复习','傍晚的校园，刚好遇见好天气','体育馆门口捡到一串蓝色钥匙'];
      const images=postIndex===11?['/assets/campus.jpg']:postIndex===3?['/assets/library.jpg']:[];
      const created=old.createdAt.slice(0,23).replace('T',' ');
      await tx.query('INSERT INTO posts(id,author_id,title,content,identity_mode,category_id,tags,images,status,review_note,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
        [old.id,map.get(old.authorId),titles[postIndex-1]||old.content.slice(0,35),old.content,old.identityMode==='anonymous'?'anonymous':'normal',old.categoryId,JSON.stringify(postIndex===11?['校园摄影','秋日记录']:[]),JSON.stringify(images),status,old.reviewNote||'',created,created]);
      await tx.query('INSERT INTO post_revisions(id,post_id,version,snapshot) VALUES(?,?,?,?)',[id(),old.id,1,JSON.stringify({title:titles[postIndex-1]||old.content.slice(0,35),content:old.content,images})]);
      if(status==='pending')await repo.task('post',old.id,1);
      for(const liker of old.likes)if(map.has(liker))await tx.query('INSERT IGNORE INTO reactions(user_id,post_id,kind) VALUES(?,?,?)',[map.get(liker),old.id,'like']);
      for(const c of old.comments)await tx.query('INSERT INTO comments(id,post_id,author_id,content,identity_mode,status,created_at) VALUES(?,?,?,?,?,?,?)',[c.id,old.id,map.get(c.authorId),c.content,'normal','published',c.createdAt.slice(0,23).replace('T',' ')]);
    }
    const studentIds=[...map.entries()].filter(([k])=>k.startsWith('u_student')).map(([,v])=>v);
    const items=[
      ['九成新无线耳机','降噪功能正常，耳罩已清洁。支持当面试听，附原装充电线。',12000,'pc_digital','headphones.jpg'],
      ['英文诗集 Milk and Honey','英文诗集一本，适合课余阅读，书页完整，有少量阅读痕迹。',1800,'pc_books','books.jpg'],
      ['宿舍护眼台灯','三档调光，无频闪，宿舍桌面使用很合适。',4500,'pc_life','lamp.jpg'],
      ['入门网球拍','适合课余入门练习，拍框完整，支持当面检查。',6000,'pc_sport','racket.jpg'],
      ['入门单反相机','机身成色良好，含套机镜头和相机包，欢迎当面验机。',98000,'pc_digital','camera.jpg'],
      ['闲置保温杯','容量 500ml，保温正常，仅用于装白水，已清洁。',2500,'pc_life','bottle.jpg']
    ];
    for(let i=0;i<items.length;i++){
      const [title,description,price,category,image]=items[i],value='product_'+(i+1),seller=studentIds[(i+1)%studentIds.length];
      await tx.query('INSERT INTO products(id,seller_id,title,description,category_id,condition_label,price_cents,images,delivery_modes,status) VALUES(?,?,?,?,?,?,?,?,?,?)',
        [value,seller,title,description,category,i%2?'八成新':'九成新',price,JSON.stringify(['/assets/'+image]),JSON.stringify(['meetup','shipping']),'available']);
      await tx.query('INSERT INTO product_revisions(id,product_id,version,snapshot) VALUES(?,?,?,?)',[id(),value,1,JSON.stringify({title,description,priceCents:price})]);
    }
    const admin=map.get('u_admin'),mod=map.get('u_moderator'),student4=map.get('u_student4');
    const restriction=id(),action=id();
    await tx.query("INSERT INTO restrictions(id,user_id,kind,reason,ends_at) VALUES(?,?,'mute','演示禁言：重复发布不当内容',DATE_ADD(UTC_TIMESTAMP(),INTERVAL 1 DAY))",[restriction,student4]);
    await tx.query("INSERT INTO moderation_actions(id,actor_id,user_id,target_type,target_id,action,reason,restriction_id) VALUES(?,?,?,'post','p_09','mute','演示禁言：重复发布不当内容',?)",[action,mod,student4,restriction]);
    await tx.query("INSERT INTO sensitive_words(id,word,level) VALUES(?,?,'review'),(?,?,'review'),(?,?,'block')",[id(),'未经证实',id(),'疑似广告',id(),'禁止词演示']);
    for(const user of studentIds)await repo.notify(user,'system','欢迎来到校园墙','这里是本地课程演示。帖子审核后公开，钱包使用模拟余额。');
    const c=id(),a=studentIds[0],b=studentIds[1];
    await tx.query("INSERT INTO conversations(id,pair_key,identity_mode,source_post_id) VALUES(?,?,'anonymous','p_02')",[c,[a,b].sort().join(':')+':anonymous']);
    for(const user of [a,b])await tx.query('INSERT INTO conversation_members(conversation_id,user_id,member_id) VALUES(?,?,?)',[c,user,id()]);
    await tx.query('INSERT INTO messages(id,conversation_id,sender_id,content) VALUES(?,?,?,?)',[id(),c,b,'我路过二号教学楼时会帮忙留意，你可以问问失物招领处。']);
    await repo.audit(admin,'初始化演示数据','system','seed',{version:2,users:data.users.length,posts:data.posts.length});
  });
}
module.exports={seed};
