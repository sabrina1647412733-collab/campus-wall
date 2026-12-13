const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const net = require('node:net');
const { spawn, spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
// MySQL on Windows can fail silently when --init-file contains a non-ASCII path.
// Keep this checkout's private instance in an ASCII user-local directory.
const runtime = process.platform === 'win32'
  ? path.join(process.env.LOCALAPPDATA || path.join(require('node:os').homedir(), 'AppData/Local'), 'CampusWall', crypto.createHash('sha256').update(root).digest('hex').slice(0,12))
  : path.join(root, '.runtime');
fs.mkdirSync(runtime, { recursive: true });
fs.mkdirSync(path.join(root,'.runtime'),{recursive:true});
fs.writeFileSync(path.join(root,'.runtime/runtime-path.txt'),runtime);
const configFile = path.join(root, '.env');
function envValue(value) { return JSON.stringify(String(value)); }
async function connectable(port) {
  return new Promise(resolve => { const s = net.connect({ port, host: '127.0.0.1' }); s.once('connect', () => { s.destroy(); resolve(true); }); s.once('error', () => resolve(false)); });
}
async function main() {
  const supplied = fs.existsSync(configFile);
  if (!supplied) {
    const password = crypto.randomBytes(24).toString('hex');
    fs.writeFileSync(configFile, `HOST=127.0.0.1\nPORT=3100\nDB_HOST=127.0.0.1\nDB_PORT=3307\nDB_USER=campus_wall_app\nDB_PASSWORD=${password}\nDB_NAME=campus_wall\nLOCAL_MYSQL=1\n`);
  }
  process.loadEnvFile(configFile);
  let mysqlProcess;
  const owned = process.env.LOCAL_MYSQL === '1';
  if (owned && !await connectable(Number(process.env.DB_PORT))) {
    const candidates = [process.env.MYSQL_BIN, 'C:\\Program Files\\MySQL\\MySQL Server 8.0\\bin', 'C:\\Program Files\\MySQL\\MySQL Server 8.4\\bin'].filter(Boolean);
    const bin = candidates.find(p => fs.existsSync(path.join(p, 'mysqld.exe')));
    if (!bin) throw new Error('未找到 MySQL。请安装 MySQL 8.0+，或在 .env 中配置已有数据库连接。');
    const mysqld = path.join(bin, 'mysqld.exe');
    const data = path.join(runtime, 'mysql-data');
    if (!fs.existsSync(path.join(data, 'auto.cnf'))) {
      console.log('正在初始化校园墙独立数据库目录，不修改已有 MySQL 服务…');
      const init = spawnSync(mysqld, ['--no-defaults', '--initialize-insecure', '--basedir=' + path.dirname(bin), '--datadir=' + data, '--console'], { windowsHide: true, encoding: 'utf8' });
      if (init.status !== 0) throw new Error('MySQL 初始化失败：' + init.stderr.slice(-1500));
    }
    const initFile = path.join(runtime, 'mysql-init.sql');
    if (!fs.existsSync(initFile)) {
      const adminPassword = crypto.randomBytes(32).toString('hex');
      const appPassword = process.env.DB_PASSWORD;
      if (!/^[a-zA-Z0-9]+$/.test(appPassword)) throw new Error('独立实例初始化请使用字母数字数据库密码');
      fs.writeFileSync(initFile, `ALTER USER 'root'@'localhost' IDENTIFIED BY '${adminPassword}';\nCREATE DATABASE IF NOT EXISTS campus_wall CHARACTER SET utf8mb4;\nCREATE DATABASE IF NOT EXISTS campus_wall_test CHARACTER SET utf8mb4;\nCREATE USER IF NOT EXISTS 'campus_wall_app'@'127.0.0.1' IDENTIFIED BY '${appPassword}';\nGRANT ALL ON campus_wall.* TO 'campus_wall_app'@'127.0.0.1';\nGRANT ALL ON campus_wall_test.* TO 'campus_wall_app'@'127.0.0.1';\n`);
    }
    const log = fs.openSync(path.join(runtime, 'mysql.log'), 'a');
    mysqlProcess = spawn(mysqld, ['--no-defaults', '--basedir=' + path.dirname(bin), '--datadir=' + data,
      '--port=' + process.env.DB_PORT, '--bind-address=127.0.0.1', '--mysqlx=OFF', '--init-file=' + initFile, '--console'],
      { windowsHide: true, stdio: ['ignore', log, log] });
    for (let tries = 0; !await connectable(Number(process.env.DB_PORT)); tries++) {
      if (mysqlProcess.exitCode !== null || tries > 60) throw new Error('独立 MySQL 启动失败，请检查 .runtime/mysql.log');
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }
  const init = spawnSync(process.execPath, [path.join(root, 'scripts/init-db.js')], { cwd: root, env: process.env, windowsHide: true, stdio: 'inherit' });
  if (init.status !== 0) { mysqlProcess?.kill(); process.exit(init.status || 1); }
  const server = spawn(process.execPath, [path.join(root, 'src/server.js')], { cwd: root, env: process.env, windowsHide: true, stdio: 'inherit' });
  const stop = () => { server.kill(); mysqlProcess?.kill(); };
  process.on('SIGINT', stop); process.on('SIGTERM', stop);
  server.on('exit', code => { mysqlProcess?.kill(); process.exit(code || 0); });
}
main().catch(error => { console.error(error.message); process.exit(1); });
