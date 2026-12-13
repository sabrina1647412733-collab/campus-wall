// Rebuilds only the explicitly named disposable test database to generate hand-in SQL.
process.env.DB_NAME='campus_wall_test';
const fs=require('node:fs');const path=require('node:path');
const {Database}=require('../src/db');const {initialize}=require('./init-db');const {exportData}=require('./backup');
async function main(){
 if(process.argv[2]!=='--rebuild-test-db')throw new Error('需要 --rebuild-test-db；此命令只清理 campus_wall_test 测试库');
 const db=new Database();try{
  if((await db.one('SELECT DATABASE() name')).name!=='campus_wall_test')throw new Error('拒绝操作非测试数据库');
  const conn=await db.executor.getConnection();try{
   await conn.query('SET FOREIGN_KEY_CHECKS=0');const [tables]=await conn.query('SHOW TABLES');
   for(const row of tables){const name=Object.values(row)[0];if(!/^[a-z_]+$/.test(name))throw new Error('非法表名');await conn.query('DROP TABLE `'+name+'`');}
  }finally{await conn.query('SET FOREIGN_KEY_CHECKS=1');conn.release();}
  await initialize(db);fs.writeFileSync(path.join(__dirname,'../database/seed.sql'),await exportData(db));console.log('已导出演示初始数据 database/seed.sql，未修改主库。');
 }finally{await db.close();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
