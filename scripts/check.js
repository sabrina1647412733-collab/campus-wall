const fs=require('node:fs');const path=require('node:path');const {spawnSync}=require('node:child_process');
let failed=false,count=0;
function walk(folder){for(const entry of fs.readdirSync(folder,{withFileTypes:true})){const p=path.join(folder,entry.name);if(entry.isDirectory())walk(p);else if(p.endsWith('.js')){count++;const r=spawnSync(process.execPath,['--check',p],{encoding:'utf8'});if(r.status){failed=true;console.error(r.stderr);}}}}
for(const folder of ['src','public','scripts','tests'])if(fs.existsSync(folder))walk(folder);
console.log(`已检查 ${count} 个 JavaScript 文件。`);process.exitCode=failed?1:0;
