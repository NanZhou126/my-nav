/* No build or install. Refresh only local asset fingerprints after editing JS/CSS. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const root=path.join(__dirname,'..'),entry=path.join(root,'index.html');const before=fs.readFileSync(entry,'utf8');
let after=before;
for(const f of ['navigation.css','navigation.js']){
 const p='./assets/'+f,hash=createHash('sha256').update(fs.readFileSync(path.join(root,p))).digest('hex').slice(0,12);
 const reference=new RegExp(p.replace(/[.*+?^\$\{\}()|[\]\\]/g,'\\$&')+'\\?v=[a-zA-Z0-9]+','g');
 if((after.match(reference)||[]).length!==1)throw Error('Missing or ambiguous reference: '+p);after=after.replace(reference,p+'?v='+hash);
}if(after!==before)fs.writeFileSync(entry,after);console.log(after===before?'静态资源版本已一致。':'已更新首页的静态资源版本。');
