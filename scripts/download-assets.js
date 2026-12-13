const fs=require('node:fs');const path=require('node:path');
const assets={
 'campus.jpg':'photo-1541339907198-e08756dedf3f',
 'library.jpg':'photo-1507842217343-583bb7270b66',
 'headphones.jpg':'photo-1546435770-a3e426bf472b',
 'books.jpg':'photo-1544947950-fa07a98d237f',
 'lamp.jpg':'photo-1507473885765-e6ed057f782c',
 'racket.jpg':'photo-1622279457486-62dcc4a431d6',
 'camera.jpg':'photo-1516035069371-29a1b244cc32',
 'bottle.jpg':'photo-1602143407151-7111542de6e8'
};
async function main(){
 const folder=path.resolve(__dirname,'../public/assets');fs.mkdirSync(folder,{recursive:true});
 const results=await Promise.allSettled(Object.entries(assets).map(async([name,photo])=>{
  const url='https://images.unsplash.com/'+photo+'?auto=format&fit=crop&w=1000&q=80';
  if(fs.existsSync(path.join(folder,name)))return {name,bytes:fs.statSync(path.join(folder,name)).size,url};
  const result=await fetch(url,{signal:AbortSignal.timeout(45000)});if(!result.ok)throw new Error(name+': '+result.status);
  const data=Buffer.from(await result.arrayBuffer());if(!result.headers.get('content-type')?.startsWith('image/'))throw new Error('Not an image: '+name);
  fs.writeFileSync(path.join(folder,name),data);return {name,bytes:data.length,url};
 }));
 fs.writeFileSync(path.join(folder,'credits.json'),JSON.stringify(results.map(r=>r.status==='fulfilled'?r.value:{error:r.reason.message}),null,2));
 results.forEach(r=>console.log(r.status==='fulfilled'?r.value.name+': '+r.value.bytes+' bytes':r.reason.message));
 if(results.some(r=>r.status==='rejected'))process.exitCode=1;
}
main();
