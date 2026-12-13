const fs=require('node:fs');const path=require('node:path');const mysql=require('mysql2');
const {Database}=require('../src/db');const config=require('../src/config');
async function exportData(db){
 return db.transaction(async tx=>{
  const rows=await tx.query('SHOW TABLES'),tables=rows.map(r=>Object.values(r)[0]);
  let sql='-- Campus Wall data backup, UTC timestamps. Restore only into an EMPTY schema.\nSET FOREIGN_KEY_CHECKS=0;\nSTART TRANSACTION;\n';
  for(const table of tables){
   if(!/^[a-z_]+$/.test(table))throw new Error('非法表名');
   const data=await tx.query('SELECT * FROM `'+table+'`');
   // Active sessions and pending verification codes are intentionally not copied.
   if(['sessions','verification_codes'].includes(table))continue;
   for(const row of data){const keys=Object.keys(row);sql+='INSERT INTO `'+table+'` ('+keys.map(k=>'`'+k+'`').join(',')+') VALUES ('+keys.map(k=>mysql.escape(row[k]!==null&&typeof row[k]==='object'?JSON.stringify(row[k]):row[k])).join(',')+');\n';}
  }
  return sql+'COMMIT;\nSET FOREIGN_KEY_CHECKS=1;\n';
 });
}
async function main(){
 const folder=path.join(config.root,'.runtime/backups',new Date().toISOString().replace(/[:.]/g,'-'));fs.mkdirSync(folder,{recursive:true});
 const db=new Database();try{
  const sql=await exportData(db);fs.writeFileSync(path.join(folder,'data.sql'),sql);
  fs.copyFileSync(path.join(config.root,'database/schema.sql'),path.join(folder,'schema.sql'));
  const source=path.join(config.root,'uploads');if(fs.existsSync(source))fs.cpSync(source,path.join(folder,'uploads'),{recursive:true,errorOnExist:true});
  fs.writeFileSync(path.join(folder,'manifest.json'),JSON.stringify({version:2,database:config.db.database,createdAt:new Date().toISOString(),sessionsExcluded:true},null,2));
  console.log('备份已保存：'+folder);return folder;
 }finally{await db.close();}
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={exportData};
