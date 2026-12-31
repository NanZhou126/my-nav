"""Offline regression for Excel Cartesian: loads a local reviewed page and matching
SheetJS into a fresh browser; reads exported XLSX independently with openpyxl.
Use --help. Normal Chromium sandbox is required unless explicitly opted out for
a restricted, disposable, offline functional fixture.
"""
import argparse, io, os, re, sys, tempfile, zipfile, json
from pathlib import Path
from urllib.parse import urlsplit
from openpyxl import Workbook,load_workbook
from openpyxl.comments import Comment
from openpyxl.styles import PatternFill,Font
from playwright.sync_api import sync_playwright
def yes(ok,reason):
 if not ok: raise AssertionError(reason)
def make():
 b=Workbook();g=b.active;g.title='颜色尺码'
 for row in [('颜色','尺码'),('红','S'),('蓝','M'),('红','L')]:g.append(row)
 t=b.create_sheet('已有页')
 t['H20']='不要改变的文字';t['H20'].comment=Comment('这是合成批注，不应丢失。','Fixture')
 t['H20'].fill=PatternFill('solid',fgColor='88AADD');t['I22']='=SUM(2,3)';t['I22'].number_format='0.00';t['I22'].font=Font(italic=True)
 t['J24']='合并标签';t.merge_cells('J24:K24');t.column_dimensions['H'].width=22;t.row_dimensions[20].height=30
 k=b.create_sheet('参考页');k.sheet_state='hidden';k['A1']='=2+2';k['B2']='0010';k['B2'].number_format='@'
 buf=io.BytesIO();b.save(buf);return buf.getvalue()
DEFAULT='第1个sheet的A列和B列做笛卡尔积'
def cells_outside(w):
 t=w['已有页'];g=t['H20'];a=t['I22'];k=w['参考页'];return (g.value, g.comment.text if g.comment else None, g.comment.author if g.comment else None,g.fill.fgColor.rgb,a.value,a.number_format,bool(a.font.i),t['J24'].value,tuple(str(x) for x in t.merged_cells.ranges),t.column_dimensions['H'].width,t.row_dimensions[20].height,k.sheet_state,k['A1'].value,k['B2'].value,k['B2'].number_format)
def zipmap(data):
 with zipfile.ZipFile(io.BytesIO(data)) as z:return {x:z.read(x) for x in z.namelist() if not x.endswith('/')}
def sandbox_proof(browser):
 cdp=browser.new_browser_cdp_session();info=cdp.send('SystemInfo.getProcessInfo')['processInfo'];cdp.detach();data={}
 for typ in ('browser','renderer'):
  pp=next((x for x in info if x['type']==typ),None)
  if pp is None:raise AssertionError('No '+typ+' from this browser.')
  if Path('/proc/self/status').exists():
   pr=Path('/proc')/str(pp['id']);flags=(pr/'cmdline').read_bytes().split(b'\0');status=dict(l.split(':',1) for l in (pr/'status').read_text().splitlines() if ':' in l);e={'no_sandbox_flag':b'--no-sandbox' in flags,'NoNewPrivs':status.get('NoNewPrivs','').strip(),'Seccomp':status.get('Seccomp','').strip(),'Seccomp_filters':status.get('Seccomp_filters','').strip()};assert not e['no_sandbox_flag'] and e['NoNewPrivs']=='1' and e['Seccomp']=='2',e;data[typ]=e
  else:data[typ]={'kernel_details':'unverified on this platform'}
 return {'actual_chromium':browser.version,'own_process_checks':data}

def run(args):
 source=make();orig=load_workbook(io.BytesIO(source));outside=cells_outside(orig); origzip=zipmap(source);pageBytes=args.html.read_bytes();js=args.xlsx.read_bytes()
 errors=[];unknown=[];checks=[];seen=[]; combos={(a,b) for a in ('红','蓝') for b in ('S','M','L')}
 def check(name,func):
  try:func();checks.append((name,'PASS',''))
  except Exception as e:checks.append((name,'FAIL',str(e).split('\n')[0][:130]))
 with sync_playwright() as pw:
  opts={'headless':True,'chromium_sandbox':True,'args':['--enable-automation','--disable-dev-shm-usage']}
  if args.chromium:opts['executable_path']=str(args.chromium)
  b=pw.chromium.launch(**opts)
  assert not args.allow_isolated_no_sandbox, 'This upgrade must never disable sandbox'
  try:
   ctx=b.new_context(viewport={'width':args.width,'height':844},accept_downloads=True,service_workers='block',offline=True)
   def route(r):
    u=urlsplit(r.request.url)
    if u.hostname=='fixture.invalid' and u.path=='/tools/cart':r.fulfill(content_type='text/html; charset=utf-8',body=pageBytes)
    elif u.hostname=='fixture.invalid' and u.path=='/tools/cartesian-xlsx-preserve.js' and (args.html.parent/'cartesian-xlsx-preserve.js').is_file():r.fulfill(content_type='application/javascript',body=(args.html.parent/'cartesian-xlsx-preserve.js').read_bytes())
    elif u.hostname=='fixture.invalid' and u.path=='/vendor/sheetjs-0.20.3/xlsx.full.min.js':r.fulfill(content_type='application/javascript',body=js)
    else:unknown.append(u.hostname);r.abort()
   ctx.route('**/*',route);p=ctx.new_page();runtime_proof=sandbox_proof(b);p.set_default_timeout(2500);p.on('pageerror',lambda e: errors.append(str(e)));dialog_choices=[]
   def on_dialog(d):
    approve=dialog_choices.pop(0) if dialog_choices else True
    if approve:d.accept()
    else:d.dismiss()
   p.on('dialog',on_dialog)
   def load(data=source,name='合成练习.xlsx'):
    p.goto('https://fixture.invalid/tools/cart');yes(p.evaluate('window.XLSX?.version === \"0.20.3\"'),'Wrong or missing local SheetJS');p.locator('#fileInput').set_input_files({'name':name,'mimeType':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','buffer':data});p.get_by_text('上传成功',exact=False).wait_for()
   def get(cmd):
    p.locator('#chatInput').fill(cmd);p.locator('#sendBtn').click()
    p.get_by_role('button',name='下载结果').last.wait_for()
    with p.expect_download(timeout=4000) as ev:p.get_by_role('button',name='下载结果').last.click()
    raw=Path(ev.value.path()).read_bytes();return load_workbook(io.BytesIO(raw)),zipmap(raw)
   def standard():
    load();w,z=get(DEFAULT);t=w['笛卡尔积结果'];yes(set(list(t.values)[1:])==combos,'all six pairs retained');yes(cells_outside(w)==outside,'original workbook non-target values/comments/styles/formulas retained');yes(all(z[n]==v for n,v in origzip.items() if n not in ['xl/workbook.xml','xl/_rels/workbook.xml.rels','[Content_Types].xml','docProps/app.xml']),'non-target OOXML parts byte-identical')
   def existingD():
    load();w,z=get(DEFAULT+'，结果存到已有页的D列');t=w['已有页'];yes(t['D1'].value=='颜色' and t['E1'].value=='尺码','two true source columns');yes({(t.cell(i,4).value,t.cell(i,5).value) for i in range(2,8)}==combos,'all pairs in D:E');yes(cells_outside(w)==outside,'outside target unchanged');yes(set(origzip)==set(z),'no lost parts');yes(all(v==z[n] for n,v in origzip.items() if n!='xl/worksheets/sheet2.xml'),'only target sheet XML changed')
   def existingA():
    load();w,z=get(DEFAULT+'，结果存到已有页的A列');t=w['已有页'];yes(cells_outside(w)==outside,'H20 comment/style, I22 formula, merged J24:K24, hidden sheet etc. unchanged');yes(t.max_row>=24 and t.max_column>=11,'existing used range not shrunk')
   def existingAA():
    load();w,z=get(DEFAULT+'，结果存到已有页的AA列');t=w['已有页'];yes(t['AA1'].value=='颜色' and t['AB1'].value=='尺码','AA:AB target distinct from inputs');yes(cells_outside(w)==outside,'existing data unchanged')
   def overlap():
    # The source values themselves are in A:B. Cancellation must leave the workbook unaltered.
    load()
    p.locator('#chatInput').fill(DEFAULT+'，结果存到已有页的J列');p.locator('#sendBtn').click()
    # Existing merge J24:K24 is completely outside J1:K7 and must remain.
    p.get_by_role('button',name='下载结果').last.wait_for()
    with p.expect_download(timeout=4000) as ev:p.get_by_role('button',name='下载结果').last.click()
    w=load_workbook(io.BytesIO(Path(ev.value.path()).read_bytes()));yes('J24:K24' in [str(a) for a in w['已有页'].merged_cells.ranges],'joined region retained')
   def protected_overwrite():
    w=load_workbook(io.BytesIO(source));t=w['已有页'];t['D2']='覆盖前值';mem=io.BytesIO();w.save(mem);newsrc=mem.getvalue()
    load(newsrc);dialog_choices.append(False);p.locator('#chatInput').fill(DEFAULT+'，结果存到已有页的D列');p.locator('#sendBtn').click();p.get_by_text('已取消覆盖',exact=False).wait_for();yes(p.get_by_role('button',name='下载结果').count()==0,'no output on cancel')
    out,z=get(DEFAULT+'，结果存到已有页的D列');yes(out['已有页']['D2'].value=='红','confirmed output');yes(cells_outside(out)==outside,'outside target still intact')
   def reject_structural_overlap():
    w=load_workbook(io.BytesIO(source));t=w['已有页'];t['D2']='=1+2';mem=io.BytesIO();w.save(mem);load(mem.getvalue())
    p.locator('#chatInput').fill(DEFAULT+'，结果存到已有页的D列');p.locator('#sendBtn').click();p.get_by_text('目标区域中已有公式',exact=False).wait_for();yes(p.get_by_role('button',name='下载结果').count()==0,'cannot overwrite existing formula')
    t['D2']=None;t.merge_cells('D2:E2');mem=io.BytesIO();w.save(mem);load(mem.getvalue());p.locator('#chatInput').fill(DEFAULT+'，结果存到已有页的D列');p.locator('#sendBtn').click();p.get_by_text('目标区域含合并单元格',exact=False).wait_for()
   def legacy():
    fixture=Path(__file__).with_name('cartesian-synthetic.xls').read_bytes();load(fixture,'合成旧格式.xls');dialog_choices.append(False)
    p.locator('#chatInput').fill(DEFAULT);p.locator('#sendBtn').click();p.get_by_text('已取消；可以另存',exact=False).wait_for()
    out,_=get(DEFAULT);yes(out.sheetnames==['笛卡尔积结果'] and set(list(out.active.values)[1:])==combos,'explicit, results-only old XLS option')
   def text_and_edges():
    w=load_workbook(io.BytesIO(source));t=w.worksheets[0];t['A2']='A & B';t['A3']='小于<十';t['A4']='A & B';mem=io.BytesIO();w.save(mem);load(mem.getvalue(),'括号与&练习.xlsx')
    out,_=get(DEFAULT+'，结果存到新页的A列');yes({r[0] for r in list(out['新页'].values)[1:]}=={'A & B','小于<十'},'ordinary punctuation as literal text')
    p.locator('#chatInput').fill(DEFAULT+'，结果存到新页的XXXX列');p.locator('#sendBtn').click();p.get_by_text('目标列必须是',exact=False).wait_for();yes(p.locator('.download-btn:enabled').count()==0,'cannot download stale result after invalid target')
    yes(p.evaluate('document.documentElement.scrollWidth <= document.documentElement.clientWidth'),'viewport has no document-wide horizontal overflow')
   def dates(epoch):
    from datetime import datetime
    from openpyxl.utils.datetime import CALENDAR_MAC_1904
    w=load_workbook(io.BytesIO(source));t=w.worksheets[0];t['A1']='日期';t['A2']=datetime(2025,12,30,12,30);t['A3']=datetime(2025,12,31);t['A4']=t['A2'].value
    if epoch==1904:w.epoch=CALENDAR_MAC_1904
    target=w['已有页'];target['D2'].fill=PatternFill('solid',fgColor='112233');mem=io.BytesIO();w.save(mem);newsrc=mem.getvalue();load(newsrc)
    out,z=get(DEFAULT+'，结果存到已有页的D列');tt=out['已有页'];rows=list(tt.iter_rows(min_row=2,max_row=7,min_col=4,max_col=5,values_only=True));expected={(x,y) for x in (datetime(2025,12,30,12,30),datetime(2025,12,31)) for y in ('S','M','L')};yes(set(rows)==expected,'source and output calendar dates differ: '+repr(rows)[:100]);yes(tt['D2'].is_date and tt['D2'].fill.fgColor.rgb=='00112233','date formatting and target color');yes(out.epoch==w.epoch,'workbook epoch');yes(all(v==z[n] for n,v in zipmap(newsrc).items() if n not in ['xl/styles.xml','xl/worksheets/sheet2.xml']),'non-target ZIP parts')
   def international():
    w=load_workbook(io.BytesIO(source));t=w.worksheets[0];t['A2']='한글';t['A3']='日本語';t['A4']='中文✓';mem=io.BytesIO();w.save(mem);load(mem.getvalue());out,_=get(DEFAULT);yes({r[0] for r in list(out['笛卡尔积结果'].values)[1:]}=={'한글','日本語','中文✓'},'non-latin and symbols')
   def legacy_dates():
    import xlrd
    from datetime import datetime
    load();raw=p.evaluate("""() => {
      let b=XLSX.utils.book_new(),w=XLSX.utils.aoa_to_sheet([['日期','语言'],[46021.5,'日本語'],[46022,'中文']]);w.A2.z='yyyy-mm-dd hh:mm';w.A3.z='yyyy-mm-dd';XLSX.utils.book_append_sheet(b,w,'日期演示');return Array.from(new Uint8Array(XLSX.write(b,{bookType:'xls',type:'array'})));
    }""");data=bytes(raw);src=xlrd.open_workbook(file_contents=data).sheet_by_index(0);yes(src.cell(1,0).ctype==xlrd.XL_CELL_DATE and src.cell(1,1).value=='日本語','independently verified legacy fixture');load(data,'合成日期.xls');out,_=get(DEFAULT);expected={(datetime(2025,12,30,12),x) for x in ('日本語','中文')}|{(datetime(2025,12,31),x) for x in ('日本語','中文')};yes(set(list(out.active.values)[1:])==expected,'legacy date and Unicode results');yes(out.active['A2'].is_date,'date actual type')
   def missing_dependency():
    # With a missing verified local library, no CDN fallback or stale export.
    def no_vendor(route):route.abort()
    p.route('**/vendor/sheetjs-0.20.3/xlsx.full.min.js',no_vendor)
    try:
     p.goto('https://fixture.invalid/tools/cart');p.locator('#fileInput').set_input_files({'name':'test.xlsx','mimeType':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','buffer':source});p.get_by_text('本地 Excel 组件未成功加载',exact=False).wait_for();yes(p.get_by_role('button',name='下载结果').count()==0,'no falsely successful export')
    finally:p.unroute('**/vendor/sheetjs-0.20.3/xlsx.full.min.js',no_vendor)
   for title,fn in [('默认2×3及6组，原工作簿非目标部分保真',standard),('D:E起始列，未触及部分逐项/逐包比对',existingD),('重用已有页A:B，不吞掉H20备注及I22公式',existingA),('AA:AB多字母目标列',existingAA),('同列但非重叠的合并区域仍保留',overlap),('已用数据：拒绝不出件，确认后仅改目标',protected_overwrite),('目标含原公式或合并区域：拒绝覆盖',reject_structural_overlap),('旧BIFF .xls：可拒绝或明确另存仅结果',legacy),('普通符号/界外列、旧结果失效和视口溢出',text_and_edges),('1900日期型组合与目标色不损失',lambda:dates(1900)),('1904日期型组合与目标色不损失',lambda:dates(1904)),('中日韩字符原样',international),('旧BIFF日期与中日文本纯结果',legacy_dates),('本地库缺失不回退CDN、不出件',missing_dependency)]:check(title,fn)
  finally:b.close()
 for n,status,why in checks:print(status,n,why)
 print('unexpected page requests',len(unknown),'JavaScript exceptions',len(errors),'Chromium sandbox requested',not args.allow_isolated_no_sandbox)
 if args.json:args.json.write_text(json.dumps({'cases':checks,'runtime_evidence':runtime_proof,'requested_browser_sandbox':not args.allow_isolated_no_sandbox,'unexpected_requests':len(unknown),'js_errors':len(errors)},ensure_ascii=False,indent=2))
 return all(x[1]=='PASS' for x in checks) and not errors and not unknown
if __name__=='__main__':
 a=argparse.ArgumentParser();a.add_argument('--html',type=Path,required=True);a.add_argument('--xlsx',type=Path,required=True,help='reviewed local browser dist of xlsx 0.20.3');a.add_argument('--chromium',type=Path);a.add_argument('--allow-isolated-no-sandbox',action='store_true');a.add_argument('--width',type=int,default=1280);a.add_argument('--json',type=Path)
 sys.exit(0 if run(a.parse_args()) else 1)
