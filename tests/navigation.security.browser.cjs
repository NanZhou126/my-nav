/* Synthetic security workflow acceptance. No real admin password, PAT, local browser
 * storage or live GitHub access. A test-only digest replaces the shipped digest in
 * the in-memory fixture, and all GitHub requests receive local responses.
 */
'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const ROOT=path.resolve(process.env.NAV_ROOT||path.join(__dirname,'..')),HOME='https://nav.test/';
const API='https://api.github.com/repos/NanZhou126/my-nav/contents/data/nav_data.json';
const PASS='fixture-only-edit-mode',TOKEN='FAKE_SESSION_ONLY_FOR_QA',LEGACY='FAKE_LEGACY_ONLY_FOR_QA';
const report={schema:1,fixture:'in-memory synthetic local edit password, old configuration and GitHub API; no actual authorization test',offline:true,chromiumSandbox:true,realExternalVisits:false,realWrites:false,checks:[],requests:{read:0,write:0,preflight:0,blocked:[]},pageErrors:[],passed:false};
const hash=x=>createHash('sha256').update(x).digest('hex');
const step=async(name,fn)=>{report.lastStep=name;await fn();report.checks.push(name);};
function loadDriver(){
 const supplied=process.env.NAV_PLAYWRIGHT_MODULE;
 if(supplied){assert.ok(path.isAbsolute(supplied));return require(supplied);}
 try{return require('playwright-core');}catch(e){if(e.code!=='MODULE_NOT_FOUND')throw e;}
 return require('playwright');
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

async function main(){
 const files=['index.html','assets/navigation.js','assets/navigation.css','data/nav_data.json'];
 const values=await Promise.all(files.map(f=>fs.readFile(path.join(ROOT,f),'utf8')));
 const [html,source,css,json]=values;
 report.sha256=Object.fromEntries(files.map((f,i)=>[f,hash(values[i])]));
 const js=source.replace(/const ADMIN_PASSWORD_HASH\s*=\s*['"][a-f0-9]{64}['"];/,"const ADMIN_PASSWORD_HASH = '"+hash(PASS)+"';");
 assert.ok(source!==js,'cannot set synthetic local password fixture');
 const original=JSON.parse(json);let remote=structuredClone(original),sha='1111111111111111111111111111111111111111',readMode=200,writeMode=200;
 const {chromium}=loadDriver(),opts={headless:true,chromiumSandbox:true,timeout:15000};
 if(process.env.NAV_BROWSER){assert.ok(path.isAbsolute(process.env.NAV_BROWSER));opts.executablePath=process.env.NAV_BROWSER;}
 const browser=await chromium.launch(opts);report.browserVersion=browser.version();
 let context;
 try{
  context=await browser.newContext({viewport:{width:390,height:844},locale:'zh-CN',hasTouch:true,deviceScaleFactor:1,serviceWorkers:'block',reducedMotion:'reduce',offline:true,acceptDownloads:false});
  context.setDefaultTimeout(7500);context.setDefaultNavigationTimeout(10000);
  context.on('page',p=>p.on('pageerror',e=>report.pageErrors.push(String(e.message||e))));
  const cors={'access-control-allow-origin':'https://nav.test','access-control-allow-methods':'GET,PUT,OPTIONS','access-control-allow-headers':'authorization,content-type,accept,x-github-api-version','content-type':'application/json; charset=utf-8'};
  await context.route('**/*',async r=>{
    const req=r.request(),u=new URL(req.url()),method=req.method();
    if(u.origin==='https://nav.test'&&method==='GET'){
      let body,type;if(u.pathname==='/'){body=html;type='text/html; charset=utf-8';}
      else if(u.pathname==='/assets/navigation.js'){body=js;type='text/javascript; charset=utf-8';}
      else if(u.pathname==='/assets/navigation.css'){body=css;type='text/css; charset=utf-8';}
      else if(u.pathname==='/data/nav_data.json'){body=json;type='application/json; charset=utf-8';}
      if(body!==undefined)return r.fulfill({status:200,body,contentType:type});
    }
    if(u.origin+u.pathname===API){
      if(method==='OPTIONS'){report.requests.preflight++;return r.fulfill({status:204,headers:cors});}
      if((await req.allHeaders()).authorization!=='Bearer '+TOKEN){
        report.requests.blocked.push({method,reason:'unexpected credential at intercepted test API'});return r.abort('blockedbyclient');
      }
      if(method==='GET'&&u.searchParams.get('ref')==='main'){
        report.requests.read++;
        return r.fulfill({status:readMode,headers:cors,body:readMode===200?JSON.stringify({sha,content:Buffer.from(JSON.stringify(remote)).toString('base64')}):JSON.stringify({message:'Untrusted synthetic response '+TOKEN})});
      }
      if(method==='PUT'&&!u.search){
        const body=JSON.parse(req.postData()||'{}');
        // Validate the actual generated protocol, not a copied fake request.
        if(body.branch!=='main'||body.sha!==sha||typeof body.content!=='string'){
          report.requests.blocked.push({method,reason:'unexpected branch, revision hash or payload structure'});return r.abort('blockedbyclient');
        }
        report.requests.write++;
        if(writeMode!==200)return r.fulfill({status:writeMode,headers:cors,body:'{}'});
        remote=JSON.parse(Buffer.from(body.content,'base64').toString('utf8'));sha='2222222222222222222222222222222222222222';
        return r.fulfill({status:200,headers:cors,body:JSON.stringify({content:{sha}})});
      }
    }
    report.requests.blocked.push({method,location:u.origin+u.pathname});return r.abort('blockedbyclient');
  });
  if(typeof context.routeWebSocket==='function')await context.routeWebSocket('**/*',ws=>{report.requests.blocked.push({method:'WebSocket'});ws.close();});
  await context.addInitScript(({oldToken})=>{
    if(location.hostname!=='nav.test')return;
    if(!sessionStorage.getItem('qa-seeded')){
      localStorage.setItem('nav_gh_config',JSON.stringify({owner:'NanZhou126',repo:'my-nav',branch:'main',path:'data/nav_data.json',token:oldToken}));
      sessionStorage.setItem('qa-seeded','yes');
    }
    window.qaLegacyReads=0;const oldGet=Storage.prototype.getItem;
    Storage.prototype.getItem=function(key){if(key==='nav_gh_config')window.qaLegacyReads++;return oldGet.call(this,key);};
  },{oldToken:LEGACY});
  const page=await context.newPage();
  const expectedDialogs=[],dialogProblems=[];
  page.on('dialog',async dialog=>{
   const d=expectedDialogs.shift();
   if(!d||d.type!==dialog.type()||!dialog.message().includes(d.contains)){dialogProblems.push('unexpected '+dialog.type());await dialog.dismiss();return;}
   if(d.accept)await dialog.accept();else await dialog.dismiss();
  });
  const clickConfirm=async(locator,contains,accept)=>{expectedDialogs.push({type:'confirm',contains,accept});await locator.click();};
  const alertFor=async(locator,contains)=>{expectedDialogs.push({type:'alert',contains,accept:true});await locator.click();};
  const oldExists=()=>page.evaluate(()=>Array.from({length:localStorage.length},(_,i)=>localStorage.key(i)).includes('nav_gh_config'));
  const storageContains=(value)=>page.evaluate(v=>[...Array.from({length:localStorage.length},(_,i)=>localStorage.getItem(localStorage.key(i))),...Array.from({length:sessionStorage.length},(_,i)=>sessionStorage.getItem(sessionStorage.key(i)))].some(x=>x&&x.includes(v)),value);
  const closeGh=async()=>{await page.locator('#ghConfigModal .btn-cancel').last().click();await page.locator('#ghConfigModal').waitFor({state:'hidden'});};
  const openGh=async()=>{await page.locator('#ghConfigBtn').click();await page.locator('#ghConfigModal').waitFor({state:'visible'});};
  const enter=async()=>{
    await page.locator('#adminToggleBtn').click();
    await page.locator('#adminPwdInput').fill(PASS);await page.locator('#adminModal .btn-confirm').click();
    await page.locator('#ghConfigBtn').waitFor({state:'visible'});
  };
  const msg=async txt=>page.locator('#ghTestResult').filter({hasText:txt}).waitFor();
  const status=async txt=>page.locator('#resultStatus').filter({hasText:txt}).waitFor();
  await step('legacy key name detected; its value remains unread and untouched at startup',async()=>{
   await page.goto(HOME,{waitUntil:'domcontentloaded'});await status('共 7 个工具');report.sandboxEvidence=await sandboxEvidence();
   assert.equal(await page.evaluate(()=>navigator.onLine),false);assert.equal(await page.evaluate(()=>window.qaLegacyReads),0);
   assert.ok(await oldExists());assert.ok(await page.locator('#legacyNotice').isVisible());assert.equal(report.requests.read,0);
  });
  await step('local edit switch: keyboard focus, cancel and explicit test-only password',async()=>{
   await page.locator('#adminToggleBtn').click();const field=page.locator('#adminPwdInput');
   assert.ok(await field.evaluate(x=>x===document.activeElement));await field.press('Shift+Tab');
   assert.ok(await page.locator('#adminModal .btn-confirm').evaluate(x=>x===document.activeElement));
   await page.locator('#adminModal .btn-confirm').press('Tab');assert.ok(await field.evaluate(x=>x===document.activeElement));
   await field.press('Escape');assert.ok(await page.locator('#adminToggleBtn').evaluate(x=>x===document.activeElement));
   await enter();assert.equal(await field.inputValue(),'');
  });
  await step('migration requires explicit choice; cancel does not even read old configuration',async()=>{
   await openGh();assert.equal(await page.locator('#ghToken').inputValue(),'');
   assert.ok(await page.locator('#ghLegacyNotice').isVisible());
   const migrate=page.getByRole('button',{name:'迁移目标并清理旧配置'});
   await clickConfirm(migrate,'仅迁移旧仓库',false);
   assert.ok(await oldExists());assert.equal(await page.evaluate(()=>window.qaLegacyReads),0);
   await clickConfirm(migrate,'仅迁移旧仓库',true);await msg('已清理旧本机配置');
   assert.equal(await oldExists(),false);assert.equal(await page.evaluate(()=>window.qaLegacyReads),1);
   const meta=await page.evaluate(()=>JSON.parse(localStorage.getItem('nav_gh_meta_v2')));
   assert.deepEqual(Object.keys(meta).sort(),['branch','owner','path','repo']);assert.equal(await storageContains(LEGACY),false);
   assert.equal(await page.locator('#ghToken').inputValue(),'');assert.equal(report.requests.read,0);
   await closeGh();await status('共 7 个工具');
  });
  const evilName="QA类别 <img src=x onerror=alert('bad')>";
  const toolName="QA组件 <img src=x onerror=alert('bad')>";
  await step('category names are text, not markup; mobile local add is functional',async()=>{
    await page.locator('.mobile-actions button').first().click();await page.locator('#catName').fill(evilName);
    await page.locator('#catModal .btn-confirm').click();await page.locator('#catModal').waitFor({state:'hidden'});
    assert.ok((await page.locator('#mobileCategory').textContent()).includes(evilName));
    assert.equal(await page.locator('#mobileCategory img').count(),0);
    await status('本机草稿');assert.equal(report.requests.write,0);
  });
  await step('form rejects executable, protocol-relative and credential-bearing links; safely stores valid link',async()=>{
    await page.locator('.add-tool-btn').click();const input=page.locator('#toolUrl');
    await page.locator('#toolName').fill(toolName);
    await input.fill('tools/写作润色.html');await alertFor(page.locator('#toolModal .btn-confirm'),'该工具已退役');assert.ok(await page.locator('#toolModal').isVisible());
    for(const bad of ['javascript:alert(1)','//example.invalid/','https://fixture:password@example.invalid/','https:example.invalid']){
      await input.fill(bad);await alertFor(page.locator('#toolModal .btn-confirm'),'请输入无内嵌账号密码');assert.ok(await page.locator('#toolModal').isVisible());
    }
    const option=page.locator('#toolCat option').filter({hasText:'QA类别'});assert.equal(await option.count(),1);
    assert.ok((await option.textContent()).includes(evilName));assert.equal(await page.locator('#toolCat img').count(),0);
    await page.locator('#toolCat').selectOption(await option.getAttribute('value'));await input.fill('tools/qa-fixture.html');
    await page.locator('#toolModal .btn-confirm').click();await page.locator('#toolModal').waitFor({state:'hidden'});
    assert.ok((await page.locator('#cardsGrid').textContent()).includes(toolName));assert.equal(await page.locator('#cardsGrid img').count(),0);
    await status('共 8 个工具');assert.equal(report.requests.write,0);assert.equal(report.requests.read,0);
  });
  await step('local draft survives refresh; no session PAT stored or auto-published',async()=>{
    await page.reload({waitUntil:'domcontentloaded'});await status('本机草稿');await status('共 8 个工具');
    assert.equal(report.requests.read,0);assert.equal(report.requests.write,0);assert.ok((await page.locator('#cardsGrid').textContent()).includes(toolName));
    await enter();await openGh();assert.equal(await page.locator('#ghToken').inputValue(),'');
    assert.ok(await page.locator('#ghPublishBtn').isDisabled());assert.ok(await page.locator('#ghDiscardBtn').isEnabled());
  });
  await step('mistargeted repository and invalid branch do not overwrite local draft or send requests',async()=>{
    const repo=page.locator('#ghRepo'),branch=page.locator('#ghBranch');
    await repo.fill('my-nav-other');await page.locator('#ghConfigModal .btn-confirm').last().click();await msg('本机草稿属于当前仓库');
    await repo.fill('my-nav');await branch.fill('../bad');await page.locator('#ghConfigModal .btn-confirm').last().click();await msg('格式有误');
    await branch.fill('main');assert.equal(report.requests.read,0);assert.equal(report.requests.write,0);
  });
  await step('fake session PAT saved in memory only; read-only test does not claim write authority',async()=>{
    await page.locator('#ghToken').fill(TOKEN);
    await page.locator('#ghConfigModal .btn-confirm').last().click();await page.locator('#ghConfigModal').waitFor({state:'hidden'});
    assert.equal(await storageContains(TOKEN),false);assert.equal(report.requests.write,0);await openGh();
    assert.equal(await page.locator('#ghToken').inputValue(),'');assert.ok(await page.locator('#ghPublishBtn').isEnabled());
    await page.getByRole('button',{name:'测试读取',exact:true}).click();await msg('未测试写入权限');
    assert.equal(report.requests.read,1);assert.equal(report.requests.write,0);
  });
  await step('GitHub 403 and remote data conflict never trigger a write or echo credential',async()=>{
    readMode=403;await page.locator('#ghPublishBtn').click();await msg('未写入');
    assert.equal(report.requests.write,0);assert.ok(!(await page.locator('#ghTestResult').textContent()).includes(TOKEN));
    readMode=200;remote.tools[0].desc='synthetic competing update';await page.locator('#ghPublishBtn').click();await msg('不能覆盖');
    assert.equal(report.requests.write,0);remote=structuredClone(original);
  });
  await step('404 is ambiguous and requires confirmation; cancel leaves draft and performs no PUT',async()=>{
    readMode=404;await clickConfirm(page.locator('#ghPublishBtn'),'可能无权读取',false);await msg('已取消');assert.equal(report.requests.write,0);
    readMode=200;await clickConfirm(page.locator('#ghPublishBtn'),'将本机草稿写入',false);await msg('已取消');assert.equal(report.requests.write,0);
  });
  await step('confirmed update uses SHA and expected target, preserves all original entries, and reads back content',async()=>{
    await clickConfirm(page.locator('#ghPublishBtn'),'将本机草稿写入',true);await msg('GitHub 文件已写入并核对');
    assert.equal(report.requests.write,1);assert.equal(remote.tools.length,8);
    for(const t of original.tools)assert.deepEqual(remote.tools.find(x=>x.id===t.id),t);
    assert.ok(remote.tools.some(t=>t.name===toolName&&t.url==='tools/qa-fixture.html'));
    assert.equal(await page.evaluate(()=>localStorage.getItem('nav_data_draft_v2')),null);
    assert.equal(await storageContains(TOKEN),false);
  });
  await step('exit management clears session authorization; reopening neither reveals nor reuses PAT',async()=>{
    await closeGh();await page.locator('#adminToggleBtn').click();await enter();await openGh();assert.equal(await page.locator('#ghToken').inputValue(),'');
    assert.match(await page.locator('#ghSessionInfo').textContent(),/未提供本次 Token/);
    const before=report.requests.read;await page.getByRole('button',{name:'测试读取',exact:true}).click();await msg('填写有效仓库目标');
    assert.equal(report.requests.read,before);assert.equal(await storageContains(TOKEN),false);await closeGh();
  });
  await step('no real requests, dialogs or page script errors',async()=>{
    assert.equal(await page.evaluate(()=>navigator.onLine),false);assert.deepEqual(dialogProblems,[]);assert.deepEqual(expectedDialogs,[]);
    assert.deepEqual(report.requests.blocked,[]);assert.deepEqual(report.pageErrors,[]);
  });
  report.passed=true;
 }finally{if(context)await context.close();await browser.close();}
}
main().catch(e=>{report.error=String(e.message||e);report.passed=false;}).finally(()=>{process.stdout.write(JSON.stringify(report)+'\n');if(!report.passed)process.exitCode=1;});

