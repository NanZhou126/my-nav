/* Real interactive motion acceptance and optional actual screenshot recording.
 * Offline browser only. Every HTTP request is fulfilled from frozen project bytes or blocked.
 */
'use strict';
const fs=require('node:fs/promises'),p=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto'),{performance}=require('node:perf_hooks');
const ROOT=p.resolve(process.env.NAV_ROOT||p.join(__dirname,'..')),OUT=process.env.NAV_MOTION_RECORD? p.resolve(process.env.NAV_MOTION_RECORD):null;
const HOME='https://nav.test/';
const report={schema:1,fixture:'actual Chromium rendering of frozen candidate; offline synthetic data and destinations only',realRequests:0,realWrites:0,checks:[],recordings:[],passed:false};
const sleep=ms=>new Promise(r=>setTimeout(r,ms)),sha=b=>createHash('sha256').update(b).digest('hex');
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


async function main(){
 const files=['index.html','assets/navigation.css','assets/navigation.js','data/nav_data.json'],raw=await Promise.all(files.map(f=>fs.readFile(p.join(ROOT,f))));
 report.sha256=Object.fromEntries(files.map((f,i)=>[f,sha(raw[i])]));
 const [html,css,js,json]=raw.map(b=>b.toString('utf8')),catalog=JSON.parse(json),ai=catalog.categories.find(c=>c.name==='AI工具').id,file=catalog.categories.find(c=>c.name==='文件处理').id,web=catalog.categories.find(c=>c.name==='网址收藏').id;
 const {chromium}=process.env.NAV_PLAYWRIGHT_MODULE?require(process.env.NAV_PLAYWRIGHT_MODULE):require('playwright-core');
 const options={headless:true,chromiumSandbox:true,timeout:15000};if(process.env.NAV_BROWSER)options.executablePath=process.env.NAV_BROWSER;
 const browser=await chromium.launch(options);report.browserVersion=browser.version();
 async function context(width,reduce=false,delay=false){
   const mobile=width<=768,c=await browser.newContext({viewport:{width,height:mobile?844:900},locale:'zh-CN',hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:reduce?'reduce':'no-preference',offline:true,acceptDownloads:false});
   c.setDefaultTimeout(7500);let release;const gate=new Promise(r=>release=r);if(!delay)release();
   const bad=[],errors=[];c.on('page',page=>page.on('pageerror',e=>errors.push(String(e.message||e))));
   await c.route('**/*',async r=>{const req=r.request(),u=new URL(req.url());
     if(req.method()!=='GET'){bad.push(req.method()+' '+u.origin+u.pathname);return r.abort();}
     if(u.href===HOME)return r.fulfill({contentType:'text/html; charset=utf-8',body:html});
     if(u.origin==='https://nav.test'){
       if(u.pathname==='/assets/navigation.css')return r.fulfill({contentType:'text/css; charset=utf-8',body:css});
       if(u.pathname==='/assets/navigation.js')return r.fulfill({contentType:'text/javascript; charset=utf-8',body:js});
       if(u.pathname==='/data/nav_data.json'){await gate;return r.fulfill({contentType:'application/json',body:json});}
     }
     if(catalog.tools.some(t=>new URL(t.url,HOME).href===u.href)&&req.isNavigationRequest())return r.fulfill({contentType:'text/html',body:'<title>QA synthetic destination</title>'});
     bad.push(req.method()+' '+u.origin+u.pathname);return r.abort();
   });
   const page=await c.newPage();await page.goto(HOME,{waitUntil:'domcontentloaded'});if(!report.sandboxEvidence)report.sandboxEvidence=await sandboxEvidence();assert.equal(await page.evaluate(()=>navigator.onLine),false);
   const pick=async id=>{if(mobile)await page.locator('#mobileCategory').selectOption(id);else await page.locator('#catList [data-action=pick][data-cat="'+id+'"]').click();};
   const status=async txt=>page.locator('#resultStatus').filter({hasText:txt}).waitFor();
   return {page,c,release,pick,status,mobile,bad,errors,async close(){release();await c.close();assert.deepEqual(bad,[]);assert.deepEqual(errors,[]);}};
 }
 const readIndicator=page=>page.evaluate(()=>{
   const el=document.getElementById('railIndicator'),row=document.querySelector('#catList .cat-row.is-current'),list=document.getElementById('catList'),cs=getComputedStyle(el);
   const m=cs.transform==='none'?null:new DOMMatrixReadOnly(cs.transform);
   return {y:m?m.m42:0,target:row?row.getBoundingClientRect().top-list.getBoundingClientRect().top:0,duration:cs.transitionDuration,animations:el.getAnimations().map(a=>a.constructor.name)};
 });
 const tr=locator=>locator.evaluate(el=>{const v=getComputedStyle(el).transform;return v==='none'?{x:0,y:0,s:1}:{x:new DOMMatrixReadOnly(v).m41,y:new DOMMatrixReadOnly(v).m42,s:new DOMMatrixReadOnly(v).m11};});
 try{
   for(const width of [1440,390])for(const reduce of [false,true]){
     const x=await context(width,reduce),{page,pick,status}=x;
     const c={width,reduce,checks:[],samples:[],passed:false};report.checks.push(c);
     try{
       // Observe real painted frames: some Windows headless Edge sessions defer compositor-only
       // transforms when nothing consumes frames. Checking styles alone can miss all intermediates.
       const observer=await x.c.newCDPSession(page);
       observer.on('Page.screencastFrame',e=>observer.send('Page.screencastFrameAck',{sessionId:e.sessionId}).catch(()=>{}));
       await observer.send('Page.startScreencast',{format:'jpeg',quality:40,maxWidth:640,maxHeight:400,everyNthFrame:2});
       await status('共 7 个工具');assert.equal(await page.locator('#cardsGrid a.tool-card').count(),7);assert.equal(await page.locator('a.tool-card[href="https://arena.yhtools.top/"]').count(),1);
       const ready=page.locator('#cardsGrid .tool-tile').first();
       let entry=await ready.evaluate(el=>({animation:getComputedStyle(el).animationName,transition:getComputedStyle(el).transitionDuration}));
       c.entry=entry;assert.equal(entry.animation,reduce?'none':'result-in');
       if(!x.mobile){
         // Arm a frame sampler before actual input. Do not infer motion from three
         // wall-clock sleeps on an occluded headless browser or miss a fast first frame.
         await page.bringToFront();
         await page.waitForFunction(()=>document.querySelector('#railIndicator').getAnimations().length===0);
         await page.evaluate(()=>{
           const el=document.querySelector('#railIndicator');let data=[];
           document.addEventListener('click',()=>{const t=performance.now();window.__navRailFrames=data;
             function read(){const list=document.querySelector('#catList'),row=list.querySelector('.cat-row.is-current'),b=list.getBoundingClientRect();
               data.push({t:Math.round(performance.now()-t),y:el.getBoundingClientRect().top-b.top,target:row.getBoundingClientRect().top-b.top,active:el.getAnimations().length});
               if(performance.now()-t<1100)requestAnimationFrame(read);else window.__navRailDone=true}
             read();
           },{once:true,capture:true});
         });
         const origin=await readIndicator(page);await pick(file);
         await page.waitForFunction(()=>window.__navRailDone===true,{},{timeout:3200});
         const frames=await page.evaluate(()=>window.__navRailFrames);
         const end=await readIndicator(page), intermediates=frames.filter(f=>f.y>Math.min(origin.y,end.target)+.2&&f.y<Math.max(origin.y,end.target)-.2);
         c.samples.push({origin,frames,settled:end});
         if(reduce){assert.ok(frames.slice(1).every(f=>Math.abs(f.y-f.target)<2&&f.active===0),'reduced selection changed gradually');}
         else{assert.ok(frames.some(f=>f.active>0),'actual transition missing');assert.ok(intermediates.length>0,'no painted intermediate selection location');}
         assert.ok(Math.abs(end.y-end.target)<2,'selection indicator did not settle on selected row');
       }
       for(let i=0;i<10;i++){const id=i%2?web:ai;await pick(id);assert.equal(await page.locator('#cardsGrid a.tool-card').count(),id===ai?1:3);if(!x.mobile)assert.equal(await page.locator('#catList [aria-current=true]').getAttribute('data-cat'),id);}
       await pick('all');await status('共 7 个工具');
       if(!x.mobile){await sleep(300);const s=await readIndicator(page);assert.ok(Math.abs(s.y-s.target)<2,'last input lost after quick reversals');}
       c.checks.push('ten rapid category reversals update immediately and last selection wins');
       await page.locator('#searchInput').fill('智弈');await status('1 个匹配结果');await pick(file);await page.getByRole('heading',{name:'没有找到匹配的工具'}).waitFor();await page.getByRole('button',{name:'在全部工具中查看 1 个结果'}).click();await status('1 个匹配结果');assert.equal(await page.locator('#searchInput').inputValue(),'智弈');await page.locator('#clearSearch').click();await status('共 7 个工具');c.checks.push('search / cross category / recover / clear retain correct data');
       if(!x.mobile){
          await sleep(350);const tile=page.locator('.tool-tile').first();await tile.hover();await sleep(220);const hover=await tr(tile),icon=await tr(tile.locator('.card-icon'));c.hover={hover,icon};assert.equal(hover.y,0,'hover must not move hit target');if(reduce)assert.equal(icon.s,1);else assert.ok(icon.s>1.04,'hover feedback should stay in the icon');
          const card=tile.locator('.tool-card');await card.hover();await page.mouse.down();await sleep(120);const press=await tr(card);c.press=press;if(reduce)assert.equal(press.s,1);else assert.ok(press.s<.99,'desktop press feedback missing');
          await page.mouse.move(50,60);await page.mouse.up();
          const resizer=page.getByRole('separator',{name:'分类栏宽度'});await resizer.focus();await resizer.press('End');assert.equal(await resizer.getAttribute('aria-valuenow'),'480');const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);assert.ok(overflow<=1);await resizer.press('Home');assert.equal(await resizer.getAttribute('aria-valuenow'),'140');
          await resizer.press('/');assert.ok(await page.locator('#searchInput').evaluate(e=>e===document.activeElement));await page.locator('#searchInput').fill('测试');await page.locator('#searchInput').press('Escape');assert.equal(await page.locator('#searchInput').inputValue(),'');
          c.checks.push('actual hover & press, resize at extremes, slash / Esc keyboard retained');
       }else{
          await sleep(330);const card=page.locator('a.tool-card[href="https://arena.yhtools.top/"]');await card.scrollIntoViewIfNeeded();const rect=await card.boundingBox();const cdp=await x.c.newCDPSession(page);
          await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:Math.round(rect.x+rect.width/2),y:Math.round(rect.y+30)}]});
          await sleep(160);const press=await tr(card);c.touchPress=press;
          await cdp.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
          if(reduce)assert.equal(press.s,1);else assert.ok(press.s<.99,'touch feedback missing');
          c.checks.push('native mobile category; actual touch hold gives feedback and respects reduced motion');
       }
       if(reduce)assert.equal(await page.evaluate(()=>document.getAnimations().length),0);
       c.checks.push('reduced preference correct; no blocked or errors');c.passed=true;
     }finally{await x.close();}
   }
   if(OUT){
     await fs.mkdir(OUT,{recursive:true});
     for(const width of [1440,390]){
       const x=await context(width,false,true),{page,pick,status}=x,mobile=width<=768;
       const dir=p.join(OUT,'screencast-'+width);await fs.mkdir(dir,{recursive:true});
       const frames=[],actions=[],start=performance.now(),cdp=await x.c.newCDPSession(page);
       let recording=true,ackErrors=[];
       await cdp.send('Page.enable');
       cdp.on('Page.screencastFrame',event=>{
         // These are actual compositor frames, not generated simulation frames.
         if(recording&&frames.length<600)frames.push({data:event.data,ms:Math.round(performance.now()-start),sourceTimestamp:event.metadata.timestamp});
         cdp.send('Page.screencastFrameAck',{sessionId:event.sessionId}).catch(e=>ackErrors.push(String(e.message||e)));
       });
       const act=async(at,label,fn)=>{const wait=at-(performance.now()-start);if(wait>0)await sleep(wait);await fn();actions.push({label,ms:Math.round(performance.now()-start)});};
       try{
         await cdp.send('Page.startScreencast',{format:'jpeg',quality:83,maxWidth:mobile?390:1200,maxHeight:mobile?844:900,everyNthFrame:1});
         await act(360,'release actual in-memory directory',async()=>{x.release();await status('共 7 个工具');});
         await act(1300,'choose 文件处理',()=>pick(file));
         await act(2250,'choose AI工具',()=>pick(ai));
         await act(3120,'search 智弈',()=>page.locator('#searchInput').fill('智弈'));
         await act(3940,'switch 文件处理, keep search',()=>pick(file));
         await act(4820,'broaden search',()=>page.getByRole('button',{name:'在全部工具中查看 1 个结果'}).click());
         await act(5800,'clear search',()=>page.locator('#clearSearch').click());
         if(!mobile)await act(6750,'hover equal-size Arena tile',()=>page.locator('a.tool-card[href="https://arena.yhtools.top/"]').hover());
         else await act(6750,'select AI on mobile',()=>pick(ai));
         await act(7660,'return all tools',()=>pick('all'));
         await sleep(900);recording=false;await cdp.send('Page.stopScreencast');
         assert.ok(frames.length>=20&&actions.length>=8,'not enough actual compositor frames: '+frames.length);
         assert.deepEqual(ackErrors,[]);
         const timing=[];
         for(let k=0;k<frames.length;k++){const frame=frames[k],name='frame-'+String(k).padStart(4,'0')+'.jpg';await fs.writeFile(p.join(dir,name),Buffer.from(frame.data,'base64'));timing.push({name,ms:frame.ms,sourceTimestamp:frame.sourceTimestamp});}
         await fs.writeFile(p.join(dir,'timeline.json'),JSON.stringify({width,frames:timing,actions,durationMs:Math.round(performance.now()-start)},null,2));
         report.recordings.push({width,frames:timing.length,durationMs:Math.round(performance.now()-start),actions,capture:'Chromium CDP compositor screencast frames'});
       }finally{await x.close();}
     }
   }
 }finally{await browser.close();}
 report.passed=report.checks.length===4&&report.checks.every(c=>c.passed);
}
main().catch(e=>{report.error=String(e.message||e);report.passed=false;}).finally(()=>{process.stdout.write(JSON.stringify(report)+'\n');if(!report.passed)process.exitCode=1;});

