/* No dependencies. This is a DOM contract harness, not a browser or layout test. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict'),test=require('node:test');
const ROOT=path.join(__dirname,'..'), html=fs.readFileSync(path.join(ROOT,'index.html'),'utf8');
const catalog=JSON.parse(fs.readFileSync(path.join(ROOT,'data/nav_data.json'),'utf8'));
const src=fs.readFileSync(path.join(ROOT,'assets/navigation.js'),'utf8'),css=fs.readFileSync(path.join(ROOT,'assets/navigation.css'),'utf8');
const browse=src.slice(src.indexOf('// 目录的浏览层：'),src.indexOf('// ── 管理模式'));
const visibleInputs=['catList','mobileCategory','mobileEditCategory','mobileDeleteCategory','cardsGrid','searchInput','clearSearch','sectionTitle','resultStatus'];
class Element {
  constructor(tag,doc){Object.assign(this,{tagName:tag.toUpperCase(),doc,children:[],dataset:{},attrs:{},events:{},hidden:false,className:'',_text:'',value:'',style:{setProperty(k,v){this[k]=v;}}});}
  set textContent(s){this._text=String(s);this.children=[];}
  get textContent(){return this._text+this.children.map(n=>n.textContent).join('');}
  append(...nodes){for(const node of nodes)node.tagName==='#FRAGMENT'?this.children.push(...node.children):this.children.push(node);}
  replaceChildren(...nodes){this.children=[];this._text='';this.append(...nodes);}
  setAttribute(k,v){this.attrs[k]=String(v);}
  getAttribute(k){return this.attrs[k]??null;}
  addEventListener(type,fn){(this.events[type]??=[]).push(fn);}
  fire(type,extra={}){const e={target:this,key:'',preventDefault(){this.defaultPrevented=true;},...extra};for(const fn of(this.events[type]||[]))fn(e);return e;}
  focus(){this.doc.activeElement=this;}
  contains(n){return this===n||this.children.some(c=>c.contains(n));}
  walk(){return this.children.flatMap(n=>[n,...n.walk()]);}
  querySelectorAll(tag){return this.walk().filter(n=>n.tagName===tag.toUpperCase());}
  get childElementCount(){return this.children.length;}
}
function mount(input=catalog){
  const doc=new Element('document',null);doc.doc=doc;doc.baseURI='https://unit.invalid/';doc.activeElement=doc;
  const ids={};for(const id of visibleInputs)ids[id]=new Element(id==='searchInput'?'input':id==='mobileCategory'?'select':'div',doc);
  doc.createElement=t=>new Element(t,doc);doc.createDocumentFragment=()=>new Element('#fragment',doc);
  doc.getElementById=k=>{assert.ok(k in ids,'test DOM missing '+k);return ids[k];};
  const shortcut=doc.createElement('kbd');doc.querySelector=sel=>sel==='.shortcut'?shortcut:null;
  const data=structuredClone(input), ctx={document:doc,location:new URL(doc.baseURI),URL,data,console};
  vm.createContext(ctx);
  vm.runInContext("let currentCat='all',catExpanded={},navCatalogState='ready',navDraftPersisted=true;\n"+browse,ctx);
  ctx.selectCat('all');
  const search=s=>{ids.searchInput.value=s;ctx.handleSearch();};
  const links=()=>ids.cardsGrid.walk().filter(n=>n.tagName==='A');
  const actions=()=>ids.cardsGrid.walk().filter(n=>n.tagName==='BUTTON');
  const rail=(id,act='pick')=>ids.catList.querySelectorAll('button').find(n=>n.dataset.cat===id&&n.dataset.action===act);
  return {ctx,doc,ids,data,links,rail,search,actions,shortcut};
}
const ai=catalog.categories.find(c=>c.name==='AI工具'),arena=catalog.tools.find(t=>t.url==='https://arena.yhtools.top/'),excel=catalog.tools.find(t=>t.name==='EXCEL合并工具');
const fileRoot=catalog.categories.find(c=>c.name==='文件处理');
function assertDestinationSet(actual,expected){assert.deepEqual(actual.map(a=>a.getAttribute('href')).sort(),expected.map(t=>t.url).sort());}
test('完整首页脚本语法、关键页面结构和新增展示不引入部署依赖',()=>{
  new vm.Script(src);
  for(const id of visibleInputs)assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1,id);
  assert.match(html,/<label[^>]*for="searchInput"/);assert.match(html,/<label[^>]*for="mobileCategory"/);
  assert.match(html,/id="resultStatus" role="status"/); assert.doesNotMatch(css,/@import|fonts\.googleapis/i);assert.equal((html.match(/<script\s+src=/gi)||[]).length,1);assert.match(html,/<script src="\.\/assets\/navigation\.js\?v=[a-f0-9]{12}"/);
  assert.deepEqual(new Set(catalog.tools.map(x=>x.id)).size,catalog.tools.length);
});
test('数据中的每个入口出现一次，工具地址保持原样，编辑和删除不再嵌套在导航链接中',()=>{
 const u=mount();assertDestinationSet(u.links(),catalog.tools);for(const a of u.links()){assert.equal(a.target,'_blank');assert.ok(a.rel.includes('noopener'));assert.equal(a.querySelectorAll('button').length,0);}
 assert.ok(u.links().some(a=>a.getAttribute('href')===arena.url));assert.match(u.ids.resultStatus.textContent,new RegExp(catalog.tools.length+' 个工具'));
});
test('桌面与手机有相同分类；选父级包含子级，选空分类不会混入其他工具',()=>{
 const u=mount();assert.deepEqual(new Set(u.ids.mobileCategory.children.map(x=>x.value)),new Set(['all',...catalog.categories.map(c=>c.id)]));
 u.ids.mobileCategory.value=fileRoot.id;u.ids.mobileCategory.fire('change');
 assert.equal(u.rail(fileRoot.id).getAttribute('aria-current'),'true');assert.ok(u.links().some(a=>a.getAttribute('href')===excel.url));
 const empty=catalog.categories.find(c=>c.name==='数据分析');u.ctx.selectCat(empty.id);assert.equal(u.links().length,0);assert.match(u.ids.cardsGrid.textContent,/这个分类还没有工具/);
 u.actions().find(b=>b.textContent==='返回全部工具').fire('click');assertDestinationSet(u.links(),catalog.tools);
});
test('先搜智弈再点 AI，以及异步目录刷新后，词和结果都不丢失',()=>{
 const u=mount();u.search('智弈');assertDestinationSet(u.links(),[arena]);u.rail(ai.id).fire('click');assert.equal(u.ids.searchInput.value,'智弈');assertDestinationSet(u.links(),[arena]);
 u.ctx.selectCat(ai.id);assert.equal(u.ids.searchInput.value,'智弈');assertDestinationSet(u.links(),[arena]);
});
test('跨分类零命中时能一键扩大范围而不重打关键词',()=>{
 const u=mount();u.ctx.selectCat(fileRoot.id);u.search('智弈');assert.equal(u.links().length,0);assert.match(u.ids.cardsGrid.textContent,/没有找到匹配/);
 u.actions().find(b=>b.textContent==='在全部工具中查看 1 个结果').fire('click');assert.equal(u.ids.searchInput.value,'智弈');assertDestinationSet(u.links(),[arena]);assert.equal(u.doc.activeElement,u.ids.searchInput);
});
test('支持全半角、多关键词、用途、分类和域名，不把“Github”外链错称为本站功能',()=>{
 const u=mount();u.search('ＥＸＣＥＬ 合并');assertDestinationSet(u.links(),[excel]);u.search('所有可能');assert.equal(u.links().length,1);
 u.search('arena.yhtools.top');assertDestinationSet(u.links(),[arena]);u.search(ai.name);assert.equal(u.links().length,catalog.tools.filter(t=>t.cat===ai.id).length);
 u.search('Github');assert.match(u.links()[0].textContent,/外部网址 · github\.com/);
});
test('无结果的清除按钮与键盘快捷键均可恢复；类别可键盘按钮折叠且手机分类不会消失',()=>{
 const u=mount();u.search('根本没有这项工具');assert.equal(u.links().length,0);u.actions().find(b=>b.textContent==='清除搜索').fire('click');assertDestinationSet(u.links(),catalog.tools);
 u.doc.fire('keydown',{key:'/',target:u.doc});assert.equal(u.doc.activeElement,u.ids.searchInput);u.search('智弈');u.doc.fire('keydown',{key:'Escape',target:u.ids.searchInput});assert.equal(u.ids.searchInput.value,'');
 const exp=u.rail(fileRoot.id,'expand');exp.focus();exp.fire('click');assert.equal(u.rail(fileRoot.id,'expand').getAttribute('aria-expanded'),'false');assert.equal(u.doc.activeElement.dataset.action,'expand');
 assert.equal(u.ids.mobileCategory.children.length,catalog.categories.length+1);assert.ok(!u.rail(excel.cat));u.rail(fileRoot.id,'expand').fire('click');assert.ok(u.rail(excel.cat));
});
test('新增真实数据后数量与分组动态变化，不丢未分类项；浏览、搜索不写原始数据',()=>{
 const fixture=structuredClone(catalog);fixture.tools.push({id:'local-fixture',name:'验收专用',url:'tools/fixture.html',cat:'已移除的分类',type:'html',desc:''});
 const u=mount(fixture);assertDestinationSet(u.links(),fixture.tools);assert.match(u.ids.cardsGrid.textContent,/未分类/);
 u.search('验收专用');assert.equal(u.links().length,1);u.ctx.selectCat(ai.id);u.ctx.selectCat('all');assert.deepEqual(u.data,fixture);
});
test('名称过长与特殊字符作为文字保留，现有浏览数据不写仓库',()=>{
 const u=mount({categories:[],tools:[{id:'sample',name:'我的 A&B <草稿> '.repeat(5),url:'tools/example.html',desc:'一段足够长的介绍'.repeat(10),cat:null,type:'html'}]});
 assert.equal(u.links().length,1);assert.match(u.links()[0].textContent,/A&B <草稿>/);assert.equal(u.links()[0].querySelectorAll('button').length,0);
 assert.doesNotMatch(browse,/localStorage\.setItem|ghSave\(|fetch\(/);
});
test('原有管理与同步入口仍绑定到原函数，普通浏览不调用真实写入',()=>{
 for(const a of ['toggleAdminMode','openGhConfigModal','saveToolModal','saveCatModal','verifyAdmin','saveGhConfig']) assert.ok(html.includes('onclick="'+a+'()'),a);
 assert.ok(/let isAdmin\s*=\s*false;/.test(src),'local edit guard');assert.ok(src.includes("['./'+RAW_PATH,rawUrl]"),'same-origin public read preferred');assert.ok(!src.includes('ghConfig.token'),'session token is not stored in metadata');
});
test('冷启动不闪出过期目录；读取失败明确显示备用目录',()=>{const u=mount();vm.runInContext("navCatalogState='loading'",u.ctx);u.ctx.selectCat('all');u.search('智弈');assert.equal(u.links().length,0);assert.equal(u.ids.mobileCategory.disabled,true);assert.match(u.ids.resultStatus.textContent,/正在读取/);vm.runInContext("navCatalogState='ready'",u.ctx);u.ctx.selectCat('all');assert.equal(u.ids.mobileCategory.disabled,false);assert.equal(u.ids.searchInput.value,'智弈');assertDestinationSet(u.links(),[arena]);vm.runInContext("navCatalogState='fallback'",u.ctx);u.ctx.handleSearch();assert.match(u.ids.resultStatus.textContent,/未取得实时目录/);});

test('首页引用的两个静态资源版本与文件内容一致',()=>{const {createHash}=require('node:crypto');for(const [file,body] of [['assets/navigation.css',css],['assets/navigation.js',src]]){const rev=createHash('sha256').update(body).digest('hex').slice(0,12);assert.ok(html.includes('./'+file+'?v='+rev),file+' changed: run node scripts/stamp-assets.cjs');}});

test('不安全或不明确的链接不上架为可点击入口，保留七项不变',()=>{
 const u=mount({categories:[],tools:[
  {id:'1',name:'脚本',url:'javascript:alert(1)'},{id:'2',name:'未知协议',url:'//example.invalid/'},
  {id:'3',name:'内嵌账号密码',url:'https://demo:fake@example.invalid/'},{id:'4',name:'歧义',url:'https:example.invalid'},
  {id:'5',name:'正常',url:'tools/normal.html'},{id:'6',name:'正常外站',url:'https://example.invalid/'}
 ]});assert.deepEqual(u.links().map(a=>a.getAttribute('href')).sort(),['https://example.invalid/','tools/normal.html']);
});

test('退役项通过稳定ID、准确名称及真实站内路径识别，保留七项顺序和分类',()=>{
 const start=src.indexOf('const DEFAULT_DATA ='),end=src.indexOf('const EMOJIS',start);
 const context={URL,console};vm.createContext(context);vm.runInContext(src.slice(start,end),context);
 assert.equal(catalog.tools.length,7);assert.equal(vm.runInContext('JSON.stringify(DEFAULT_DATA)',context),JSON.stringify(catalog));
 const sample=structuredClone(catalog);sample.tools.push({id:'id1773942779595945',name:'重命名',url:'tools/other.html'},{id:'fake',name:'写作润色',url:'tools/another.html'},{id:'fake2',name:'历史名',url:'https://yhtools.top/tools/'+encodeURIComponent('文档分析问答助手')+'.html?old=1'});
 assert.equal(JSON.stringify(context.navRemoveRetired(sample)),JSON.stringify(catalog));
});

test('原导航品牌无自造缩写，静态界面无Emoji图标，七项各有独立矢量几何',()=>{
 assert.match(html,/<strong>工具导航<\/strong>/);assert.doesNotMatch(html,/YH 工具工作台|\p{Extended_Pictographic}|\uFE0F/u);
 const u=mount();const keys=vm.runInContext('data.tools.map(t=>navIconKey(t.icon,t.id))',u.ctx);
 assert.equal(new Set(keys).size,7);assert.equal(JSON.stringify(keys),JSON.stringify(['merge','cartesian','deploy','git','terminal','fill','arena']));
 const counts=vm.runInContext('Object.values(navIcons).map(x=>x.paths.join("|"))',u.ctx);assert.equal(counts.length,new Set(counts).size);
 assert.equal(vm.runInContext('navPickerKeys.length',u.ctx),40);
});
test('旧Emoji只作为迁移兼容字段，新选项为安全向量键，未知输入不成为可执行或可见的图标',()=>{
 const u=mount();assert.equal(vm.runInContext('navIconKey("📊","id1773937546495532")',u.ctx),'merge');
 assert.equal(vm.runInContext('navIconKey("nav:target","id1773937546495532")',u.ctx),'target');
 assert.equal(vm.runInContext('navIconKey("🦋","unknown")',u.ctx),'toolbox');
 assert.equal(vm.runInContext('navIconKey("<svg onload=alert(1)>","unknown")',u.ctx),'toolbox');
 assert.deepEqual(u.data,catalog,'浏览时不能改动旧目录数据');
});
