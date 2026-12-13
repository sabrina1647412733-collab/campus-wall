const {Database}=require('./db');
const config=require('./config');
const {createApp}=require('./app');
async function main(){
  const db=new Database();await db.query('SELECT 1');
  const {app,trade}=createApp(db);
  const server=app.listen(config.port,config.host,()=>console.log(`校园墙已启动：http://${config.host}:${config.port} （MySQL 本地课程版）`));
  server.on('error',error=>{console.error(error.code==='EADDRINUSE'?'端口已占用，请修改 .env 的 PORT。':error.message);db.close();process.exitCode=1;});
  const timer=setInterval(()=>trade.expire().catch(error=>console.error('订单过期处理失败：'+error.message)),30000);timer.unref();
  let stopping=false;
  const stop=()=>{if(stopping)return;stopping=true;clearInterval(timer);server.close(()=>db.close().then(()=>process.exit(0)));};
  process.on('SIGINT',stop);process.on('SIGTERM',stop);
}
main().catch(error=>{console.error('启动失败：'+error.message);process.exit(1);});
