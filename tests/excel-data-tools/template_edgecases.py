"""Synthetic browser integration tests for exact mappings, guards and type preservation."""
from io import BytesIO
from pathlib import Path
from urllib.parse import urlsplit
from datetime import datetime
import csv,json,argparse,zipfile,hashlib
from openpyxl import Workbook,load_workbook
from openpyxl.styles import PatternFill
from openpyxl.utils.datetime import CALENDAR_MAC_1904
from playwright.sync_api import sync_playwright
parser=argparse.ArgumentParser();
for k in ('html','xlsx','chromium','json'):parser.add_argument('--'+k,required=True,type=Path)
parser.add_argument('--width',type=int,default=1280);parser.add_argument('--baseline',action='store_true');args=parser.parse_args();mime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
def book(rows):
 b=Workbook();w=b.active
 for r in rows:w.append(r)
 return b
def raw(b):
 if isinstance(b,bytes):return b
 s=BytesIO();b.save(s);return s.getvalue()
def parts(b):
 with zipfile.ZipFile(BytesIO(b)) as z:return {k:hashlib.sha256(z.read(k)).hexdigest() for k in z.namelist()}
res=[];errors=[];outside=[]

def sandbox_proof(browser):
 cdp=browser.new_browser_cdp_session();info=cdp.send('SystemInfo.getProcessInfo')['processInfo'];cdp.detach();data={}
 for typ in ('browser','renderer'):
  pp=next((x for x in info if x['type']==typ),None)
  if pp is None:raise AssertionError('No '+typ+' from this browser.')
  if Path('/proc/self/status').exists():
   pr=Path('/proc')/str(pp['id']);flags=(pr/'cmdline').read_bytes().split(b'\0');status=dict(l.split(':',1) for l in (pr/'status').read_text().splitlines() if ':' in l);e={'no_sandbox_flag':b'--no-sandbox' in flags,'NoNewPrivs':status.get('NoNewPrivs','').strip(),'Seccomp':status.get('Seccomp','').strip(),'Seccomp_filters':status.get('Seccomp_filters','').strip()};assert not e['no_sandbox_flag'] and e['NoNewPrivs']=='1' and e['Seccomp']=='2',e;data[typ]=e
  else:data[typ]={'kernel_details':'unverified on this platform'}
 return {'actual_chromium':browser.version,'own_process_checks':data}
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=str(args.chromium.resolve()),chromium_sandbox=True,headless=True,args=['--enable-automation','--disable-dev-shm-usage']);ctx=b.new_context(viewport={'width':args.width,'height':844},accept_downloads=True,service_workers='block',offline=True);p=ctx.new_page();p.set_default_timeout(6000);p.on('pageerror',lambda e: errors.append(str(e)));dialogs=[];allow=[False];p.on('dialog',lambda d:(dialogs.append(d.message),d.accept() if allow[0] else d.dismiss()))
 runtime_proof=sandbox_proof(b)
 def intercept(route):
  u=urlsplit(route.request.url)
  if u.hostname=='template.invalid' and u.path=='/tools/app':route.fulfill(content_type='text/html; charset=utf-8',body=args.html.read_bytes())
  elif u.hostname=='template.invalid' and u.path=='/vendor/sheetjs-0.20.3/xlsx.full.min.js':route.fulfill(content_type='application/javascript',body=args.xlsx.read_bytes())
  else:outside.append(u.hostname);route.abort()
 ctx.route('**/*',intercept)
 def setfile(t,s,tname='template.xlsx',sname='source.xlsx',reset=True):
  if reset:p.goto('https://template.invalid/tools/app',wait_until='load');assert p.evaluate('window.XLSX?.version === \"0.20.3\"')
  for loc,name,v in (('#tplInput',tname,t),('#dataInput',sname,s)):
   p.locator(loc).set_input_files({'name':name,'mimeType':'text/csv' if name.endswith('.csv') else mime,'buffer':raw(v)})
   if loc=='#tplInput' and name=='template.xls':p.locator('.d-confirm').click()
  p.get_by_role('button',name='自动匹配列名').click()
 def send(accept=False):
  allow[0]=accept;dialogs.clear();p.get_by_role('button',name='执行填充').click();p.wait_for_function("() => !document.getElementById('previewSection').classList.contains('hidden') || Array.from(document.querySelectorAll('.toast')).some(t=>/未写入|拒绝|没有任何|无法|未导出|失败|已取消|存在重复|未填入|未生成/.test(t.textContent))",timeout=6500)
 def downloaded():
  with p.expect_download(timeout=6000) as ev:p.get_by_role('button',name='下载文档').click()
  return ev.value.path().read_bytes()
 def out():return load_workbook(BytesIO(downloaded()),data_only=False).active
 def unavailable():return not p.get_by_role('button',name='下载文档').is_visible()
 def check(name,run):
  try:
   ok,seen=run();res.append([name,'PASS' if ok else 'NOT_PRESERVED',str(seen)[:260]])
  except Exception as e:res.append([name,'ERROR',str(e).splitlines()[0][:260]])
 def types():
  t=book([['文本编号','数值','占比','同意']]);s=book([['数值','文本编号','同意','占比'],[1.234567,'00123',True,0.12],[-12.75,'123',False,0.34]]);s.active['A2'].number_format='0.00';s.active['D2'].number_format='0.0%';s.active['D3'].number_format='0.0%';setfile(t,s);send();w=out();truth=w['A2'].value=='00123' and w['A3'].value=='123' and w['A3'].data_type=='s' and w['B2'].value==1.234567 and w['D2'].data_type=='b' and w['D2'].value is True and w['D3'].value is False and w['C2'].number_format=='0.0%';return truth,[(w[c].value,w[c].data_type,w[c].number_format) for c in ('A2','A3','B2','C2','D2','D3')]
 check('文本数字不猜、保留底层精度、百分比和真假类型',types)
 def epochs():
  t=book([['日期']]);s=book([['日期'],[datetime(2026,1,15,12,30,0)]]);s.epoch=CALENDAR_MAC_1904;setfile(t,s);send();w=out();return w['A2'].value==datetime(2026,1,15,12,30,0) and w['A2'].is_date,(w['A2'].value,w['A2'].data_type,w['A2'].number_format)
 check('日期跨1904到1900系统不偏移1462天',epochs)
 def sparse():
  t=book([['编号','保留列','名字'],[None,'不应覆盖',None],[None,'不应覆盖2','原名保留']]);t.active['F8']='底稿';t.active['C2'].fill=PatternFill('solid',fgColor='FFFFFF33');s=book([['名字','编号'],['A','007'],[None,None],[None,'009']]);before=raw(t);setfile(before,s);send();binary=downloaded();w=load_workbook(BytesIO(binary)).active;diff={k for k,v in parts(before).items() if parts(binary).get(k)!=v};ok=w['A2'].value=='007' and w['C2'].value=='A' and w['A3'].value=='009' and w['C3'].value=='原名保留' and w['B2'].value=='不应覆盖' and w['F8'].value=='底稿' and w['C2'].fill.patternType=='solid' and diff=={'xl/worksheets/sheet1.xml'};return ok,(w['A3'].value,w['C3'].value,w['B2'].value,w['F8'].value,sorted(diff))
 check('仅写非空映射格、压缩全空源行、非目标OOXML组成部分逐字节相同',sparse)
 def collision(kind):
  t=book([['编号','数值']]);s=book([['编号','数值'],['012',3]])
  if kind=='formula':t.active['B2']='=1+1'
  if kind=='merge':t.active.merge_cells('B2:C2')
  if kind=='protected':t.active.protection.sheet=True
  if kind=='dup':s=book([['编号','编号','数值'],['012','013',3]])
  if kind=='formula-source':s.active['B2']='=1+2'
  setfile(t,s);send();message=p.locator('#toastWrap').inner_text();expect={'formula':'目标 B2 含公式','merge':'目标 B2 落在合并','protected':'已保护','dup':'选中的表头存在重名','formula-source':'没有缓存计算结果'}[kind];return unavailable() and expect in message,message[-140:]
 for n in ('formula','merge','protected','dup','formula-source'):check('不静默覆盖或生成：'+n,lambda n=n:collision(n))
 def occupied():
  t=book([['编号'],['现有普通值']]);s=book([['编号'],['007']]);setfile(t,s);send(False);no=unavailable() and bool(dialogs);send(True);w=out();return no and len(dialogs)==1 and w['A2'].value=='007',(no,len(dialogs),w['A2'].value)
 check('普通目标覆盖先确认：取消不输出→确认后只写该格',occupied)
 def csvsource():
  t=book([['编号','说明']]);source='\ufeff编号,说明\r\n00007,你好\r\n123,保留字符串\r\n'.encode();setfile(t,source,sname='source.csv');send();w=out();return w['A2'].value=='00007' and w['A3'].value=='123' and w['A3'].data_type=='s' and w['B2'].value=='你好',(w['A2'].value,w['A3'].value,w['B2'].value)
 check('CSV没有原生类型，保留前导零和文本',csvsource)
 def csvtarget():
  t='\ufeff编号,金额\r\n旧值,数据\r\n'.encode();s=book([['金额','编号'],[10,'0007']]);setfile(t,s,tname='template.csv');send(False);no=unavailable();send(True);d=downloaded().decode('utf-8-sig');return no and bool(dialogs) and list(csv.reader(d.splitlines()))==[['编号','金额'],['0007','10']],(no,len(dialogs),d.strip())
 check('CSV模板经提示单独导出纯结果，不声称保真写回',csvtarget)
 def changing():
  t=book([['编号','数值']]);s=book([['编号','数值'],['a',1]]);setfile(t,s);send();good=not unavailable();p.locator('select[data-tpl="编号"]').select_option('');return good and unavailable(),(good,unavailable())
 check('修改映射后不再下载上次旧结果',changing)
 def offset():
  t=Workbook();t.active['C5']='编号';t.active['F25']='签字栏';s=Workbook();s.active['D3']='编号';s.active['D4']='001';setfile(t,s);send();w=out();return w['C6'].value=='001' and w['A2'].value is None and w['F25'].value=='签字栏' and 'C6:C6' in p.locator('#fillAlert').inner_text(),(w['C6'].value,w['A2'].value,w['F25'].value,p.locator('#fillAlert').inner_text()[-85:])
 check('起始区域不在A1时映射到真实Excel坐标、展示实际范围',offset)
 def reverse_epoch():
  t=book([['日期']]);t.epoch=CALENDAR_MAC_1904;s=book([['日期'],[datetime(2026,1,15,12,30,0)]]);setfile(t,s);send();output=load_workbook(BytesIO(downloaded()));w=output.active;return w['A2'].value==datetime(2026,1,15,12,30,0) and w['A2'].is_date and output.epoch==CALENDAR_MAC_1904,(w['A2'].value,w['A2'].number_format,output.epoch)
 check('日期跨1900到1904系统不偏移1462天',reverse_epoch)
 def csv_encoding(enc):
  ts='编号,名称\r\n00007,中文测试\r\n'.encode(enc);t=book([['名称','编号']]);setfile(t,ts,sname='source.csv');send();w=out();return w['A2'].value=='中文测试' and w['B2'].value=='00007',(w['A2'].value,w['B2'].value)
 check('Unicode CSV（UTF-16LE BOM）源文本保真',lambda:csv_encoding('utf-16'))
 def gb_csv():
  t=book([['名称','编号']]);allow[0]=True;setfile(t,'编号,名称\r\n00009,财务中文\r\n'.encode('gb18030'),sname='source.csv');send();w=out();return w['A2'].value=='财务中文' and w['B2'].value=='00009',(w['A2'].value,w['B2'].value)
 check('GB18030 CSV 经确认中文文本及前导零不变',gb_csv)
 def xls_source():
  t=book([['尺码','颜色']]);s=(Path(__file__).parent/'synthetic-legacy.xls').read_bytes();p.goto('https://template.invalid/tools/app',wait_until='load');p.locator('#tplInput').set_input_files({'name':'template.xlsx','mimeType':mime,'buffer':raw(t)});p.locator('#dataInput').set_input_files({'name':'source.xls','mimeType':'application/vnd.ms-excel','buffer':s});p.locator('.d-confirm').click();p.get_by_role('button',name='自动匹配列名').click();send();w=out();rows=list(w.values);return rows==[('尺码','颜色'),('S','红'),('M','蓝'),('L','红')],rows
 check('真正旧BIFF XLS作来源中文列映射与内容不变',xls_source)
 def csv_i18n():
  t=book([['代号','名称']]);source='代号,名称\r\n001,한국어\r\n002,日本語\r\n003,中文✓\r\n'.encode('utf-8-sig');setfile(t,source,sname='source.csv');send();w=out();return list(w.values)==[('代号','名称'),('001','한국어'),('002','日本語'),('003','中文✓')],list(w.values)
 check('UTF8 CSV 中日韩原样、同一表头',csv_i18n)
 def actual_headers():
  t=Workbook();t.active['C5']='说明行';t.active['C7']='编号';s=Workbook();s.active['D3']='来源说明';s.active['D5']='编号';s.active['D6']='0007';setfile(t,s);tmin=p.locator('#tplHdrInp').get_attribute('min');dmin=p.locator('#dataHdrInp').get_attribute('min');p.locator('#tplHdrInp').fill('7');p.locator('#dataHdrInp').fill('5');p.get_by_role('button',name='应用并刷新').click();p.get_by_role('button',name='自动匹配列名').click();send();
  if unavailable():return False,(tmin,dmin,p.locator('#toastWrap').inner_text()[-90:])
  w=out();return tmin=='5' and dmin=='3' and w['C8'].value=='0007' and w['C5'].value=='说明行',(tmin,dmin,w['C8'].value,w['C5'].value)
 check('Excel行号不从1开始时，编号栏输入真实第7行/第5行',actual_headers)
 def csvliteral():
  s=book([['编号'],['=待审核']]);s.active['A2'].data_type='s';t=book([['编号']]);setfile(t,s);send();w=out();safe=w['A2'].value=='=待审核' and w['A2'].data_type=='s';setfile('\ufeff编号\r\n'.encode(),s,tname='template.csv');send(True);msg=p.locator('#toastWrap').inner_text();return safe and unavailable() and 'CSV' in msg and '文本' in msg,(safe,unavailable(),msg[-105:])
 check('以等号开头的普通文字在XLSX仍是文字、CSV不冒充安全数据',csvliteral)
 def missing_dependency():
  p.route('**/vendor/sheetjs-0.20.3/xlsx.full.min.js',lambda route:route.abort())
  try:
   p.goto('https://template.invalid/tools/app',wait_until='load');p.locator('#tplInput').set_input_files({'name':'test.xlsx','mimeType':mime,'buffer':raw(book([['测试'],[1]]))});p.get_by_text('本地 Excel 组件未成功加载',exact=False).wait_for();return unavailable(),p.locator('#toastWrap').inner_text()[-90:]
  finally:p.unroute('**/vendor/sheetjs-0.20.3/xlsx.full.min.js')
 def legacy():
  t=(Path(__file__).parent/'synthetic-legacy.xls').read_bytes();s=book([['颜色','尺码'],['红','S']]);setfile(t,s,tname='template.xls');send();return unavailable() and '另存' in p.locator('#toastWrap').inner_text(),p.locator('#toastWrap').inner_text()[-140:]
 check('旧xls模板不伪装成完整保真写回',legacy)
 check('本地库缺失明确提示、不回退CDN、不出件',missing_dependency)
 b.close()
args.json.write_text(json.dumps({'sandbox_requested':True,'runtime_evidence':runtime_proof,'viewport':args.width,'synthetic_only':True,'cases':res,'unexpected_requests':len(outside),'page_errors':errors},ensure_ascii=False,indent=2));
for n,result,seen in res:print(result,n,seen)
print('passed',sum(r[1]=='PASS' for r in res),'of',len(res),'unexpected',len(outside),'errors',len(errors));raise SystemExit(0 if args.baseline or (all(r[1]=='PASS' for r in res) and not outside and not errors) else 1)
