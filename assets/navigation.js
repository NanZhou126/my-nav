// ── 配置 ──────────────────────────────────────────────────────────────────────
// 修改密码：浏览器控制台执行
// crypto.subtle.digest('SHA-256',new TextEncoder().encode('新密码')).then(b=>console.log([...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')))
const ADMIN_PASSWORD_HASH = 'dbecea14bd9749898d6431f16d8191c1e8084379660ed4e293b18d36510ab610';

// ── 默认数据 ──────────────────────────────────────────────────────────────────
const DEFAULT_DATA = {
  "categories": [
    {
      "id": "id1773937471052707",
      "name": "文件处理",
      "icon": "🗂️"
    },
    {
      "id": "id1773937492422741",
      "name": "数据处理",
      "icon": "📈",
      "parentId": "id1773937471052707"
    },
    {
      "id": "id1773937637529174",
      "name": "网址收藏",
      "icon": "🌐"
    },
    {
      "id": "id1773937657172455",
      "name": "开发工具",
      "icon": "🖥️",
      "parentId": "id1773937637529174"
    },
    {
      "id": "id1773942842572976",
      "name": "数据分析",
      "icon": "📋",
      "parentId": "id1773937471052707"
    },
    {
      "id": "id1773943602268629",
      "name": "AI工具",
      "icon": "🗃️"
    }
  ],
  "tools": [
    {
      "id": "id1773937546495532",
      "name": "EXCEL合并工具",
      "url": "tools/EXCEL合并.html",
      "desc": "",
      "cat": "id1773937492422741",
      "type": "html",
      "icon": "📊",
      "color": "#dbeafe"
    },
    {
      "id": "id1773937599203741",
      "name": "EXCEL笛卡尔积",
      "url": "tools/EXCEL笛卡尔积工具.html",
      "desc": "",
      "cat": "id1773937492422741",
      "type": "html",
      "icon": "📊",
      "color": "#dbeafe"
    },
    {
      "id": "id1773937695252770",
      "name": "网站部署",
      "url": "https://dash.cloudflare.com/",
      "desc": "",
      "cat": "id1773937657172455",
      "type": "url",
      "icon": "🧩",
      "color": "#dbeafe"
    },
    {
      "id": "id1773937724075904",
      "name": "Github",
      "url": "https://github.com/",
      "desc": "",
      "cat": "id1773937657172455",
      "type": "html",
      "icon": "🧩",
      "color": "#dbeafe"
    },
    {
      "id": "id1773937757484877",
      "name": "Claude Code镜像",
      "url": "https://claude.aigc.bar/",
      "desc": "",
      "cat": "id1773937657172455",
      "type": "html",
      "icon": "🧩",
      "color": "#dbeafe"
    },
    {
      "id": "id1774195079571975",
      "name": "EXCEL模板数据填充",
      "url": "tools/EXCEL模板数据填充工具.html",
      "desc": "",
      "cat": "id1773937492422741",
      "type": "html",
      "icon": "📊",
      "color": "#e0f2fe"
    },
    {
      "id": "zhiyi-private-pilot",
      "name": "智弈",
      "url": "https://arena.yhtools.top/",
      "desc": "AI 模拟炒股与策略竞技（私人登录）",
      "cat": "id1773943602268629",
      "type": "url",
      "icon": "📈",
      "color": "#dbeafe"
    }
  ]
};

// Owner retired these exact entries. Do not restore them from old directory caches/drafts or remote data.
const NAV_RETIRED_IDS=new Set(['id1773942779595945','id177394361750582']);
const NAV_RETIRED_NAMES=new Set(['文档分析问答助手','写作润色']);
const NAV_RETIRED_PATHS=new Set(['/tools/文档分析问答助手.html','/tools/写作润色.html']);
function navIsRetired(t){
  if(!t||typeof t!=='object')return false;
  if(NAV_RETIRED_IDS.has(t.id)||NAV_RETIRED_NAMES.has(String(t.name||'').trim()))return true;
  try{
    const u=new URL(String(t.url||''),'https://yhtools.top/');
    return (u.hostname==='yhtools.top'||u.hostname==='www.yhtools.top')&&NAV_RETIRED_PATHS.has(decodeURIComponent(u.pathname));
  }catch{return false;}
}
function navRemoveRetired(catalog){
  if(!catalog||!Array.isArray(catalog.tools))return catalog;
  return {...catalog,tools:catalog.tools.filter(t=>!navIsRetired(t))};
}

const EMOJIS = ['📊','🔗','⚡','🛠️','📄','📋','🗂️','🔍','📈','📉','💡','🧮','🧰','📦','🔧','✂️','🖨️','💾','📥','📤','🎯','🔄','⚙️','🧩','🌐','📌','🗃️','📝','🖥️','📱','🔐'];
const COLORS  = ['#dbeafe','#ede9fe','#dcfce7','#fef9c3','#fce7f3','#ffedd5','#e0f2fe','#f1f5f9','#fef2f2','#ecfdf5','#fff7ed','#f0fdf4'];

// ── 状态 & GitHub 配置 ────────────────────────────────────────────────────────
const STORAGE_KEY   = 'nav_data_v3';
const GH_LEGACY_KEY = 'nav_gh_config'; // Only inspect its contents after explicit user migration.
const GH_META_KEY = 'nav_gh_meta_v2';
const NAV_DRAFT_KEY = 'nav_data_draft_v2';
const NAV_CACHE_TARGET_KEY = 'nav_cache_target_v2';

// ── 公开读取配置（必填！所有访客共享，无需 Token）────────────────────────────
// ⚠️ 这里直接硬编码仓库信息，所有人打开页面都会自动从 GitHub 读取最新数据
// 仓库必须是 public，或者文件本身是 public 可访问的
const RAW_OWNER  = 'NanZhou126';        // ← 你的 GitHub 用户名
const RAW_REPO   = 'my-nav';            // ← 你的仓库名
const RAW_BRANCH = 'main';
const RAW_PATH   = 'data/nav_data.json';



function navClone(x){return JSON.parse(JSON.stringify(x));}
function navCatalogValid(x){
  return !!x && Array.isArray(x.categories) && Array.isArray(x.tools) &&
    x.categories.every(c=>c&&typeof c.id==='string'&&typeof c.name==='string') &&
    x.tools.every(t=>t&&typeof t.id==='string'&&typeof t.name==='string'&&typeof t.url==='string');
}
function ghDefaultTarget(){return {owner:RAW_OWNER,repo:RAW_REPO,branch:RAW_BRANCH,path:RAW_PATH};}
function ghValidateTarget(x){
  if(!x||typeof x!=='object')return null;
  const {owner,repo,branch,path}=x;
  if(![owner,repo,branch,path].every(v=>typeof v==='string'&&v.length>0&&v===v.trim()))return null;
  if(!/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(owner)||!/^[A-Za-z0-9._-]{1,100}$/.test(repo)||repo==='.'||repo==='..')return null;
  if(branch.length>256||/[\u0000-\u0020\u007f~^:?*[\]\\]/.test(branch)||branch.includes('..')||branch.includes('@{')||branch.split('/').some(v=>!v||v.startsWith('.')||v.endsWith('.')||v.endsWith('.lock')))return null;
  if(path.length>1024||/[\u0000-\u001f\u007f\\]/.test(path)||path.split('/').some(v=>!v||v==='.'||v==='..'))return null;
  return {owner,repo,branch,path}; // Explicit whitelist: never copy any token or extra fields.
}
function ghTargetKey(t){return JSON.stringify([t.owner.toLowerCase(),t.repo.toLowerCase(),t.branch,t.path]);}
function ghSameTarget(a,b){return !!a&&!!b&&ghTargetKey(a)===ghTargetKey(b);}
function ghStoredMeta(){
  try{return ghValidateTarget(JSON.parse(localStorage.getItem(GH_META_KEY)||'null'));}catch{return null;}
}
function ghLegacyExists(){
  // Check storage key names only. Do not fetch, parse, show or reuse any legacy token at startup.
  try{for(let i=0;i<localStorage.length;i++)if(localStorage.key(i)===GH_LEGACY_KEY)return true;}catch{}
  return false;
}
let ghConfig=ghStoredMeta()||ghDefaultTarget();
let ghSessionToken='',ghSessionEpoch=0,ghBusy=false;
let navDraft=(()=>{
  try{const x=JSON.parse(localStorage.getItem(NAV_DRAFT_KEY)||'null');
    return x&&ghValidateTarget(x.target)&&navCatalogValid(x.base)&&navCatalogValid(x.data)?{target:ghValidateTarget(x.target),base:navRemoveRetired(x.base),data:navRemoveRetired(x.data)}:null;
  }catch{return null;}
})();
let navCatalogState='loading';
let data=(()=>{
  if(navDraft){ghConfig=navDraft.target;navCatalogState='draft';return navClone(navDraft.data);}
  try{
    const cacheKey=localStorage.getItem(NAV_CACHE_TARGET_KEY);
    if(cacheKey===ghTargetKey(ghConfig)||(!cacheKey&&ghSameTarget(ghConfig,ghDefaultTarget()))){
      const cached=JSON.parse(localStorage.getItem(STORAGE_KEY)||'null');
      if(navCatalogValid(cached)){navCatalogState='cached';return navRemoveRetired(cached);}
      // Preserve same-origin older public directory cache only for default target.
      if(ghSameTarget(ghConfig,ghDefaultTarget()))for(const k of ['nav_data_v2','nav_data_v1']){
        const old=JSON.parse(localStorage.getItem(k)||'null');
        if(navCatalogValid(old)){old.tools=old.tools.map(t=>({type:'html',...t}));navCatalogState='cached';return navRemoveRetired(old);}
      }
    }
  }catch{}
  return navRemoveRetired(navClone(DEFAULT_DATA));
})();
let navBaseline=navClone(navDraft?navDraft.base:data);
let navDraftPersisted=true;



let currentCat    = 'all';
let isAdmin       = false;
let editingToolId = null;
let editingCatId  = null;
let selEmoji      = EMOJIS[0];
let selColor      = COLORS[0];
let selCatEmoji   = '📁';
let selToolType   = 'html';
let catExpanded   = {};


// Public reads and session-scoped GitHub authorization are separate. No write on read failure.
function ghPath(t){return t.path.split('/').map(encodeURIComponent).join('/');}
function ghApiUrl(t,read=false){
  const u=new URL('https://api.github.com/repos/'+encodeURIComponent(t.owner)+'/'+encodeURIComponent(t.repo)+'/contents/'+ghPath(t));
  if(read)u.searchParams.set('ref',t.branch);return u.href;
}
async function rawLoad(t=ghConfig){
  const rawUrl='https://raw.githubusercontent.com/'+encodeURIComponent(t.owner)+'/'+encodeURIComponent(t.repo)+'/'+encodeURIComponent(t.branch)+'/'+ghPath(t);
  const urls=ghSameTarget(t,ghDefaultTarget())?['./'+RAW_PATH,rawUrl]:[rawUrl];
  for(const url of urls){
    try{
      const res=await fetch(url+'?t='+Date.now(),{cache:'no-store',redirect:'error',credentials:'omit'});
      if(!res.ok)continue;
      const json=await res.json();if(!navCatalogValid(json))continue;
      return navRemoveRetired(json);
    }catch{}
  }
  return null;
}
function ghHeaders(token){
  return {'Accept':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(token?{'Authorization':'Bearer '+token}:{})};
}
async function ghRead(t,token){
  if(!token)return {kind:'error',status:0};
  try{
    const res=await fetch(ghApiUrl(t,true),{headers:ghHeaders(token),cache:'no-store',redirect:'error',credentials:'omit'});
    if(res.status===404)return {kind:'missing',status:404};
    if(!res.ok)return {kind:'error',status:res.status};
    const json=await res.json();
    if(typeof json.content!=='string'||typeof json.sha!=='string'||!json.sha)return {kind:'error',status:0};
    const raw=Uint8Array.from(atob(json.content.replace(/\s/g,'')),c=>c.charCodeAt(0));
    const decoded=JSON.parse(new TextDecoder('utf-8').decode(raw));
    if(!navCatalogValid(decoded))return {kind:'error',status:0};
    return {kind:'ok',data:navRemoveRetired(decoded),sha:json.sha,hasRetired:decoded.tools.some(navIsRetired)};
  }catch{return {kind:'error',status:0};}
}
async function ghWrite(t,token,payload,sha){
  const content=btoa(unescape(encodeURIComponent(JSON.stringify(navRemoveRetired(payload),null,2))));
  const request={message:'更新工具导航目录',content,branch:t.branch};
  if(sha)request.sha=sha;
  try{
    const res=await fetch(ghApiUrl(t),{method:'PUT',headers:{...ghHeaders(token),'Content-Type':'application/json'},body:JSON.stringify(request),redirect:'error',credentials:'omit'});
    // Do not surface remote response bodies; they could contain arbitrary untrusted strings.
    if(!res.ok)return {ok:false,status:res.status};
    return {ok:true,status:res.status};
  }catch{return {ok:false,status:0};}
}
function ghCanonical(x){
  if(Array.isArray(x))return '['+x.map(ghCanonical).join(',')+']';
  if(x&&typeof x==='object')return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+ghCanonical(x[k])).join(',')+'}';
  return JSON.stringify(x);
}
function ghSameData(a,b){return ghCanonical(a)===ghCanonical(b);}
function navApplyRemote(remote,target){
  if(!remote||!ghSameTarget(target,ghConfig)||navDraft)return false;
  remote=navRemoveRetired(remote);data=navClone(remote);navBaseline=navClone(remote);navCatalogState='ready';
  try{localStorage.setItem(STORAGE_KEY,JSON.stringify(remote));localStorage.setItem(NAV_CACHE_TARGET_KEY,ghTargetKey(target));}catch{}
  selectCat(currentCat);return true;
}
async function navRefreshPublic(){
  const target=navClone(ghConfig),remote=await rawLoad(target);
  if(!ghSameTarget(target,ghConfig))return;
  if(navApplyRemote(remote,target))return;
  if(navDraft){navCatalogState='draft';selectCat(currentCat);}
  else if(navCatalogState==='loading'){navCatalogState='fallback';selectCat(currentCat);}
}


// ── 同步状态提示条 ────────────────────────────────────────────────────────────
let _syncTimer = null;
function showSyncStatus(type, msg) {
  let el = document.getElementById('syncStatus');
  if (!el) {
    el = document.createElement('div');
    el.id = 'syncStatus';
    el.style.cssText = 'position:fixed;bottom:20px;right:20px;z-index:9999;padding:10px 18px;border-radius:30px;font-size:0.85rem;font-weight:600;box-shadow:0 4px 20px rgba(0,0,0,0.15);transition:opacity 0.3s;display:flex;align-items:center;gap:8px;font-family:inherit;';
    document.body.appendChild(el);
  }
  const styles = { loading:{bg:'#e0f2fe',color:'#0369a1',icon:'⏳'}, ok:{bg:'#dcfce7',color:'#15803d',icon:'✅'}, warn:{bg:'#fef9c3',color:'#a16207',icon:'⚠️'}, error:{bg:'#fee2e2',color:'#dc2626',icon:'❌'} };
  const s = styles[type] || styles.ok;
  el.style.background = s.bg; el.style.color = s.color;
  el.textContent = s.icon + ' ' + msg;
  el.style.opacity = '1';
  clearTimeout(_syncTimer);
  _syncTimer=setTimeout(()=>{el.style.opacity='0';},type==='ok'?3000:6000);
}


// Changes are saved exclusively as local drafts. Only the explicit Publish action requests PUT.
function navPersistDraft(){
  try{
    if(navDraft)localStorage.setItem(NAV_DRAFT_KEY,JSON.stringify(navDraft));
    else localStorage.removeItem(NAV_DRAFT_KEY);
    return true;
  }catch{return false;}
}
function save(){
  if(!isAdmin)return false;
  data=navRemoveRetired(data);
  if(!navDraft)navDraft={target:navClone(ghConfig),base:navClone(navBaseline),data:navClone(data)};
  else navDraft.data=navClone(data);
  navCatalogState='draft';navDraftPersisted=navPersistDraft();if(!navDraftPersisted)showSyncStatus('error','草稿仅在当前页面，浏览器存储失败');
  updateGhBtn();return true;
}
function genId(){return 'id'+Date.now()+Math.floor(Math.random()*999);}
function ghForgetSession(){
  ghSessionToken='';ghSessionEpoch++;
  const field=document.getElementById('ghToken');if(field)field.value='';
  updateGhBtn();
}
function ghUiMessage(message,type='warn'){
  const el=document.getElementById('ghTestResult');el.style.display='block';
  const colors=type==='ok'?['#dcfce7','#15803d']:type==='error'?['#fee2e2','#b91c1c']:['#fef9c3','#92400e'];
  el.style.background=colors[0];el.style.color=colors[1];el.textContent=message;
}
function ghFormTarget(){
  return ghValidateTarget({owner:document.getElementById('ghOwner').value.trim(),repo:document.getElementById('ghRepo').value.trim(),branch:document.getElementById('ghBranch').value.trim()||'main',path:document.getElementById('ghPath').value.trim()||'data/nav_data.json'});
}
function ghFillTarget(){
  for(const [id,k] of [['ghOwner','owner'],['ghRepo','repo'],['ghBranch','branch'],['ghPath','path']])document.getElementById(id).value=ghConfig[k];
}
function ghStoreTarget(t){
  try{localStorage.setItem(GH_META_KEY,JSON.stringify(t));return true;}catch{return false;}
}
function openGhConfigModal(){
  if(!isAdmin)return;
  ghFillTarget();document.getElementById('ghToken').value='';
  document.getElementById('ghTestResult').style.display='none';
  updateGhBtn();openModal('ghConfigModal');
}
async function saveGhConfig(){
  if(!isAdmin||ghBusy)return;
  const target=ghFormTarget(),field=document.getElementById('ghToken');
  if(!target){ghUiMessage('仓库、分支或文件路径格式有误。','error');return;}
  if(navDraft&&!ghSameTarget(target,navDraft.target)){ghUiMessage('本机草稿属于当前仓库。请先发布或明确放弃草稿，再切换仓库。','error');return;}
  const token=field.value.trim();
  if(/[\r\n]/.test(token)){ghUiMessage('Token 格式有误。','error');return;}
  const changed=!ghSameTarget(target,ghConfig);
  if(changed){ghForgetSession();data=navClone(DEFAULT_DATA);navBaseline=navClone(data);navCatalogState='loading';}
  ghConfig=target;if(token){ghSessionToken=token;ghSessionEpoch++;}
  field.value='';const stored=ghStoreTarget(target);
  updateGhBtn();closeModal('ghConfigModal');
  if(!stored)showSyncStatus('warn','仓库配置未能写入本机；本次页面仍可用');
  if(navDraft)return;
  if(ghSessionToken){
    const epoch=ghSessionEpoch,auth=await ghRead(target,ghSessionToken);
    if(epoch!==ghSessionEpoch||!ghSameTarget(ghConfig,target))return;
    if(auth.kind==='ok')navApplyRemote(auth.data,target);
    else{showSyncStatus('warn','GitHub 未确认读取权限或文件；未执行任何写入');if(navCatalogState==='loading')await navRefreshPublic();}
  }else if(changed)await navRefreshPublic();
}
async function testGhConnection(){
  if(!isAdmin||ghBusy)return;
  const t=ghFormTarget(),input=document.getElementById('ghToken'),entered=input.value.trim();
  const token=entered||(t&&ghSameTarget(t,ghConfig)?ghSessionToken:'');
  if(!t||!token){ghUiMessage('填写有效仓库目标和本次 Token 后才能测试。','error');return;}
  const result=await ghRead(t,token);
  if(result.kind==='ok')ghUiMessage('已验证此目录文件可读取；未测试写入权限。','ok');
  else if(result.kind==='missing')ghUiMessage('GitHub 返回 404：文件可能不存在，也可能无权读取；未写入。');
  else ghUiMessage(result.status?'GitHub 返回 HTTP '+result.status+'；未写入。':'网络或内容校验失败；未写入。','error');
}
async function publishGhDraft(){
  if(!isAdmin||ghBusy)return;
  if(!navDraft){ghUiMessage('没有未发布的本机草稿。');return;}
  if(!ghSessionToken||!ghSameTarget(navDraft.target,ghConfig)){
    ghUiMessage('请先保存当前仓库的本次 Token；草稿仍留在本机。','error');return;
  }
  const target=navClone(ghConfig),token=ghSessionToken,epoch=ghSessionEpoch,snapshot=navClone(navDraft);
  const where=target.owner+'/'+target.repo+' · '+target.branch+' · '+target.path;
  ghBusy=true;updateGhBtn();
  try{
    const remote=await ghRead(target,token);
    if(epoch!==ghSessionEpoch||!isAdmin||!navDraft||!ghSameTarget(target,ghConfig)||!ghSameData(snapshot.data,navDraft.data)){ghUiMessage('授权或草稿已变化；取消发布。');return;}
    if(remote.kind==='error'){ghUiMessage('不能确认远端状态；草稿保留，未写入。','error');return;}
    if(remote.kind==='ok'&&!ghSameData(remote.data,snapshot.base)){ghUiMessage('远端目录已变化，不能覆盖。草稿保留；请先核对远端内容并处理差异。','error');return;}
    // A GET 404 can also mean missing permission. Never make an automatic creation attempt.
    const action=remote.kind==='missing'?'GitHub 返回 404（可能无权读取）。仅当你确定需要创建新文件且有权限时继续：':'将本机草稿写入以下 GitHub 文件：';
    if(!confirm(action+'\n'+where+'\n这将请求 GitHub 写入正式目录。确定吗？')){ghUiMessage('已取消，草稿仍在本机。');return;}
    if(epoch!==ghSessionEpoch||!isAdmin||!navDraft||!ghSameTarget(target,ghConfig)||!ghSameData(snapshot.data,navDraft.data)){ghUiMessage('授权或草稿已变化；取消发布。');return;}
    if(JSON.stringify(snapshot.data).includes(token)){ghUiMessage('草稿中疑似含有本次凭据；为安全起见禁止发布，请移除后再试。','error');return;}
    const write=await ghWrite(target,token,snapshot.data,remote.kind==='ok'?remote.sha:null);
    if(!write.ok){ghUiMessage(write.status?'GitHub 未确认成功（HTTP '+write.status+'）；保留草稿，请重新读取核对。':'连接中断，无法确认是否写入；保留草稿，请先核对远端。','error');return;}
    if(epoch!==ghSessionEpoch||!isAdmin){ghUiMessage('写入请求已返回，但本次授权已结束；草稿保留，需重新核对远端。');return;}
    const final=await ghRead(target,token);
    if(final.kind!=='ok'||final.hasRetired||!ghSameData(final.data,snapshot.data)){
      ghUiMessage('GitHub 接受了写入请求，但尚不能核对最终文件内容；草稿仍保留，请核对后处理。');return;
    }
    if(!navDraft||!ghSameTarget(target,navDraft.target)||!ghSameData(navDraft.data,snapshot.data)){
      ghUiMessage('远端内容已核对，但本机草稿又有改动；未覆盖本机。');return;
    }
    navDraft=null;const cleared=navPersistDraft();navApplyRemote(final.data,target);
    ghUiMessage(cleared?'GitHub 文件已写入并核对；网站是否部署成功需另查。':'GitHub 文件已核对，但本机旧草稿清理未确认；请检查浏览器存储。',cleared?'ok':'warn');
  }finally{ghBusy=false;updateGhBtn();}
}
async function discardGhDraft(){
  if(!isAdmin||ghBusy||!navDraft)return;
  if(!confirm('确定放弃本机尚未发布的目录草稿？不会修改 GitHub。'))return;
  const old=navDraft;navDraft=null;
  if(!navPersistDraft()){navDraft=old;ghUiMessage('无法清理浏览器草稿；未放弃，也未修改远端。','error');return;}
  data=navClone(old.base);navBaseline=navClone(data);navCatalogState='cached';selectCat(currentCat);
  updateGhBtn();await navRefreshPublic();ghUiMessage('已放弃本机草稿；未修改远端。');
}
function migrateLegacyGh(){
  if(!isAdmin||ghBusy||!ghLegacyExists())return;
  if(!confirm('仅迁移旧仓库、分支、文件路径等非秘密设置；不复用旧 Token，并删除旧浏览器配置。确认？旧 Token 仍应在 GitHub 撤销。'))return;
  try{
    // This is the only access to the old configuration value, explicitly chosen by the user.
    // The target validator whitelists metadata; it never accesses the token property.
    let value=null;try{value=JSON.parse(localStorage.getItem(GH_LEGACY_KEY)||'null');}catch{}
    const target=ghValidateTarget(value);
    if(target&&navDraft&&!ghSameTarget(navDraft.target,target)){ghUiMessage('已有另一仓库的未发布草稿，请先处理；未迁移旧设置。','error');return;}
    if(target){
      if(!ghStoreTarget(target)){ghUiMessage('无法保留旧仓库设置；没有清理旧记录。','error');return;}
      if(!ghSameTarget(target,ghConfig)){data=navClone(DEFAULT_DATA);navBaseline=navClone(data);navCatalogState='loading';}
      ghConfig=target;ghFillTarget();
    }
    localStorage.removeItem(GH_LEGACY_KEY);ghForgetSession();
    updateGhBtn();ghUiMessage('已清理旧本机配置并保留可迁移的非秘密目标。请在 GitHub 撤销旧 Token，再创建最小权限的新 Token。','ok');
    if(!navDraft)navRefreshPublic();
  }catch{ghUiMessage('迁移失败，无法确认旧配置已清理。请核对后重试。','error');}
}
function clearGhConfig(){
  if(!isAdmin||ghBusy)return;
  if(!confirm('结束本次 GitHub 授权并清除新版仓库设置？本机草稿与旧版配置不会被自动删除。'))return;
  ghForgetSession();
  try{localStorage.removeItem(GH_META_KEY);}catch{}
  if(!navDraft){ghConfig=ghDefaultTarget();data=navClone(DEFAULT_DATA);navBaseline=navClone(data);navCatalogState='loading';navRefreshPublic();}
  ghFillTarget();updateGhBtn();ghUiMessage('已结束本次 GitHub 授权；未修改远端。');
}
function updateGhBtn(){
  const btn=document.getElementById('ghConfigBtn');if(!btn)return;
  btn.title=ghSessionToken?'本次 GitHub 授权可用，尚需 GitHub 确认权限':'GitHub 配置 / 本机草稿';
  btn.style.borderColor=ghSessionToken?'#22c55e':'';btn.style.color=ghSessionToken?'#166534':'';
  const legacy=ghLegacyExists();
  document.getElementById('legacyNotice').hidden=!legacy;
  document.getElementById('ghLegacyNotice').hidden=!legacy;
  document.getElementById('ghSessionInfo').textContent=(ghSessionToken?'本次页面已暂存授权凭据（未验证写权限）':'未提供本次 Token，仅可保存本机草稿')+(navDraft?' · 存在未发布草稿':'');
  document.getElementById('ghPublishBtn').disabled=ghBusy||!navDraft||!ghSessionToken;
  document.getElementById('ghDiscardBtn').disabled=ghBusy||!navDraft;
}
window.addEventListener('pagehide',ghForgetSession);



function esc(s)  {
  return String(s)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ── 树形工具 ──────────────────────────────────────────────────────────────────
// 递归获取某节点及其所有后代的 id
function getAllDescendantIds(catId,seen=new Set()){
  if(seen.has(catId))return [];seen.add(catId);
  return [catId,...data.categories.filter(c=>c.parentId===catId).flatMap(c=>getAllDescendantIds(c.id,seen))];
}

// 获取分类（含后代）下的工具
function getToolsByCat(catId) {
  if (catId === 'all') return data.tools;
  const ids = getAllDescendantIds(catId);
  return data.tools.filter(t => ids.includes(t.cat));
}

// 判断将 catId 移到 newParentId 下是否会造成循环
function wouldCreateCycle(catId, newParentId) {
  if (!newParentId) return false;
  return getAllDescendantIds(catId).includes(newParentId);
}

// 目录的浏览层：不写数据、不触碰认证、配置或同步；空描述只补充展示文字。
const navHintByPath = Object.freeze({
  'tools/EXCEL合并.html':'将多份 Excel 表格合并整理。',
  'tools/EXCEL笛卡尔积工具.html':'把不同列的值组合成所有可能的搭配。',
  'tools/EXCEL模板数据填充工具.html':'把已有数据填入 Excel 模板。'
});
function navEl(tag, cls, content) {
  const node=document.createElement(tag);
  if(cls) node.className=cls;
  if(content!=null) node.textContent=String(content);
  return node;
}
function navBtn(cls,text,label,click) {
  const b=navEl('button',cls,text); b.type='button';
  if(label) b.setAttribute('aria-label',label);
  b.addEventListener('click',click); return b;
}

function navResolveSafeUrl(value){
  if(typeof value!=='string'||!value.trim()||value!==value.trim()||/[\u0000-\u001f\u007f\\]/.test(value)||/^\/\/|^#/.test(value))return null;
  const absolute=/^[a-z][a-z\d+.-]*:/i.test(value);
  if(absolute&&!/^https?:\/\//i.test(value))return null;
  try{
    const u=new URL(value,document.baseURI);
    if(u.username||u.password)return null;
    if(['https:','http:'].includes(u.protocol)&&(absolute||u.origin===location.origin))return u;
    if(location.protocol==='file:'&&u.protocol==='file:'&&!absolute)return u;
  }catch{}
  return null;
}
function navInfo(t){
  const dest=navResolveSafeUrl(t.url),local=dest&&dest.origin===location.origin;
  const destination=!dest?'链接待检查':local?'本站工具':dest.hostname;
  const note=String(t.desc||'').trim()||(Object.hasOwn(navHintByPath,t.url)?navHintByPath[t.url]:'');
  return {dest,local,destination,note};
}

function navTrail(catId,map) {
  const trail=[],seen=new Set();let c=map.get(catId);
  while(c && !seen.has(c.id)) {seen.add(c.id);trail.unshift(c);c=map.get(c.parentId);}
  return trail;
}
function navNorm(s){return String(s||'').normalize('NFKC').toLowerCase().trim();}
function navMatches(t,words,map){
  if(!words.length)return true;
  const info=navInfo(t);
  const hay=navNorm([t.name,info.note,info.destination,...navTrail(t.cat,map).map(c=>c.name)].join(' '));
  return words.every(w=>hay.includes(w));
}
function navButtonFocusKey() {
  const b=document.activeElement; return b&&document.getElementById('catList').contains(b)?[b.dataset.action,b.dataset.cat]:null;
}
function navRestoreRailFocus(key) {
  if(!key)return;
  const b=Array.from(document.getElementById('catList').querySelectorAll('button')).find(el=>el.dataset.action===key[0]&&el.dataset.cat===key[1]);
  if(b)b.focus({preventScroll:true});
}
function navSyncIndicator(list) {
  // Actual indicator lives beside the rebuilt list, so CSS retargets its current position during rapid changes.
  if(typeof list.getBoundingClientRect!=='function')return;
  const indicator=document.getElementById('railIndicator'),row=list.querySelector('.cat-row.is-current');
  if(!indicator)return;
  if(!row||!row.getClientRects().length){indicator.style.opacity='0';return;}
  const a=list.getBoundingClientRect(),b=row.getBoundingClientRect();
  indicator.style.setProperty('--indicator-y',(b.top-a.top)+'px');
  indicator.style.setProperty('--indicator-h',b.height+'px');
  indicator.style.opacity='1';
}
function renderSidebar() {
  const focused=navButtonFocusKey();const list=document.getElementById('catList'), mobile=document.getElementById('mobileCategory');
  if(navCatalogState==='loading'){
    list.replaceChildren();navSyncIndicator(list);const pending=navEl('option','','加载分类…');mobile.replaceChildren(pending);mobile.disabled=true;return;
  }
  mobile.disabled=false;
  const tree=document.createDocumentFragment(),options=document.createDocumentFragment(),kids=new Map(),counts=new Map(),map=new Map(data.categories.map(c=>[c.id,c]));
  data.categories.forEach(c=>{const key=map.has(c.parentId)?c.parentId:null;if(!kids.has(key))kids.set(key,[]);kids.get(key).push(c);});
  data.tools.forEach(t=>navTrail(t.cat,map).forEach(c=>counts.set(c.id,(counts.get(c.id)||0)+1)));
  function mark(b,a,id) {b.dataset.action=a;b.dataset.cat=id;return b;}
  function row(cat,depth,visible,seen){
    if(seen.has(cat.id))return;seen.add(cat.id);
    const all=cat.id==='all',children=all?[]:(kids.get(cat.id)||[]),count=all?data.tools.length:(counts.get(cat.id)||0);
    const opt=navEl('option','',(depth?'　'.repeat(Math.min(depth,3))+'↳ ':'')+cat.name+'（'+count+'）');opt.value=cat.id;options.append(opt);
    if(visible) {
      const row=navEl('div','cat-row'+(currentCat===cat.id?' is-current':''));
      row.style.paddingInlineStart=Math.min(depth*10,30)+'px';
      if(children.length) {
        const exp=catExpanded[cat.id]!==false, b=mark(navBtn('cat-expand',exp?'⌄':'›',(exp?'收起':'展开')+cat.name,()=>toggleCatExpand(cat.id)),'expand',cat.id);
        b.setAttribute('aria-expanded',String(exp));row.append(b);
      }else row.append(navEl('span','cat-space'));
      const b=mark(navBtn('cat-select','',cat.name+'，'+count+' 个工具',()=>selectCat(cat.id)),'pick',cat.id);
      if(cat.id===currentCat)b.setAttribute('aria-current','true');
      const icon=navEl('span','cat-icon',cat.icon||'📁');icon.setAttribute('aria-hidden','true');
      b.append(icon,navEl('span','cat-name',cat.name),navEl('span','cat-count',count));row.append(b);
      if(!all) {const actions=navEl('div','cat-actions');actions.append(mark(navBtn('cat-action','✎','编辑分类：'+cat.name,()=>openEditCatModal(cat.id)),'edit',cat.id),mark(navBtn('cat-action','×','删除分类：'+cat.name,()=>deleteCat(cat.id)),'remove',cat.id));row.append(actions);}
      tree.append(row);
    }
    children.forEach(child=>row(child,depth+1,visible&&catExpanded[cat.id]!==false,seen));
  }
  const seen=new Set();
  row({name:'全部工具',id:'all',icon:'▦'},0,true,seen);
  (kids.get(null)||[]).forEach(c=>row(c,0,true,seen));
  list.replaceChildren(tree); mobile.replaceChildren(options);mobile.value=currentCat;
  document.getElementById('mobileEditCategory').hidden=currentCat==='all';
  document.getElementById('mobileDeleteCategory').hidden=currentCat==='all';
  navRestoreRailFocus(focused);navSyncIndicator(list);
}
function toggleCatExpand(catId) {catExpanded[catId]=catExpanded[catId]===false;renderSidebar();}
const navIconShapes=Object.freeze({
  'id1773937546495532':{emoji:'📊',color:'#dbeafe',kind:'file',paths:['M5 5h9v12H5z','M10 9h9v12h-9','M8 11h3M8 14h3M13 16h3M13 18h3']},
  'id1773937599203741':{emoji:'📊',color:'#dbeafe',kind:'file',paths:['M5 5h5v5H5zM14 5h5v5h-5zM5 14h5v5H5zM14 14h5v5h-5z','M10 7.5h4M7.5 10v4M16.5 10v4M10 16.5h4']},
  'id1774195079571975':{emoji:'📊',color:'#e0f2fe',kind:'file',paths:['M6 4h8l4 4v12H6z','M14 4v5h4M9 12h6M9 15h6M9 18h3']},
  'id1773937695252770':{emoji:'🧩',color:'#dbeafe',kind:'web',paths:['M7 17a4 4 0 0 1-.5-8A5.5 5.5 0 0 1 17 10a3.5 3.5 0 1 1 0 7h-3','M9 14l3-3 3 3M12 11v9']},
  'id1773937724075904':{emoji:'🧩',color:'#dbeafe',kind:'web',paths:['M9 7l-4 5 4 5M15 7l4 5-4 5M13 4l-2 16']},
  'id1773937757484877':{emoji:'🧩',color:'#dbeafe',kind:'web',paths:['M4 5h16v14H4z','M7 9l3 3-3 3M13 15h4']},
  'zhiyi-private-pilot':{emoji:'📈',color:'#dbeafe',kind:'arena',paths:['M5 19l4-7 4 3 6-10','M15 5h4v4','M5 5v14h14']}
});
function navCardIcon(t) {
  const shape=Object.hasOwn(navIconShapes,t.id)?navIconShapes[t.id]:null,known=shape&&shape.emoji===t.icon&&shape.color===t.color;
  const icon=navEl('span','card-icon'+(known?' icon-'+shape.kind:''),known&&typeof document.createElementNS==='function'?'':t.icon||'🛠️');
  icon.setAttribute('aria-hidden','true');
  if(known&&typeof document.createElementNS==='function'){
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
    svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.65');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('focusable','false');
    shape.paths.forEach(d=>{const p=document.createElementNS(ns,'path');p.setAttribute('d',d);svg.append(p);});icon.append(svg);
  }else if(/^#[a-f\d]{3,8}$/i.test(t.color||''))icon.style.setProperty('--chip',t.color);
  return icon;
}
function navIsFeature(t) { return t.id==='zhiyi-private-pilot'&&t.url==='https://arena.yhtools.top/'; }
function navMakeCard(t,map,titleLevel,featured=false) {
  const info=navInfo(t),tile=navEl('article','tool-tile'+(featured?' feature-tile':'')),card=navEl(info.dest?'a':'div','tool-card');
  if(info.dest){card.setAttribute('href',t.url);card.target='_blank';card.rel='noopener noreferrer';}
  const icon=navCardIcon(t);
  if(featured){const art=navEl('span','feature-art');art.setAttribute('aria-hidden','true');art.append(navEl('i','feature-ring ring-one'),navEl('i','feature-ring ring-two'),navEl('i','feature-chip','Z'));card.append(art);}
  const body=navEl('div','card-body'),name=navEl(titleLevel,'card-name',t.name),parent=map.get(t.cat);
  const where=info.local&&parent?info.destination+' · '+parent.name:info.local?info.destination:info.dest?'外部网址 · '+info.destination:info.destination;
  body.append(name,navEl('span','card-destination',where));
  const arrow=navEl('span','card-arrow',info.dest?'↗':'–');arrow.setAttribute('aria-hidden','true');card.append(icon,body,arrow);
  if(info.note)card.append(navEl('p','card-desc',info.note));
  if(featured)card.append(navEl('span','feature-cta','进入智弈 ↗'));
  const hint=navEl('span','sr-only',info.dest?'在新标签页打开':'');card.append(hint);
  tile.append(card);
  const tools=navEl('div','card-actions');
  tools.append(navBtn('','编辑','编辑工具：'+t.name,()=>openEditToolModal(t.id)),navBtn('','删除','删除工具：'+t.name,()=>deleteTool(t.id))); tile.append(tools);
  return tile;
}
function navClearSearch() {
  const input=document.getElementById('searchInput');input.value='';handleSearch();input.focus();
}
function renderCards(tools,map,query,allMatches) {
  const grid=document.getElementById('cardsGrid'),f=document.createDocumentFragment(),isInitial=grid.dataset.state==='loading';
  grid.dataset.state=tools.length?'ready':'empty';grid.dataset.motion=isInitial?'initial':'change';grid.dataset.layout='standard';
  if(!tools.length){
    const empty=navEl('div','empty-state');const symbol=navEl('span','empty-symbol','⌕');symbol.setAttribute('aria-hidden','true');empty.append(symbol);
    const title=query?'没有找到匹配的工具':currentCat==='all'?'目录里还没有工具':'这个分类还没有工具';
    empty.append(navEl('h2','',title));
    const recoveryCount=query&&currentCat!=='all'?allMatches.length:0;
    empty.append(navEl('p','',recoveryCount?'当前分类没有匹配项，全部工具中有 '+recoveryCount+' 个结果。':query?'试试其他名称或用途，或者清除搜索。':currentCat==='all'?'添加工具后会出现在这里。':'可以返回全部工具，或换个分类。'));
    const actions=navEl('div','empty-actions');
    if(currentCat!=='all' && (!query||recoveryCount)) actions.append(navBtn(recoveryCount?'soft-button search-recovery':'soft-button',recoveryCount?'在全部工具中查看 '+recoveryCount+' 个结果':'返回全部工具','',()=>{selectCat('all');document.getElementById('searchInput').focus();}));
    if(query)actions.append(navBtn('soft-button','清除搜索','',navClearSearch));
    if(actions.childElementCount)empty.append(actions); f.append(empty);grid.replaceChildren(f);return;
  }
  const grouped=!query&&currentCat==='all', groups=new Map();
  if(grouped){
    data.categories.filter(c=>!c.parentId).forEach(c=>groups.set(c.id,{name:c.name,items:[]}));
    tools.forEach(t=>{const root=navTrail(t.cat,map)[0],k=root?root.id:null;
      if(!groups.has(k))groups.set(k,{name:root?root.name:'未分类',items:[]});groups.get(k).items.push(t);});
  }else groups.set(null,{name:'',items:tools});
  const populated=[...groups.values()].filter(g=>g.items.length),feature=grouped?populated.find(g=>g.items.length===1&&navIsFeature(g.items[0])):null;
  // A single real Arena entry is featured on overview only. No duplicate links, fake metrics or record reordering.
  if(feature){grid.dataset.layout=populated.length===3?'featured':'standard';populated.splice(populated.indexOf(feature),1);populated.unshift(feature);}
  populated.forEach((g,index)=>{
    const special=g===feature,section=navEl(grouped?'section':'div','tool-group'+(special?' feature-group':''));section.dataset.groupKind=special?'feature':'regular';
    if(grouped){const h=navEl('h2','group-title',g.name);h.append(navEl('span','group-count',g.items.length+' 项'));section.append(h);}
    const cards=navEl('div','tool-grid');g.items.forEach((t,i)=>{const tile=navMakeCard(t,map,grouped?'h3':'h2',special);tile.style.setProperty('--enter-step',String(Math.min(index*2+i,6)));cards.append(tile);});section.append(cards);f.append(section);
  });
  grid.replaceChildren(f);
}
function selectCat(catId) {
  const cat=data.categories.find(c=>c.id===catId);currentCat=cat?cat.id:'all';
  document.getElementById('sectionTitle').textContent=cat?cat.name:'全部工具';
  renderSidebar();handleSearch();
}
function handleSearch(){
  const q=document.getElementById('searchInput').value.trim(), words=navNorm(q).split(/\s+/).filter(Boolean);
  const clear=document.getElementById('clearSearch'); clear.hidden=!q; document.querySelector('.shortcut').hidden=!!q;
  const status=document.getElementById('resultStatus');
  if(navCatalogState==='loading'){status.textContent='正在读取工具目录…';const grid=document.getElementById('cardsGrid');grid.dataset.state='loading';grid.dataset.layout='standard';grid.replaceChildren();return;}
  const map=new Map(data.categories.map(c=>[c.id,c])),allMatches=data.tools.filter(t=>navMatches(t,words,map));
  const tools=allMatches.filter(t=>currentCat==='all'||navTrail(t.cat,map).some(c=>c.id===currentCat));
  const source=navCatalogState==='draft'?(navDraftPersisted?'本机草稿 · 尚未发布 · ':'仅当前页面草稿（未能保存）· 尚未发布 · '):navCatalogState==='fallback'?'未取得实时目录 · 内置备用目录 · ':navCatalogState==='cached'?'本机缓存 · ':'';
  status.textContent=source+(q?'找到 '+tools.length+' 个匹配结果':'共 '+tools.length+' 个工具');
  renderCards(tools,map,q,allMatches);
}
document.getElementById('mobileCategory').addEventListener('change',e=>selectCat(e.target.value));
document.getElementById('mobileEditCategory').addEventListener('click',()=>{if(currentCat!=='all')openEditCatModal(currentCat);});
document.getElementById('mobileDeleteCategory').addEventListener('click',()=>{if(currentCat!=='all')deleteCat(currentCat);});
document.getElementById('clearSearch').addEventListener('click',navClearSearch);
// Native touch/pen may defer :active. Mirror the actual contact without preventing scroll or click.
let navPressedCard=null,navPressPointer=null;
function navClearCardPress(e){
  if(e&&e.pointerId!==undefined&&e.pointerId!==navPressPointer)return;
  if(navPressedCard)navPressedCard.classList.remove('is-pressed');
  navPressedCard=null;navPressPointer=null;
}
document.getElementById('cardsGrid').addEventListener('pointerdown',e=>{
  if((e.pointerType!=='touch'&&e.pointerType!=='pen')||e.isPrimary===false||typeof e.target.closest!=='function')return;
  const card=e.target.closest('a.tool-card');if(!card)return;
  navClearCardPress();navPressedCard=card;navPressPointer=e.pointerId;card.classList.add('is-pressed');
});
document.addEventListener('pointerup',navClearCardPress);
document.addEventListener('pointercancel',navClearCardPress);
if(typeof window!=='undefined')window.addEventListener('blur',()=>navClearCardPress());
if(typeof window!=='undefined')window.addEventListener('resize',()=>navSyncIndicator(document.getElementById('catList')),{passive:true});
document.addEventListener('keydown',e=>{
  if(e.isComposing||e.defaultPrevented||e.metaKey||e.ctrlKey||e.altKey||document.querySelector('.modal-overlay.open'))return;
  const field=document.getElementById('searchInput'),target=e.target;
  if(e.key==='Escape'&&target===field&&field.value){e.preventDefault();navClearSearch();}
  else if(e.key==='/'&&!target.isContentEditable&&!/^(INPUT|SELECT|TEXTAREA)$/.test(target.tagName)){e.preventDefault();field.focus();}
});

// ── 管理模式 ──────────────────────────────────────────────────────────────────
function toggleAdminMode() {
  if (isAdmin) {
    isAdmin = false;ghForgetSession();
    document.body.classList.remove('admin-mode');
    const btn = document.getElementById('adminToggleBtn');
    btn.classList.remove('active');
    btn.textContent = '⚙️ 管理';
    document.getElementById('ghConfigBtn').style.display = 'none';
  } else {
    openModal('adminModal');
    document.getElementById('adminPwdInput').value = '';
    document.getElementById('adminPwdInput').focus();
  }
}

async function verifyAdmin() {
  const field=document.getElementById('adminPwdInput'),pwd=field.value;field.value='';
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pwd));
  const hex = [...new Uint8Array(buf)].map(x=>x.toString(16).padStart(2,'0')).join('');
  if (hex === ADMIN_PASSWORD_HASH) {
    isAdmin = true;
    document.body.classList.add('admin-mode');
    const btn = document.getElementById('adminToggleBtn');
    btn.classList.add('active');
    btn.textContent = '管理中 · 点击退出';
    closeModal('adminModal');
    document.getElementById('ghConfigBtn').style.display = '';
  } else {
    const inp = document.getElementById('adminPwdInput');
    inp.style.borderColor = '#ef4444';
    inp.value = ''; inp.placeholder = '❌ 密码错误，请重试';
    setTimeout(() => { inp.style.borderColor=''; inp.placeholder='输入密码…'; }, 1800);
  }
}

// ── 工具类型切换 ──────────────────────────────────────────────────────────────
function switchToolType(type) {
  selToolType = type;
  document.getElementById('typeHtmlBtn').classList.toggle('active', type==='html');
  document.getElementById('typeUrlBtn').classList.toggle('active',  type==='url');
  document.getElementById('toolUrl').placeholder =
    type==='url' ? '例：https://yhtools.top/' : '例：tools/EXCEL合并.html';
}

// ── Picker 构建 ───────────────────────────────────────────────────────────────

function buildEmojiPicker(containerId,selected,fn){
  const handlers={pickEmoji,pickCatEmoji},f=document.createDocumentFragment();
  for(const emoji of EMOJIS){
    const b=navBtn('emoji-opt'+(emoji===selected?' selected':''),emoji,'图标 '+emoji,()=>handlers[fn](emoji,b));
    b.setAttribute('aria-pressed',String(emoji===selected));f.append(b);
  }document.getElementById(containerId).replaceChildren(f);
}
function buildColorPicker(selected){
  const f=document.createDocumentFragment();
  for(const color of COLORS){const b=navBtn('color-opt'+(color===selected?' selected':''),'','颜色 '+color,()=>pickColor(color,b));
    b.style.background=color;b.setAttribute('aria-pressed',String(color===selected));f.append(b);
  }document.getElementById('colorPicker').replaceChildren(f);
}


function pickEmoji(e, el) {
  selEmoji = e;
  document.querySelectorAll('#emojiPicker .emoji-opt').forEach(x=>{x.classList.remove('selected');x.setAttribute('aria-pressed','false');});
  el.classList.add('selected');el.setAttribute('aria-pressed','true');
}
function pickColor(c, el) {
  selColor = c;
  document.querySelectorAll('#colorPicker .color-opt').forEach(x=>{x.classList.remove('selected');x.setAttribute('aria-pressed','false');});
  el.classList.add('selected');el.setAttribute('aria-pressed','true');
}
function pickCatEmoji(e, el) {
  selCatEmoji = e;
  document.querySelectorAll('#catEmojiPicker .emoji-opt').forEach(x=>{x.classList.remove('selected');x.setAttribute('aria-pressed','false');});
  el.classList.add('selected');el.setAttribute('aria-pressed','true');
}

// ── 工具弹窗分类下拉（含层级缩进） ────────────────────────────────────────────

function navCategoryOptions(select,selectedId,excludeIds=[],parentSelector=false){
  const options=document.createDocumentFragment(),seen=new Set();
  if(parentSelector){const p=navEl('option','','— 顶级分类（无上级）—');p.value='';options.append(p);}
  const walk=(cats,depth)=>cats.forEach(c=>{
    if(seen.has(c.id)||excludeIds.includes(c.id))return;seen.add(c.id);
    const option=navEl('option','',(depth?'　'.repeat(Math.min(depth,6))+'└ ':'')+(c.icon||'📁')+' '+c.name);
    option.value=c.id;options.append(option);walk(data.categories.filter(k=>k.parentId===c.id),depth+1);
  });
  const ids=new Set(data.categories.map(c=>c.id));walk(data.categories.filter(c=>!ids.has(c.parentId)),0);
  if(!options.childElementCount){const p=navEl('option','','（暂无分类，请先添加）');p.value='';options.append(p);}
  select.replaceChildren(options);
  if(Array.from(select.options).some(o=>o.value===selectedId))select.value=selectedId;
}
function fillCatSelect(selectedId){navCategoryOptions(document.getElementById('toolCat'),selectedId);}


function openAddToolModal() {
  editingToolId = null;
  selEmoji = EMOJIS[0]; selColor = COLORS[0]; selToolType = 'html';
  document.getElementById('toolModalTitle').textContent = '➕ 添加工具';
  document.getElementById('toolName').value = '';
  document.getElementById('toolUrl').value  = '';
  document.getElementById('toolDesc').value = '';
  switchToolType('html');
  fillCatSelect(currentCat !== 'all' ? currentCat : data.categories[0]?.id);
  buildEmojiPicker('emojiPicker', selEmoji, 'pickEmoji');
  buildColorPicker(selColor);
  openModal('toolModal');
}

function openEditToolModal(id) {
  const t = data.tools.find(x => x.id === id);
  if (!t) return;
  editingToolId = id;
  selEmoji    = t.icon  || EMOJIS[0];
  selColor    = t.color || COLORS[0];
  selToolType = t.type  || 'html';
  document.getElementById('toolModalTitle').textContent = '✏️ 编辑工具';
  document.getElementById('toolName').value = t.name;
  document.getElementById('toolUrl').value  = t.url;
  document.getElementById('toolDesc').value = t.desc || '';
  switchToolType(selToolType);
  fillCatSelect(t.cat);
  buildEmojiPicker('emojiPicker', selEmoji, 'pickEmoji');
  buildColorPicker(selColor);
  openModal('toolModal');
}

function saveToolModal() {
  if(!isAdmin||ghBusy)return;
  const name = document.getElementById('toolName').value.trim();
  const url  = document.getElementById('toolUrl').value.trim();
  const desc = document.getElementById('toolDesc').value.trim();
  const cat  = document.getElementById('toolCat').value;
  if (!name) { alert('请填写名称'); return; }
  if(navIsRetired({id:editingToolId,name,url})){alert('该工具已退役，不可重新添加。');return;}
  if(!navResolveSafeUrl(url)){alert('请输入无内嵌账号密码的 http(s) 网址或本站相对路径；禁止脚本链接及不明确的跳转。');return;}
  if(selToolType==='url'&&!/^https?:\/\//i.test(url)){alert('网址类型的链接需以 http:// 或 https:// 开头');return;}
  if (editingToolId) {
    const t = data.tools.find(x => x.id === editingToolId);
    if (t) Object.assign(t, { name, url, desc, cat, type: selToolType, icon: selEmoji, color: selColor });
  } else {
    data.tools.push({ id: genId(), name, url, desc, cat, type: selToolType, icon: selEmoji, color: selColor });
  }
  save(); closeModal('toolModal'); selectCat(currentCat);
}

function deleteTool(id) {
  if(!isAdmin||ghBusy)return;
  if (!confirm('确定删除此工具？')) return;
  data.tools = data.tools.filter(t => t.id !== id);
  save(); selectCat(currentCat);
}

// ── 分类弹窗：构建父级下拉（树形缩进，排除指定节点） ─────────────────────────

function buildCatParentSelect(selectedParentId,excludeIds=[]){navCategoryOptions(document.getElementById('catParent'),selectedParentId,excludeIds,true);}


function openAddCatModal() {
  editingCatId = null;
  selCatEmoji  = '📁';
  document.getElementById('catModalTitle').textContent = '📁 新增分类';
  document.getElementById('catName').value = '';
  buildCatParentSelect('');
  buildEmojiPicker('catEmojiPicker', selCatEmoji, 'pickCatEmoji');
  openModal('catModal');
}

function openEditCatModal(id) {
  const cat = data.categories.find(c => c.id === id);
  if (!cat) return;
  editingCatId = id;
  selCatEmoji  = cat.icon || '📁';
  document.getElementById('catModalTitle').textContent = '✏️ 编辑分类';
  document.getElementById('catName').value = cat.name;
  // 从父级选项中排除自身及所有后代，防止循环引用
  buildCatParentSelect(cat.parentId || '', getAllDescendantIds(id));
  buildEmojiPicker('catEmojiPicker', selCatEmoji, 'pickCatEmoji');
  openModal('catModal');
}

function saveCatModal() {
  if(!isAdmin||ghBusy)return;
  const name     = document.getElementById('catName').value.trim();
  const parentId = document.getElementById('catParent').value || null;
  if (!name) { alert('请填写分类名称'); return; }

  if (editingCatId) {
    if (wouldCreateCycle(editingCatId, parentId)) {
      alert('不能将分类移到其自身的子分类下'); return;
    }
    const cat = data.categories.find(c => c.id === editingCatId);
    if (cat) {
      cat.name = name;
      cat.icon = selCatEmoji;
      if (parentId) cat.parentId = parentId;
      else delete cat.parentId;
    }
    // 刷新标题（如果正在浏览该分类）
    if (currentCat === editingCatId) {
      document.getElementById('sectionIcon').textContent  = selCatEmoji;
      document.getElementById('sectionTitle').textContent = name;
    }
  } else {
    const newCat = { id: genId(), name, icon: selCatEmoji };
    if (parentId) newCat.parentId = parentId;
    data.categories.push(newCat);
  }

  save(); closeModal('catModal'); selectCat(currentCat);
}

function deleteCat(id) {
  if(!isAdmin||ghBusy)return;
  const descIds = getAllDescendantIds(id).slice(1);  // 后代（不含自身）
  const allIds  = [id, ...descIds];
  const cnt     = data.tools.filter(t => allIds.includes(t.cat)).length;

  let msg = '';
  if (descIds.length && cnt)
    msg = `该分类含 ${descIds.length} 个子分类，共 ${cnt} 个工具（工具保留，仅移出分类）。确定删除？`;
  else if (descIds.length)
    msg = `该分类含 ${descIds.length} 个子分类，将一并删除。确定？`;
  else if (cnt)
    msg = `该分类下有 ${cnt} 个工具（工具保留，仅移出分类）。确定删除？`;
  else
    msg = '确定删除此分类？';

  if (!confirm(msg)) return;
  data.categories = data.categories.filter(c => !allIds.includes(c.id));
  if (allIds.includes(currentCat)) currentCat = 'all';
  save(); selectCat(currentCat);
}

// ── 弹窗控制 ──────────────────────────────────────────────────────────────────
const navModalOpener=new WeakMap();
function openModal(id) {
  const box=document.getElementById(id);navModalOpener.set(box,document.activeElement);box.classList.add('open');
  const input=box.querySelector('input:not([type=hidden]),textarea,select,button');
  if(input)input.focus();
}
function closeModal(id) {
  const box=document.getElementById(id),opener=navModalOpener.get(box);box.classList.remove('open');
  if(id==='ghConfigModal')document.getElementById('ghToken').value='';
  if(id==='adminModal')document.getElementById('adminPwdInput').value='';
  if(opener&&opener.isConnected&&opener.offsetWidth)opener.focus({preventScroll:true});
  else document.getElementById('searchInput').focus({preventScroll:true});
}
document.querySelectorAll('.modal-overlay').forEach(box=>{
  const inner=box.querySelector('.modal'),heading=inner.querySelector('h3');if(!heading.id)heading.id=box.id+'-heading';
  inner.setAttribute('role','dialog');inner.setAttribute('aria-modal','true');inner.setAttribute('aria-labelledby',heading.id);
  inner.querySelectorAll('.form-group').forEach(g=>{const label=g.querySelector('label'),control=g.querySelector('input[id],select[id],textarea[id]');if(label&&control)label.htmlFor=control.id;});
  box.addEventListener('click',e=>{if(e.target===box)closeModal(box.id);});
  box.addEventListener('keydown',e=>{
    if(e.isComposing)return;
    if(e.key==='Escape'){e.preventDefault();closeModal(box.id);return;}
    if(e.key!=='Tab')return;
    const items=Array.from(inner.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex="0"]')).filter(el=>el.offsetWidth||el.offsetHeight);
    const first=items[0],last=items[items.length-1];
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();if(last)last.focus();}
    if(!e.shiftKey&&document.activeElement===last){e.preventDefault();if(first)first.focus();}
  });
});

// ── 可拖拽分割线 ──────────────────────────────────────────────────────────────
(function initResizer() {
  const resizerEl = document.getElementById('resizer');
  const sidebarEl = document.getElementById('sidebar');
  const mainEl    = document.getElementById('mainArea');
  const MIN_W = 140, MAX_W = 480, RESIZER_PX = 5;

  function applyWidth(w) {
    w = Math.max(MIN_W, Math.min(MAX_W, w));
    sidebarEl.style.width       = w + 'px';
    resizerEl.setAttribute('aria-valuenow',String(w));
    resizerEl.style.left        = w + 'px';
    mainEl.style.marginLeft     = (w + RESIZER_PX) + 'px';
    document.documentElement.style.setProperty('--sidebar-w', w + 'px');
    navSyncIndicator(document.getElementById('catList'));
    try { localStorage.setItem('nav_sidebar_w', w); } catch(e) {}
  }

  resizerEl.addEventListener('keydown',e=>{const width=sidebarEl.getBoundingClientRect().width;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'||e.key==='Home'||e.key==='End'){e.preventDefault();applyWidth(e.key==='Home'?MIN_W:e.key==='End'?MAX_W:width+(e.key==='ArrowLeft'?-16:16));}
  });
  // 恢复上次宽度
  try {
    const saved = parseInt(localStorage.getItem('nav_sidebar_w') || '');
    if (saved >= MIN_W && saved <= MAX_W) applyWidth(saved);
  } catch(e) {}

  let dragging = false, startX = 0, startW = 0;

  resizerEl.addEventListener('mousedown', e => {
    dragging = true;
    startX = e.clientX;
    startW = sidebarEl.getBoundingClientRect().width;
    resizerEl.classList.add('dragging');
    document.body.style.cursor     = 'col-resize';
    document.body.style.userSelect = 'none';
    e.preventDefault();
  });
  document.addEventListener('mousemove', e => {
    if (!dragging) return;
    applyWidth(startW + (e.clientX - startX));
  });
  document.addEventListener('mouseup', () => {
    if (!dragging) return;
    dragging = false;
    resizerEl.classList.remove('dragging');
    document.body.style.cursor     = '';
    document.body.style.userSelect = '';
  });

  // 触摸支持
  resizerEl.addEventListener('touchstart', e => {
    dragging = true;
    startX = e.touches[0].clientX;
    startW = sidebarEl.getBoundingClientRect().width;
    resizerEl.classList.add('dragging');
    e.preventDefault();
  }, { passive: false });
  document.addEventListener('touchmove', e => {
    if (!dragging) return;
    applyWidth(startW + (e.touches[0].clientX - startX));
  }, { passive: true });
  document.addEventListener('touchend', () => {
    dragging = false; resizerEl.classList.remove('dragging');
  });
})();

// ── 初始化：仅公开读取；授权需主动操作，本机草稿优先保留。
selectCat('all');updateGhBtn();navRefreshPublic();
