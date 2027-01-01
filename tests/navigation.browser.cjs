/* Independent browser acceptance harness. This is not a production-site visit.
 * It serves the frozen candidate and all seven destination placeholders from memory.
 * No real site, credentials, API writes or browser installation. Explicit Chromium sandbox.
 * NAV_ROOT: absolute candidate root (contains index.html, assets/, data/).
 * NAV_PLAYWRIGHT_MODULE: absolute path to the existing playwright-core or playwright installation.
 * NAV_BROWSER: absolute existing Chromium/Edge executable; no browser downloads.
 * NAV_SCREENSHOTS: optional comma-separated viewport widths, returns PNG base64 in JSON only.
 */
'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const ROOT=path.resolve(process.env.NAV_ROOT||path.join(__dirname,'..'));
const HOME='https://nav.test/',ORIGIN=new URL(HOME).origin,DATA='/data/nav_data.json';
const WIDTHS=[320,390,768,1024,1363,1440];
const snapshots=new Set((process.env.NAV_SCREENSHOTS||'').split(',').filter(Boolean).map(Number));
const report={schema:1,fixture:'frozen candidate; all page HTTP requests fulfilled/aborted in memory',chromiumSandbox:true,offlineContexts:true,realExternalVisits:false,realWrites:false,viewportWidths:WIDTHS,sha256:{},cases:[],passed:false};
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

async function run(){
 const {chromium}=loadDriver();assert.ok(chromium,'existing module does not expose Chromium');
 const files=['index.html','data/nav_data.json','assets/navigation.css','assets/navigation.js'];
 const raw=await Promise.all(files.map(f=>fs.readFile(path.join(ROOT,f))));
 files.forEach((f,i)=>report.sha256[f]=hash(raw[i]));
 const [html,json,css,js]=raw.map(b=>b.toString('utf8')),catalog=JSON.parse(json);
 const ai=catalog.categories.find(c=>c.name==='AI工具'),fileRoot=catalog.categories.find(c=>c.name==='文件处理');
 const empty=catalog.categories.find(c=>c.name==='数据分析'),arena=catalog.tools.find(t=>t.url==='https://arena.yhtools.top/');
 assert.ok(ai&&arena&&fileRoot&&empty,'catalog fixture differs from expected paths');
 assert.equal(catalog.tools.length,7,'test expected remaining seven navigation entries');
 const destinations=new Map(catalog.tools.map(t=>[new URL(t.url,HOME).href,t]));
 assert.equal(destinations.size,catalog.tools.length,'destination URLs must be unique for this fixture');
 for(const href of destinations.keys())assert.ok(/^https?:\/\//.test(href),'unexpected tool URI scheme');
 const options={headless:true,chromiumSandbox:true,timeout:15000};
 if(process.env.NAV_BROWSER){assert.ok(path.isAbsolute(process.env.NAV_BROWSER),'NAV_BROWSER must be an absolute executable path');options.executablePath=process.env.NAV_BROWSER;}
 const browser=await chromium.launch(options);
 report.browserVersion=browser.version();
 try{
  for(const width of WIDTHS){
   const mobile=width<=768;
   let servedJson=json,serveFailure=false;
   const result={width,mobile,status:'started',lastStep:'create isolated browser context',checks:[],requests:{fixture:0,destination:0,blocked:[]},pageErrors:[]};
   report.cases.push(result);
   let context,releaseData;const gate=new Promise(r=>releaseData=r);
   const step=async(name,fn)=>{result.lastStep=name;await fn();result.checks.push(name);};
   try{
    context=await browser.newContext({viewport:{width,height:width===1363?936:mobile?844:900},locale:'zh-CN',hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce',offline:true,acceptDownloads:false});
    context.setDefaultTimeout(7500);context.setDefaultNavigationTimeout(10000);
    context.on('page',p=>p.on('pageerror',e=>result.pageErrors.push(String(e.message||e))));
    // Route the entire context BEFORE opening any tab. Puppeteer/Playwright page-local routing
    // would miss a popup's first request; only context routing is acceptable here.
    await context.route('**/*',async r=>{
     const req=r.request(),u=new URL(req.url());
     if(req.method()!=='GET'){
      result.requests.blocked.push({method:req.method(),location:publicLocation(req.url())});
      return r.abort('blockedbyclient');
     }
     let body,contentType;
     if(u.href===HOME&&req.isNavigationRequest()){body=html;contentType='text/html; charset=utf-8';}
     else if(u.origin===ORIGIN&&u.pathname==='/assets/navigation.css'){body=css;contentType='text/css; charset=utf-8';}
     else if(u.origin===ORIGIN&&u.pathname==='/assets/navigation.js'){body=js;contentType='text/javascript; charset=utf-8';}
     else if(u.origin===ORIGIN&&u.pathname===DATA){await gate;if(serveFailure)return r.fulfill({status:503,body:'offline fixture'});body=servedJson;contentType='application/json; charset=utf-8';}
     else if(serveFailure&&u.origin==='https://raw.githubusercontent.com'&&u.pathname==='/NanZhou126/my-nav/main/data/nav_data.json'){return r.fulfill({status:503,body:'offline fixture'});}
     else if(destinations.has(u.href)&&req.isNavigationRequest()&&req.resourceType()==='document'){
      result.requests.destination++;
      return r.fulfill({status:200,contentType:'text/html; charset=utf-8',body:'<!doctype html><meta charset="utf-8"><title>QA 目标占位页</title><p>仅验证跳转目标；没有访问任何真实站点。</p>'});
     }else{
      result.requests.blocked.push({method:req.method(),location:publicLocation(req.url())});
      return r.abort('blockedbyclient');
     }
     result.requests.fixture++;
     return r.fulfill({status:200,body,contentType});
    });
    if(typeof context.routeWebSocket==='function')await context.routeWebSocket('**/*',ws=>{result.requests.blocked.push({method:'WebSocket',location:publicLocation(ws.url())});ws.close();});
    const page=await context.newPage();
    await step('open synthetic homepage offline',async()=>{
      await page.goto(HOME,{waitUntil:'domcontentloaded'});
      if(!report.sandboxEvidence)report.sandboxEvidence=await sandboxEvidence();
      assert.equal(await page.evaluate(()=>navigator.onLine),false,'browser context must remain offline');
    });
    const search=page.getByRole('textbox',{name:'搜索工具'}),cards=page.locator('#cardsGrid a.tool-card'),sel=page.getByRole('combobox',{name:'按分类筛选工具'}),status=page.getByRole('status');
    const pick=async id=>{if(mobile)await sel.selectOption(id);else await page.locator('#catList [data-action="pick"][data-cat="'+id+'"]').click();};
    const expectLinks=async values=>assert.deepEqual((await cards.evaluateAll(links=>links.map(a=>a.getAttribute('href')))).sort(),values.slice().sort());
    const testDestination=async tool=>{
      const expected=new URL(tool.url,HOME).href;
      const link=cards.filter({has:page.getByText(tool.name,{exact:true})});assert.equal(await link.count(),1,'expected one link for '+tool.name);
      const popPromise=context.waitForEvent('page',{timeout:7500});
      await link.click();
      const popup=await popPromise;
      try{await popup.waitForURL(expected,{waitUntil:'domcontentloaded'});assert.equal(await popup.title(),'QA 目标占位页');}
      finally{await popup.close();}
    };
    await step('cold startup: no stale sample cards; search survives delayed data',async()=>{
      await status.filter({hasText:'正在读取'}).waitFor();
      assert.equal(await cards.count(),0);await search.fill('智弈');
      releaseData();await status.filter({hasText:'1 个匹配结果'}).waitFor();
      assert.equal(await search.inputValue(),'智弈');await expectLinks([arena.url]);
    });
    await step('responsive category control and search preservation',async()=>{
      assert.equal(await sel.isVisible(),mobile);assert.equal(await page.locator('#sidebar').isVisible(),!mobile);
      await pick(ai.id);assert.equal(await search.inputValue(),'智弈');await expectLinks([arena.url]);
      if(mobile)assert.equal(await sel.locator('option').count(),catalog.categories.length+1);
      const searchRect=await search.boundingBox(),resultRect=await cards.first().boundingBox();
      assert.ok(searchRect&&resultRect&&searchRect.y+searchRect.height<=resultRect.y&&resultRect.y<510,'results must be below search and visible without reverse scroll');
      result.searchToFirstResult=Math.round(resultRect.y-searchRect.y-searchRect.height);
    });
    await step('cross-category empty search has a one-click recovery',async()=>{
      await pick(fileRoot.id);await page.getByRole('heading',{name:'没有找到匹配的工具'}).waitFor();
      await page.getByRole('button',{name:'在全部工具中查看 1 个结果'}).click();assert.equal(await search.inputValue(),'智弈');await expectLinks([arena.url]);
    });
    await step('search recovery and browser scroll-to-focus never scroll the hero internally',async()=>{
      const sample=async stage=>{
        const v=await page.evaluate(()=>{
          const h=document.querySelector('.command-deck'),base=h.getBoundingClientRect();
          const bounds=el=>{const r=el.getBoundingClientRect();return {top:r.top-base.top,bottom:r.bottom-base.top};};
          return {scrollTop:h.scrollTop,scrollLeft:h.scrollLeft,scrollHeight:h.scrollHeight,clientHeight:h.clientHeight,height:base.height,kicker:bounds(h.querySelector('.eyebrow')),title:bounds(h.querySelector('h1')),search:bounds(h.querySelector('.search-box'))};
        });
        (result.heroSamples??=[]).push({...v,stage});
        assert.equal(v.scrollTop,0,'search hero must not scroll internally: '+JSON.stringify(v));
        assert.equal(v.scrollLeft,0,'search hero must not scroll sideways: '+JSON.stringify(v));
        assert.ok((mobile||v.kicker.top>=5)&&v.title.top>=5&&v.title.bottom<=v.height-3&&v.search.bottom<=v.height-3,'search hero text or controls clipped: '+JSON.stringify(v));
      };
      assert.ok(await search.evaluate(e=>e===document.activeElement),'returning to all tools must focus search');
      await sample('recover-all');
      // A real browser's scroll-to-focus / automation may center the control. Only the document may scroll,
      // never the decorative clipped hero; reproduce the browser operation, not an arbitrary scrollTop assignment.
      await search.evaluate(e=>e.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));
      await sample('browser-center-focus');
      await search.press('Escape');await expectLinks(catalog.tools.map(t=>t.url));
      await sample('escape');
      await page.locator('header .brand').click();await sample('blur');
      if(width<=390){
        await cards.last().evaluate(e=>e.scrollIntoView({block:'end',inline:'nearest',behavior:'instant'}));
        assert.ok(await page.evaluate(()=>window.scrollY>0),'mobile document must remain scrollable');
        await page.evaluate(()=>window.scrollTo(0,0));await sample('mobile-page-scroll');
      }
      await search.fill('智弈');await expectLinks([arena.url]);await sample('new-search');
    });
    await step('private Arena link opens only the simulated destination',async()=>{await testDestination(arena);});
    await step('clear query, validate all seven exact hrefs and native links',async()=>{
      await page.getByRole('button',{name:'清除搜索',exact:true}).click();
      await expectLinks(catalog.tools.map(t=>t.url));assert.equal(await cards.locator('button').count(),0);
      assert.ok(await cards.evaluateAll(links=>links.every(a=>a.target==='_blank'&&a.rel.includes('noopener'))));
      assert.equal(await page.getByText('文档分析问答助手',{exact:true}).count(),0);assert.equal(await page.getByText('写作润色',{exact:true}).count(),0);
    });
    await step('empty category can return to full list',async()=>{
      await pick(empty.id);await page.getByRole('heading',{name:'这个分类还没有工具'}).waitFor();assert.equal(await cards.count(),0);
      await page.getByRole('button',{name:'返回全部工具'}).click();await expectLinks(catalog.tools.map(t=>t.url));
    });
    await step('viewport geometry: no horizontal overflow/clipping; first card near controls',async()=>{
      const geometry=await page.evaluate(()=>{
        const vp=document.documentElement.clientWidth,ids=['searchInput','adminToggleBtn','mobileCategory','resultStatus'];
        const rect=el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
        const first=rect(document.querySelector('.tool-card'));
        const visibleCards=[...document.querySelectorAll('.tool-card')].map(rect).filter(r=>r.top>=0&&r.bottom<=innerHeight).length;
        return {overflow:document.documentElement.scrollWidth-vp,clipped:ids.filter(id=>{const r=rect(document.getElementById(id));return r.width>0&&(r.left<-.5||r.right>vp+.5);}),visibleFirst:first.top,fullyVisibleCards:visibleCards};
      });
      result.geometry=geometry;
      assert.ok(geometry.overflow<=1,JSON.stringify(geometry));assert.deepEqual(geometry.clipped,[]);assert.ok(geometry.visibleFirst<510);
      assert.equal(await page.locator('#syncStatus').isVisible(),false,'ordinary directory load must not obscure tool cards with a redundant toast');
      if(width===1024||width===1440){const firstGroup=page.locator('section.tool-group:not(.feature-group) .tool-grid').first();const layout=await firstGroup.evaluate(el=>({width:el.getBoundingClientRect().width,lastRight:el.lastElementChild.getBoundingClientRect().right-el.getBoundingClientRect().left,rows:new Set([...el.children].map(c=>c.getBoundingClientRect().top)).size}));assert.ok(layout.width-layout.lastRight<3&&layout.rows===1,'three actual overview cards must fit a single row without empty reserved columns at common desktop widths');result.groupLayout=layout;}
    });
    await step('normalized query and Escape restore the complete list',async()=>{
      await search.fill('ＥＸＣＥＬ 合并');await expectLinks([catalog.tools.find(t=>t.name==='EXCEL合并工具').url]);
      await search.press('Escape');await expectLinks(catalog.tools.map(t=>t.url));
    });
    if(!mobile)await step('keyboard sidebar resize and slash focus',async()=>{
      const size=page.getByRole('separator',{name:'分类栏宽度'}),before=Number(await size.getAttribute('aria-valuenow'));
      await size.focus();await size.press('ArrowRight');assert.equal(Number(await size.getAttribute('aria-valuenow')),before+16);
      await size.press('ArrowLeft');await size.press('/');assert.ok(await search.evaluate(el=>el===document.activeElement));
    });
    if(width===1440)await step('all six other links open offline placeholders at their exact destinations',async()=>{
      for(const tool of catalog.tools)if(tool.id!==arena.id)await testDestination(tool);
    });
    await step('management dialog opens and can be safely dismissed without entering any password',async()=>{
      await page.getByRole('button',{name:/管理/}).click();
      const dialog=page.getByRole('dialog',{name:/进入管理模式/});await dialog.waitFor();
      assert.ok(await dialog.getByLabel('管理员密码').isVisible());
      await dialog.getByLabel('管理员密码').press('Escape');assert.equal(await dialog.count(),0);
      assert.ok(await page.locator('#adminToggleBtn').evaluate(el=>el===document.activeElement));
    });
    await step('fresh browser stayed offline; no unexpected requests or script exceptions',async()=>{
      assert.equal(await page.evaluate(()=>navigator.onLine),false);
      assert.ok(result.requests.fixture>=4,'did not load complete local bundle');assert.equal(result.requests.destination,width===1440?7:1);
      assert.deepEqual(result.pageErrors,[]);assert.deepEqual(result.requests.blocked,[]);
    });
    if(width===390)await step('stale fixture cache and remote response cannot resurrect retired entries',async()=>{
      const stale=structuredClone(catalog);
      const aiCat=catalog.categories.find(c=>c.name==='AI工具').id;
      stale.tools.push({id:'id1773942779595945',name:'文档分析问答助手',url:'tools/文档分析问答助手.html',cat:aiCat,type:'html'},{id:'synthetic-old-id',name:'旧名称',url:'https://yhtools.top/tools/'+encodeURIComponent('写作润色')+'.html?stale=1',cat:aiCat,type:'html'});
      servedJson=JSON.stringify(stale);
      await page.evaluate(fixture=>localStorage.setItem('nav_data_v3',JSON.stringify(fixture)),stale);
      await page.reload({waitUntil:'domcontentloaded'});await status.filter({hasText:'共 7 个工具'}).waitFor();
      await expectLinks(catalog.tools.map(t=>t.url));assert.equal(await page.getByText('文档分析问答助手',{exact:true}).count(),0);assert.equal(await page.getByText('旧名称',{exact:true}).count(),0);
      assert.equal(await page.evaluate(()=>navigator.onLine),false);
      assert.deepEqual(result.pageErrors,[]);assert.deepEqual(result.requests.blocked,[]);
    });
    if(width===390)await step('both public routes fail: exact seven-entry built-in fallback, clearly marked',async()=>{
      serveFailure=true;await page.evaluate(()=>{localStorage.removeItem('nav_data_v3');localStorage.removeItem('nav_cache_target_v2');});
      await page.reload({waitUntil:'domcontentloaded'});await status.filter({hasText:'内置备用目录'}).waitFor();await expectLinks(catalog.tools.map(t=>t.url));
      assert.deepEqual(result.pageErrors,[]);assert.deepEqual(result.requests.blocked,[]);serveFailure=false;servedJson=json;
      await page.reload({waitUntil:'domcontentloaded'});await status.filter({hasText:'共 7 个工具'}).waitFor();
    });
    if(snapshots.has(width)){
      await page.evaluate(()=>window.scrollTo(0,0));result.screenshotPngBase64=(await page.screenshot({fullPage:true})).toString('base64');
    }
    result.status='passed';result.lastStep='completed';
   }catch(e){result.status='failed';result.error=String(e.message||e);}
   finally{releaseData();if(context)await context.close();}
  }
 }finally{await browser.close();}
 report.passed=report.cases.length===WIDTHS.length&&report.cases.every(c=>c.status==='passed');
}
run().catch(e=>{report.startupOrCleanupError=String(e.message||e);report.passed=false;}).finally(()=>{
 process.stdout.write(JSON.stringify(report)+'\n');if(!report.passed)process.exitCode=1;
});

