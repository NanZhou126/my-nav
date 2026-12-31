"""Read-only acceptance of EXCEL模板数据填充工具 (public pinned repo).
Only synthetic data sent through an offline sandboxed browser. No site or account traffic.
Run from extracted directory with --html --xlsx --chromium --json. Tests record truthful red or green checks.
"""
from io import BytesIO
from pathlib import Path
from urllib.parse import urlsplit,unquote,quote
from datetime import datetime
import json, argparse, zipfile
from openpyxl import Workbook,load_workbook
from openpyxl.styles import PatternFill
from openpyxl.comments import Comment
from playwright.sync_api import sync_playwright
parser=argparse.ArgumentParser();parser.add_argument('--html',required=True,type=Path);parser.add_argument('--xlsx',required=True,type=Path);parser.add_argument('--chromium',required=True,type=Path);parser.add_argument('--json',required=True,type=Path);parser.add_argument('--width',type=int,default=1280);a=parser.parse_args();mime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
def dump(w):
 out=BytesIO();w.save(out);return out.getvalue()
def pack(name,b):return {'name':name,'mimeType':mime,'buffer':b}
def load(b):return load_workbook(BytesIO(b),data_only=False)
def part(b,path):
 with zipfile.ZipFile(BytesIO(b)) as z:return z.read(path)
checks=[]; errors=[];blocked=[];warnings=[]
def check(case,ok,seen):checks.append({'check':case,'observed':str(seen),'result':'PASS' if ok else 'NOT_PRESERVED'})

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
 b=pw.chromium.launch(executable_path=str(a.chromium.resolve()),chromium_sandbox=True,headless=True,args=['--enable-automation','--disable-dev-shm-usage']);ctx=b.new_context(viewport={'width':a.width,'height':844},accept_downloads=True,service_workers='block',offline=True);page=ctx.new_page();page.set_default_timeout(5000);page.on('pageerror',lambda e: errors.append(str(e)));page.on('console',lambda msg:warnings.append(msg.text) if msg.type in ('warning','error') else None)
 runtime_proof=sandbox_proof(b)
 def mock(route):
  u=urlsplit(route.request.url);p=unquote(u.path)
  if u.hostname=='template.invalid' and p=='/tools/template.html':return route.fulfill(content_type='text/html; charset=utf-8',body=a.html.read_bytes())
  if u.hostname=='template.invalid' and u.path=='/vendor/sheetjs-0.20.3/xlsx.full.min.js':return route.fulfill(content_type='application/javascript',body=a.xlsx.read_bytes())
  blocked.append(u.hostname);return route.abort()
 ctx.route('**/*',mock)
 def run(template,source,index=None,target_header=1,source_header=1):
  page.goto('https://template.invalid/tools/template.html',wait_until='load');assert page.evaluate('window.XLSX?.version === \"0.20.3\"');page.locator('#tplInput').set_input_files(pack('示例模板.xlsx',template))
  if index is not None:
   page.locator('.sheet-item').nth(index).click();page.locator('.d-confirm').click()
  page.locator('#dataInput').set_input_files(pack('示例来源.xlsx',source));page.locator('#dataHdrInp').wait_for();page.locator('#tplHdrInp').fill(str(target_header));page.locator('#dataHdrInp').fill(str(source_header));page.get_by_role('button',name='应用并刷新').click();page.get_by_role('button',name='自动匹配列名').click();page.get_by_role('button',name='执行填充').click()
  with page.expect_download(timeout=12000) as event:page.get_by_role('button',name='下载文档').click()
  return event.value.path().read_bytes()
 try:
  # Normal template with distinct header offsets, raw numeric zero/negative and native Excel dates.
  t=Workbook();w=t.active;w.title='输入模板';w.append(['非标题：保留']);w.append(['工号','金额','说明','日期']);tem=dump(t)
  s=Workbook();w=s.active;w.append(['来源说明']);w.append(['不纳入']);w.append(['金额','工号','日期','说明']);w.append([0,'001234567890123456789',datetime(2026,1,15),'A & B <十']);w.append([-9.75,'0008',datetime(2026,2,2),'中文']);source=dump(s)
  d=run(tem,source,target_header=2,source_header=3);sheet=load(d).active
  check('基本：前置标题与前导零的21位文本标识保留',sheet['A1'].value=='非标题：保留' and (sheet['A3'].value,sheet['A3'].data_type,sheet['A4'].value)==('001234567890123456789','s','0008'),[(sheet[x].value,sheet[x].data_type) for x in ('A1','A3','A4')]);check('基本：源数值零应在结果中仍可求和而非文本',sheet['B3'].value==0 and sheet['B3'].data_type=='n',(sheet['B3'].value,sheet['B3'].data_type));check('基本：负小数正常',sheet['B4'].value==-9.75 and sheet['B4'].data_type=='n',(sheet['B4'].value,sheet['B4'].data_type));check('基本：普通标点与中文不变',sheet['C3'].value=='A & B <十' and sheet['C4'].value=='中文',list(x.value for x in (sheet['C3'],sheet['C4'])));check('类型边界：原生Excel日期仍是日期而非字符串',sheet['D3'].is_date and isinstance(sheet['D3'].value,datetime),(str(sheet['D3'].value),sheet['D3'].data_type,sheet['D3'].number_format));
  # Complex template actually contains an unrelated sheet before selected target and hidden one after it.
  t=Workbook();cover=t.active;cover.title='封面';cover['F4']='封面原文';w=t.create_sheet('要填入的表');w.append(['模板说明']);w.append(['工号','金额','保留计算列']);w['C3']='=SUM(B3:B3)';w['B3'].number_format='#,##0.00';w['B3'].fill=PatternFill('solid',fgColor='FFFFFF33');w['H12']='填表人签字处';w['J14']='附注';w['J14'].comment=Comment('该签字区域供审核保留','合成测试');w.merge_cells('J14:K14');w.row_dimensions[12].height=40;w.column_dimensions['H'].width=24;hidden=t.create_sheet('查找清单');hidden['A1']='内部参考';hidden['B2']='=1+2';hidden.sheet_state='hidden';original=dump(t)
  s=Workbook();w=s.active;w.append(['工号','金额']);w.append(['017',12.5]);w.append(['018',24]);d=run(original,dump(s),index=1,target_header=2);book=load(d);ws=book['要填入的表'];check('多表：选择的第二个工作表收到正确值',[(ws[f'A{i}'].value,ws[f'B{i}'].value) for i in (3,4)]==[('017',12.5),('018',24)],[(ws[f'A{i}'].value,ws[f'B{i}'].value) for i in (3,4)]);check('多表：未选择的封面和隐藏表不变',book['封面']['F4'].value=='封面原文' and book['查找清单'].sheet_state=='hidden' and book['查找清单']['B2'].value=='=1+2' and part(d,'xl/worksheets/sheet1.xml')==part(original,'xl/worksheets/sheet1.xml') and part(d,'xl/worksheets/sheet3.xml')==part(original,'xl/worksheets/sheet3.xml'),[book['封面']['F4'].value,book['查找清单'].sheet_state,book['查找清单']['B2'].value]);check('复杂模板：未映射的计算列公式保持',ws['C3'].value=='=SUM(B3:B3)' and ws['C3'].data_type=='f',(ws['C3'].value,ws['C3'].data_type));check('复杂模板：最后一行下方签字栏、合并说明内容保持',ws['H12'].value=='填表人签字处' and ws['J14'].value=='附注' and ws['J14'].comment is not None and ws['J14'].comment.text=='该签字区域供审核保留' and 'J14:K14' in str(ws.merged_cells.ranges),[ws['H12'].value,ws['J14'].value,ws['J14'].comment.text if ws['J14'].comment else None,str(ws.merged_cells.ranges)]);check('复杂模板：已填数字单元格保留格式和底色',ws['B3'].number_format=='#,##0.00' and ws['B3'].fill.patternType=='solid',(ws['B3'].number_format,ws['B3'].fill.patternType));
 finally:b.close()
a.json.write_text(json.dumps({'sandbox_requested':True,'runtime_evidence':runtime_proof,'viewport_width':a.width,'synthetic_only':True,'checks':checks,'page_errors':errors,'warning_count':len(warnings),'unexpected_requests':len(blocked)},indent=2,ensure_ascii=False));
for i in checks:print(i['result'],i['check'],i['observed']);
print('attempted_external',len(blocked),'page_errors',len(errors),'warnings',warnings[:2])
