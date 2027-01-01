'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const ROOT=path.resolve(process.env.NAV_ROOT||path.join(__dirname,'..'));
const HOME='https://nav.test/',ORIGIN=new URL(HOME).origin,DATA='/data/nav_data.json';
const hash=b=>createHash('sha256').update(b).digest('hex');
function loadDriver(){
 const supplied=process.env.NAV_PLAYWRIGHT_MODULE;
 if(supplied){assert.ok(path.isAbsolute(supplied),'NAV_PLAYWRIGHT_MODULE must be an absolute module path');return require(supplied);}
 // Prefer the package that is already installed. No downloads or npx.
 try{return require('playwright-core');}catch(e){if(e.code!=='MODULE_NOT_FOUND')throw e;}
 return require('playwright');
}
function publicLocation(url){
 try{const u=new URL(url);return u.origin+u.pathname;}catch{return '(invalid URL)';}
}
async function sandboxEvidence(){
 if(process.platform!=='linux')return {checked:false,reason:'OS is not Linux; inspect through native QA'};
 // Read process metadata only, then inspect flags/status exclusively in this test's own descendants.
 const rows=require('node:child_process').execFileSync('ps',['-eo','pid=,ppid=,comm='],{encoding:'utf8'}).trim().split('\n').map(l=>l.trim().split(/\s+/,3));
 const seen=new Set(),pending=[process.pid],evidence=[];
 while(pending.length){
  const pid=pending.pop();if(seen.has(pid))continue;seen.add(pid);
  for(const row of rows)if(Number(row[1])===pid)pending.push(Number(row[0]));
  if(pid===process.pid)continue;
  const meta=rows.find(row=>Number(row[0])===pid);if(!meta||!/(chromium|chrome|edge)/i.test(meta[2]||''))continue;
  try{
   const cmd=await fs.readFile('/proc/'+pid+'/cmdline','utf8');
   const status=await fs.readFile('/proc/'+pid+'/status','utf8');
   const field=k=>(status.match(new RegExp('^'+k+':\\s*(\\d+)','m'))||[])[1];
   const type=(cmd.match(/--type=([a-z-]+)/)||[])[1]||'browser';
   if(type==='renderer'||type==='browser')evidence.push({type,noSandbox:cmd.includes('--no-sandbox'),noNewPrivs:Number(field('NoNewPrivs')),seccomp:Number(field('Seccomp')),filters:Number(field('Seccomp_filters'))});
  }catch{}
 }
 assert.ok(evidence.some(e=>e.type==='browser'),'cannot verify launched Chromium process');
 assert.ok(evidence.some(e=>e.type==='renderer'),'cannot verify launched Chromium renderer');
 assert.ok(evidence.every(e=>!e.noSandbox&&e.seccomp===2&&e.noNewPrivs===1),'Chromium sandbox process evidence did not match');
 return {checked:true,processes:evidence};
}

const sizes=[[320,640],[390,844],[1363,936]];
const report={schema:1,fixture:'Frozen source through isolated offline Chromium; no external visits or writes.',cases:[],passed:false};
async function run(){
 const {chromium}=loadDriver(),files=['index.html','assets/navigation.css','assets/navigation.js','data/nav_data.json'],raw=await Promise.all(files.map(f=>fs.readFile(path.join(ROOT,f))));report.sha256=Object.fromEntries(files.map((f,i)=>[f,hash(raw[i])]));
 const [html,css,js,json]=raw.map(b=>b.toString('utf8')),catalog=JSON.parse(json),arena=catalog.tools.find(t=>t.name==='智弈'),excels=catalog.tools.filter(t=>/^EXCEL/i.test(t.name)),ai=catalog.categories.find(c=>c.name==='AI工具'),file=catalog.categories.find(c=>c.name==='文件处理');assert.equal(excels.length,3);assert.equal(catalog.tools.length,7);
 const options={headless:true,chromiumSandbox:true,timeout:15000};if(process.env.NAV_BROWSER)options.executablePath=process.env.NAV_BROWSER;const browser=await chromium.launch(options);report.browserVersion=browser.version();
 try{for(const [width,height] of sizes){const mobile=width<=768,c=await browser.newContext({viewport:{width,height},locale:'zh-CN',hasTouch:mobile,offline:true,reducedMotion:'no-preference',serviceWorkers:'block'});c.setDefaultTimeout(7500);const result={width,height,issues:[],checks:[],requests:[],errors:[]};report.cases.push(result);
 const check=(name,ok,details)=>{if(ok)result.checks.push(name);else result.issues.push({name,details});};
 try{await c.route('**/*',async r=>{const req=r.request(),u=new URL(req.url()),m={'/':[html,'text/html'],'/assets/navigation.css':[css,'text/css'],'/assets/navigation.js':[js,'text/javascript'],'/data/nav_data.json':[json,'application/json']}[u.pathname];if(req.method()!=='GET'||u.origin!==ORIGIN||!m){result.requests.push(req.method()+' '+publicLocation(req.url()));return r.abort();}return r.fulfill({contentType:m[1]+'; charset=utf-8',body:m[0]});});
 const page=await c.newPage();page.on('pageerror',e=>result.errors.push(String(e.message)));await page.goto(HOME,{waitUntil:'domcontentloaded'});if(!report.sandboxEvidence)report.sandboxEvidence=await sandboxEvidence();assert.equal(await page.evaluate(()=>navigator.onLine),false);const status=page.locator('#resultStatus'),cards=page.locator('#cardsGrid a.tool-card'),search=page.locator('#searchInput');const pick=async id=>{if(mobile)await page.locator('#mobileCategory').selectOption(id);else await page.locator('#catList [data-action=pick][data-cat="'+id+'"]').click();};await status.filter({hasText:'共 7 个工具'}).waitFor();await page.waitForTimeout(380);
 const g=await page.evaluate(()=>{const r=e=>{const b=e.getBoundingClientRect();return {x:b.x,y:b.y,bottom:b.bottom,width:b.width,height:b.height};};const h=document.querySelector('.command-deck');return{hero:r(h),search:r(h.querySelector('.search-box')),filter:r(document.querySelector('#mobileCategory')),arena:r(document.querySelector('a.tool-card[href="https://arena.yhtools.top/"]')),arenaName:document.querySelector('a.tool-card[href="https://arena.yhtools.top/"] .card-name').textContent,arenaDesc:document.querySelector('a.tool-card[href="https://arena.yhtools.top/"] .card-desc').textContent,otherCard:r(document.querySelector('a.tool-card:not([href="https://arena.yhtools.top/"])')),excel:[...document.querySelectorAll('.tool-card')].filter(a=>/^EXCEL/i.test(a.querySelector('.card-name').textContent)).map(a=>({name:a.querySelector('.card-name').textContent,card:r(a),title:r(a.querySelector('.card-name'))})),overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth,scrollTop:h.scrollTop};});result.geometry=g;
 check('exact seven links and same-scale Arena tile',JSON.stringify((await cards.evaluateAll(a=>a.map(e=>e.getAttribute('href')))).sort())===JSON.stringify(catalog.tools.map(t=>t.url).sort())&&g.arenaName===arena.name&&g.arenaDesc===arena.desc&&Math.abs(g.arena.width-g.otherCard.width)<=2 && g.arena.height/g.otherCard.height<1.38 && g.arena.height/g.otherCard.height>.75,g);check('no horizontal overflow or hero inner scroll',g.overflow<=1&&g.scrollTop===0,g);
 if(mobile){check('search 50px / category 44px touch targets',g.search.height>=50&&g.filter.height>=44,g);if(width===320)check('320x640: first Excel complete, second title complete',g.excel[0].card.bottom<=height&&g.excel[1].title.bottom<=height,g.excel);if(width===390)check('390x844: all three Excel complete',g.excel.every(x=>x.card.bottom<=height),g.excel);
   const link=page.locator('a.tool-card[href="https://arena.yhtools.top/"]');await link.scrollIntoViewIfNeeded();const box=await link.boundingBox(),cdp=await c.newCDPSession(page);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:Math.round(box.x+box.width/2),y:Math.round(box.y+30)}]});await page.waitForTimeout(150);const scale=await link.evaluate(e=>{const m=getComputedStyle(e).transform;return m==='none'?1:new DOMMatrixReadOnly(m).m11;});await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});check('touch feedback preserved',scale<.99,{scale});await page.emulateMedia({reducedMotion:'reduce'});await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:Math.round(box.x+box.width/2),y:Math.round(box.y+30)}]});const reduced=await link.evaluate(e=>getComputedStyle(e).transform);await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});check('reduced preference suppresses touch transform',reduced==='none',{reduced});await page.emulateMedia({reducedMotion:'no-preference'});
 }
 if(process.env.NAV_UX_SCREENSHOTS){await page.evaluate(()=>window.scrollTo(0,0));await page.waitForTimeout(200);await page.screenshot({path:path.join(process.env.NAV_UX_SCREENSHOTS,`${width}x${height}-home.png`)});}
 await search.fill('EXCEL');await status.filter({hasText:'3 个匹配结果'}).waitFor();await pick(ai.id);await page.getByRole('heading',{name:'没有找到匹配的工具'}).waitFor();const empty=page.locator('.empty-state'),actions=empty.locator('button');const labels=await actions.allTextContents();result.emptyLabels=labels;const recovery=empty.getByRole('button',{name:'在全部工具中查看 3 个结果'}),clear=empty.getByRole('button',{name:'清除搜索'});
 const actualRecovery= actions.first();const priority=await actions.evaluateAll(btns=>btns.map(b=>({label:b.textContent,bg:getComputedStyle(b).backgroundColor,color:getComputedStyle(b).color,height:b.getBoundingClientRect().height})));result.actionStyle=priority;
 check('real global count in recovery and explanatory text',await recovery.count()===1&&(await empty.innerText()).includes('全部工具中有 3 个结果'),labels);check('recovery visibly primary, clear secondary; full hit target',priority.length===2&&priority[0].bg!==priority[1].bg&&priority[0].height>=44&&priority[1].height>=44,priority);
 if(process.env.NAV_UX_SCREENSHOTS){await page.waitForTimeout(240);await page.screenshot({path:path.join(process.env.NAV_UX_SCREENSHOTS,`${width}x${height}-empty.png`)});}
 await actualRecovery.click();await status.filter({hasText:'3 个匹配结果'}).waitFor();check('recovery returns to 3 exact real links without erasing query',await search.inputValue()==='EXCEL'&&JSON.stringify((await cards.evaluateAll(a=>a.map(e=>e.getAttribute('href')))).sort())===JSON.stringify(excels.map(t=>t.url).sort()),await search.inputValue());await search.evaluate(e=>e.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));await search.press('Escape');await status.filter({hasText:'共 7 个工具'}).waitFor();const hero=await page.evaluate(()=>{const el=document.querySelector('.command-deck'),base=el.getBoundingClientRect(),h=el.querySelector('h1').getBoundingClientRect();return {top:el.scrollTop,relative:h.top-base.top,bottom:h.bottom-base.top,height:base.height};});check('04 focus/escape fix retained',hero.top===0&&hero.relative>=5&&hero.bottom<hero.height,hero);result.heroAfterFocus=hero;
 await search.fill('智弈');await pick(file.id);const one=page.locator('.empty-state').getByRole('button',{name:'在全部工具中查看 1 个结果'});check('single-result count is dynamic',await one.count()===1,await page.locator('.empty-state button').allTextContents());
 await search.fill('完全不存在的唯一验收词');const no=page.locator('.empty-state button');check('no misleading global count for zero global results',await no.count()===1&&(await no.first().innerText())==='清除搜索',await no.allTextContents());await no.first().click();check('clear remains functional',await search.inputValue()==='',await search.inputValue());check('offline and no script exceptions',result.errors.length===0&&result.requests.length===0&&await page.evaluate(()=>navigator.onLine)===false,{errors:result.errors,requests:result.requests});
 if(mobile){await pick('all');await cards.last().evaluate(e=>e.scrollIntoView({block:'end',inline:'nearest',behavior:'instant'}));check('normal outer page scrolling remains available',await page.evaluate(()=>window.scrollY>0),await page.evaluate(()=>window.scrollY));}
 }catch(e){result.error=String(e.message||e);result.issues.push({name:'unexpected test error',details:result.error});}finally{await c.close();}
 }}finally{await browser.close();}report.passed=report.cases.length===sizes.length&&report.cases.every(c=>!c.issues.length);
}
run().catch(e=>{report.error=String(e.message||e);}).finally(()=>{console.log(JSON.stringify(report));if(!report.passed)process.exitCode=1;});
