/* Targeted OOXML workbook edits for the Cartesian tool. Preserve unrelated package
   entries and sheet metadata; never rebuild an existing XLSX from a values-only copy. */
(function (global) {
  'use strict';
  const REL = 'http://schemas.openxmlformats.org/package/2006/relationships';
  const DOC = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const CT = 'http://schemas.openxmlformats.org/package/2006/content-types';
  const XML = 'http://www.w3.org/XML/1998/namespace';
  const has = (name, obj) => Object.prototype.hasOwnProperty.call(obj, name);
  function fail(msg) { throw new Error(msg); }
  const doc = s => {
    const x = new DOMParser().parseFromString(s, 'application/xml');
    if(x.getElementsByTagNameNS('*','parsererror').length) fail('工作簿 XML 不能可靠解析，请用另存的标准 .xlsx 再试。');
    return x;
  };
  const make = (d,n,uri) => d.createElementNS(uri||NS,n);
  const elts = (d,n) => Array.from(d.getElementsByTagNameNS('*',n));
  const child = (d,n) => Array.from(d.children||[]).filter(el => el.localName===n);
  function resolveTarget(from, path) {
    if(!path || /^(?:[A-Za-z]+:|\/\/)/.test(path))fail('工作簿指向了不支持的外部工作表。');
    const a=path[0]==='/'?[]:from.split('/').slice(0,-1);
    for(const s of path.split('/')){
      if(!s||s==='.')continue;
      if(s==='..'){if(!a.length)fail('工作表路径不正确。');a.pop();}
      else a.push(s);
    }return a.join('/');
  }
  function relsPath(part){const a=part.split('/'),last=a.pop();return [...a,'_rels',last+'.rels'].join('/');}
  function archive(bytes){
    const c=XLSX.CFB.read(new Uint8Array(bytes),{type:'array'});
    const root=c.FullPaths[0],entry=new Map();
    for(let i=1;i<c.FullPaths.length;i++){
      const path=c.FullPaths[i].slice(root.length),item=c.FileIndex[i];
      if(item.type!==2 || path[0]==='\x01')continue;
      if(entry.has(path)) fail('工作簿内有重名文件，不能安全回写。');
      entry.set(path,item);
    }
    if([...entry.keys()].some(n=>n.toLowerCase().startsWith('_xmlsignatures/'))) fail('带数字签名的工作簿不能在此修改。请使用未签名副本。');
    const base=key=>{let e=entry.get(key);if(!e)try{e=entry.get(decodeURI(key));}catch(_){}
      if(!e)fail('未找到必需的工作簿组成部分，请另存为标准 .xlsx。');return e;};
    return {
      has:n=>entry.has(n),xml:n=>doc(new TextDecoder('utf-8',{fatal:true}).decode(base(n).content)),
      put(n,d){const data=new TextEncoder().encode(new XMLSerializer().serializeToString(d)),e=entry.get(n);
        if(e){e.content=data;e.size=data.length;}else{const v=XLSX.CFB.utils.cfb_add(c,n,data);entry.set(n,v);}},
      finish(){return XLSX.CFB.write(c,{fileType:'zip',type:'array',compression:true});}
    };
  }
  function rangeOf(ref){if(!/^[A-Z]{1,3}\d+(?::[A-Z]{1,3}\d+)?$/i.test(ref||''))return null;
    const r=XLSX.utils.decode_range(ref.toUpperCase());return Object.values(r.s).every(n=>Number.isSafeInteger(n)&&n>=0)&&Object.values(r.e).every(n=>Number.isSafeInteger(n)&&n>=0)?r:null;}
  function overlaps(a,b){return !!(a&&b&&a.e.r>=b.s.r&&a.s.r<=b.e.r&&a.e.c>=b.s.c&&a.s.c<=b.e.c);}
  const rawCell=(r,c)=>XLSX.utils.encode_cell({r:r-1,c});
  function setCellValue(d,cell,v){
    for(const n of Array.from(cell.children))if(['v','f','is'].includes(n.localName))cell.removeChild(n);
    cell.removeAttribute('t');
    if(typeof v==='number' && Number.isFinite(v)){const value=make(d,'v');value.textContent=String(v);cell.appendChild(value);}
    else if(typeof v==='boolean'){cell.setAttribute('t','b');const value=make(d,'v');value.textContent=v?'1':'0';cell.appendChild(value);}
    else{
      const text=String(v==null?'':v);
      if(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text)||text.length>32767)fail('组合值超出 Excel 单元格格式限制；请先清理该值。');
      cell.setAttribute('t','inlineStr');const value=make(d,'is'),t=make(d,'t');t.setAttributeNS(XML,'xml:space','preserve');t.textContent=text;value.appendChild(t);cell.appendChild(value);
    }
  }
  // Preserve a target cell's other visual properties while assigning a real date format.
  function dateStyles(a, workbookPath, relationships, worksheet, bound){
    let styles, sheet, xfParent, xfs, fmtParent, custom, changed=false;
    const cache=new Map(),builtin=XLSX.SSF.get_table(),cols=elts(worksheet,'col').filter(c=>c.hasAttribute('style'));
    function initialize(){
      if(styles)return;
      const rel=relationships.find(x=>x.getAttribute('Type')===DOC+'/styles' && x.getAttribute('TargetMode')!=='External');
      if(!rel)fail('缺少工作簿样式表，无法保真输出日期。请用 Excel 另存为 .xlsx 后再试。');
      styles=resolveTarget(workbookPath,rel.getAttribute('Target'));sheet=a.xml(styles);
      xfParent=child(sheet.documentElement,'cellXfs')[0];if(!xfParent)fail('工作簿样式不完整，无法保真输出日期。');
      xfs=child(xfParent,'xf');fmtParent=child(sheet.documentElement,'numFmts')[0];
      custom=new Map((fmtParent?child(fmtParent,'numFmt'):[]).map(el=>[+el.getAttribute('numFmtId'),el.getAttribute('formatCode')]));
    }
    function indexFor(cell,row,col,v){
      if(!v || v.kind!=='date')return;
      initialize();
      let base=0;
      if(cell.hasAttribute('s'))base=+cell.getAttribute('s');
      else if(row.hasAttribute('s'))base=+row.getAttribute('s');
      else{
        const def=cols.find(x=>col+1>=+x.getAttribute('min')&&col+1<=+x.getAttribute('max'));
        if(def)base=+def.getAttribute('style');
      }
      if(!Number.isInteger(base)||!xfs[base])fail('无法读取目标日期单元格的原样式。');
      const old=xfs[base], oldId=+(old.getAttribute('numFmtId')||0);
      if(XLSX.SSF.is_date(custom.get(oldId)||builtin[oldId]||'General'))return; // Preserve a target date format if it already has one.
      const fmt=v.format,key=base+'\0'+fmt;
      if(cache.has(key)){cell.setAttribute('s',String(cache.get(key)));return;}
      if(!XLSX.SSF.is_date(fmt))fail('来源日期格式无法识别，未生成文件。');
      let id=[...custom].find(([,z])=>z===fmt)?.[0];
      if(id==null)id=Object.keys(builtin).map(Number).find(i=>i<164&&builtin[i]===fmt&&!custom.has(i));
      if(id==null){
        id=Math.max(163,...custom.keys())+1;
        if(!fmtParent){fmtParent=make(sheet,'numFmts');sheet.documentElement.insertBefore(fmtParent,sheet.documentElement.firstChild);}
        const f=make(sheet,'numFmt');f.setAttribute('numFmtId',String(id));f.setAttribute('formatCode',fmt);fmtParent.appendChild(f);
        custom.set(id,fmt);fmtParent.setAttribute('count',String(child(fmtParent,'numFmt').length));changed=true;
      }
      const normalized=old.cloneNode(true);normalized.setAttribute('numFmtId',String(id));normalized.setAttribute('applyNumberFormat','1');
      let index=xfs.findIndex(x=>x.isEqualNode(normalized));
      if(index<0){index=xfs.length;xfs.push(normalized);xfParent.appendChild(normalized);xfParent.setAttribute('count',String(xfs.length));changed=true;}
      cache.set(key,index);cell.setAttribute('s',String(index));
    }
    return {indexFor,save(){if(changed)a.put(styles,sheet);}};
  }
  function guardTarget(a,path,d,area){
    if(elts(d,'sheetProtection').length)fail('已保护的工作表不可回写；请改用新工作表。');
    const ranges=elts(d,'mergeCell').map(x=>x.getAttribute('ref'));
    for(const name of ['f','hyperlink'])for(const x of elts(d,name)){const ref=x.getAttribute('ref');if(ref)ranges.push(ref);}
    if(ranges.some(r=>overlaps(rangeOf(r),area)))fail('目标区域含合并单元格、公式区或链接，请放到另一个空白区域或新工作表。');
    const tableParts=elts(d,'tablePart');
    if(tableParts.length){
      const rels=a.xml(relsPath(path)),rs=elts(rels,'Relationship');
      for(const tp of tableParts){const id=tp.getAttributeNS(DOC,'id'),r=rs.find(x=>x.getAttribute('Id')===id);
        if(!r||r.getAttribute('TargetMode')==='External')fail('不能核对目标表中结构化表格的位置。');
        const t=a.xml(resolveTarget(path,r.getAttribute('Target'))),rgn=rangeOf(t.documentElement.getAttribute('ref'));
        if(!rgn||overlaps(rgn,area))fail('目标区域含 Excel 结构化表格，请改用新工作表。');
      }
    }
    let busy=false;
    for(const c of elts(d,'c')){const ref=rangeOf(c.getAttribute('r'));if(!overlaps(ref,area))continue;
      if(child(c,'f').length)fail('目标区域中已有公式。为避免覆盖，请选空白区域或新工作表。');
      if(c.hasAttribute('cm')||c.hasAttribute('vm')||child(c,'extLst').length)fail('目标区域含需保留的特殊属性，请换新工作表。');
      if(child(c,'v').length||child(c,'is').length)busy=true;
    }
    return busy;
  }
  function applyCells(d,headers,data,start,dates){
    const root=d.documentElement,sd=child(root,'sheetData')[0];
    if(root.namespaceURI!==NS||!sd)fail('当前工作表不是支持的标准 Excel 工作表。');
    const rows=child(sd,'row'),existing=new Map();let inferred={s:{r:0,c:start},e:{r:data.length,c:start+headers.length-1}};
    function expand(c){if(!c)return;for(const k of ['r','c']){inferred.s[k]=Math.min(inferred.s[k],c.s[k]);inferred.e[k]=Math.max(inferred.e[k],c.e[k]);}}
    for(const r of rows){
      const index=Number(r.getAttribute('r'));if(!Number.isInteger(index)||index<1||existing.has(index))fail('原始行号异常，不能安全回写。');
      existing.set(index,r);for(const c of child(r,'c')) expand(rangeOf(c.getAttribute('r')));
    }
    let ri=0;
    for(let i=0;i<=data.length;i++){
      const rowNo=i+1,vv=i===0?headers:data[i-1];
      while(ri<rows.length&&Number(rows[ri].getAttribute('r'))<rowNo)ri++;
      let row=existing.get(rowNo);
      if(!row){row=make(d,'row');row.setAttribute('r',String(rowNo));sd.insertBefore(row,rows[ri]||null);}
      const all=child(row,'c'),map=new Map(all.map(c=>[c.getAttribute('r'),c]));let ci=0;
      for(let j=0;j<vv.length;j++){const pos=start+j,addr=rawCell(rowNo,pos);
        while(ci<all.length&&XLSX.utils.decode_cell(all[ci].getAttribute('r')).c<pos)ci++;
        let c=map.get(addr);
        if(!c){c=make(d,'c');c.setAttribute('r',addr);const next=all[ci]||child(row,'extLst')[0]||null;row.insertBefore(c,next);}
        const v=vv[j];
        if(v?.kind==='date'){dates.indexFor(c,row,pos,v);setCellValue(d,c,v.serial);}
        else setCellValue(d,c,v);
      }
      if(row.hasAttribute('spans')){const rr=row.getAttribute('spans').match(/^(\d+):(\d+)$/);if(rr)row.setAttribute('spans',Math.min(+rr[1],start+1)+':'+Math.max(+rr[2],start+headers.length));}
    }
    let dim=child(root,'dimension')[0];
    if(dim){expand(rangeOf(dim.getAttribute('ref')));}
    else{dim=make(d,'dimension');const pref=child(root,'sheetPr')[0];root.insertBefore(dim,pref?pref.nextSibling:root.firstChild);}
    dim.setAttribute('ref',XLSX.utils.encode_range(inferred));
  }
  // Update optional application-property arrays when their worksheet group is identifiable.
  function appendExtendedTitle(a,name){
    if(!a.has('docProps/app.xml'))return;
    const d=a.xml('docProps/app.xml'),title=elts(d,'TitlesOfParts')[0],pairs=elts(d,'HeadingPairs')[0];
    if(!title||!pairs)return;
    const titles=child(title,'vector')[0],types=child(pairs,'vector')[0];if(!titles||!types)return;
    const item=Array.from(types.children);let offset=0;
    for(let i=0;i+1<item.length;i+=2){
      const label=item[i].textContent.trim(),countNode=item[i+1].firstElementChild,n=Number(countNode&&countNode.textContent);
      if(!Number.isInteger(n)||n<0)return;
      if(/^(?:Worksheets?|Sheet[s]?|工作表)$/i.test(label)){
        const before=titles.children[offset+n]||null;
        const t=d.createElementNS(titles.namespaceURI,'vt:lpstr');t.textContent=name;titles.insertBefore(t,before);
        titles.setAttribute('size',String(titles.children.length));countNode.textContent=String(n+1);a.put('docProps/app.xml',d);return;
      }offset+=n;
    }
  }
  function patch(data,name,headers,rows,start,confirmReplace){
    if(!/^[^\[\]:*?\/\\]{1,31}$/.test(name)||/^'|'$/.test(name))fail('结果工作表名称不合规：最多31个字符，不能含方括号、斜线等字符。');
    const area={s:{r:0,c:start},e:{r:rows.length,c:start+headers.length-1}};
    if(!Number.isInteger(start)||start<0||area.e.c>16383||area.e.r>1048575)fail('结果已超出 Excel 工作表的行列范围。');
    const a=archive(data),pkgR=a.xml('_rels/.rels'),off=elts(pkgR,'Relationship').find(x=>x.getAttribute('Type')===DOC+'/officeDocument');
    if(!off||off.getAttribute('TargetMode')==='External')fail('只支持标准、未加密的 .xlsx 工作簿。');
    const wp=resolveTarget('',off.getAttribute('Target')),wd=a.xml(wp),wrp=relsPath(wp),wr=a.xml(wrp);
    const rels=elts(wr,'Relationship'),sheets=elts(wd,'sheet'),ss=elts(wd,'sheets')[0];
    if(!ss||wd.documentElement.namespaceURI!==NS)fail('无法可靠识别工作簿。');
    const old=sheets.find(s=>s.getAttribute('name').toLowerCase()===name.toLowerCase());let dest,d;
    if(old){
      if(old.getAttribute('state')&&old.getAttribute('state')!=='visible')fail('目标工作表已隐藏，请改用新的结果工作表名。');
      const rr=rels.find(r=>r.getAttribute('Id')===old.getAttributeNS(DOC,'id'));
      if(!rr||rr.getAttribute('Type')!==DOC+'/worksheet'||rr.getAttribute('TargetMode')==='External')fail('目标不是可写的普通工作表。');
      dest=resolveTarget(wp,rr.getAttribute('Target'));d=a.xml(dest);
      const busy=guardTarget(a,dest,d,area);
      if(busy&&!confirmReplace()) fail('已取消覆盖，原工作簿未更改。');
    }else{
      const locks=elts(wd,'workbookProtection');if(locks.some(n=>['1','true'].includes(n.getAttribute('lockStructure'))))fail('工作簿结构已保护，不能添加工作表。');
      const ct=a.xml('[Content_Types].xml'),relIds=new Set(rels.map(r=>r.getAttribute('Id')));
      let num=1,part;do{part='worksheets/sheet'+num+'.xml';dest=resolveTarget(wp,part);num++;}while(a.has(dest));
      let idn=1;while(relIds.has('rId'+idn))idn++;const id='rId'+idn;
      const s=make(wd,'sheet');s.setAttribute('name',name);s.setAttribute('sheetId',String(Math.max(0,...sheets.map(n=>Number(n.getAttribute('sheetId'))||0))+1));s.setAttributeNS(DOC,'r:id',id);ss.appendChild(s);
      const r=make(wr,'Relationship',REL);r.setAttribute('Id',id);r.setAttribute('Type',DOC+'/worksheet');r.setAttribute('Target',part);wr.documentElement.appendChild(r);
      const ctItem=make(ct,'Override',CT);ctItem.setAttribute('PartName','/'+dest);ctItem.setAttribute('ContentType','application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml');ct.documentElement.appendChild(ctItem);
      a.put(wp,wd);a.put(wrp,wr);a.put('[Content_Types].xml',ct);appendExtendedTitle(a,name);
      d=doc('<worksheet xmlns="'+NS+'"><sheetData/></worksheet>');
    }
    const dates=dateStyles(a,wp,rels,d,area);applyCells(d,headers,rows,start,dates);dates.save();a.put(dest,d);return a.finish();
  }
  global.CartesianWorkbook=Object.freeze({patch});
})(window);
