const fs=require('node:fs');const path=require('node:path');const mysql=require('mysql2/promise');
const config=require('../src/config');
async function main(){
 const folder=process.argv[2];if(!folder||process.argv[3]!=='--into-empty-database')throw new Error('用法：node --env-file-if-exists=.env scripts/restore.js 备份目录 --into-empty-database。目标数据库必须已创建且为空。');
 const location=path.resolve(folder),schema=fs.readFileSync(path.join(location,'schema.sql'),'utf8'),data=fs.readFileSync(path.join(location,'data.sql'),'utf8');
 const db=await mysql.createConnection({...config.db,multipleStatements:true});
 try{const [tables]=await db.query('SHOW TABLES');if(tables.length)throw new Error('目标数据库不为空，拒绝覆盖；请配置一个新的空数据库。');
  await db.query(schema);await db.query(data);
  const source=path.join(location,'uploads'),dest=path.join(config.root,'uploads');
  if(fs.existsSync(source)){
   fs.mkdirSync(dest,{recursive:true});
   for(const name of fs.readdirSync(source)){
    if(!/^[a-f0-9-]+\.(png|jpg|webp)$/.test(name))throw new Error('备份中包含非预期上传文件');
    const from=path.join(source,name),to=path.join(dest,name);
    if(fs.existsSync(to)){if(!fs.readFileSync(from).equals(fs.readFileSync(to)))throw new Error('上传图片文件冲突：'+name);}
    else fs.copyFileSync(from,to,fs.constants.COPYFILE_EXCL);
   }
  }
  console.log('恢复完成。登录会话未恢复，请重新登录。');
 }finally{await db.end();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
