"""黑盒回归：离线浏览器、真实上传下载、openpyxl 独立重读。均为本地合成数据。
用法见 README；真实运行会断言，任一失败返回非零。
"""
import argparse, csv, hashlib, io, json, sys
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit
from zipfile import ZipFile
from xml.etree import ElementTree as ET
from openpyxl import Workbook, load_workbook
from playwright.sync_api import sync_playwright

def args():
    p=argparse.ArgumentParser()
    p.add_argument('--html', type=Path, required=True)
    p.add_argument('--xlsx-js', type=Path, required=True)
    p.add_argument('--out', type=Path, required=True)
    p.add_argument('--browser', type=Path)
    p.add_argument('--width',type=int,default=1280)
    p.add_argument('--mapping',action='store_true')
    p.add_argument('--duplicate-csv',action='store_true')
    p.add_argument('--source-name',action='store_true')
    p.add_argument('--dependency-compat',action='store_true')
    p.add_argument('--temporal',action='store_true')
    p.add_argument('--csv-fidelity',action='store_true')
    p.add_argument('--sheetjs-version',choices=['0.18.5','0.20.3'],default='0.20.3')
    p.add_argument('--legacy-fixture',type=Path)
    p.add_argument('--timezone',default='Asia/Shanghai')
    return p.parse_args()
a=args(); a.out.mkdir(parents=True,exist_ok=True)
xls_mime='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
cols=['工号','金额','有效','日期','字面文本','备用金额','计算结果','无缓存公式']
D=datetime(2026,12,30,9,30)
def asbook(rows, *, extra=False, cache=False):
    w=Workbook(); s=w.active; s.title='来源'; s.append(cols)
    for r in rows:
        s.append(r)
        # 输入来自普通 Excel 文本；开头为等号的文本并非公式。
        if s.cell(s.max_row,5).value is not None: s.cell(s.max_row,5).data_type='s'
    if extra:
        q=w.create_sheet('不选');q.append(cols);q.append(['9999',999,True,None,'不该出现',None,None,None])
    b=io.BytesIO(); w.save(b)
    if not cache: return b.getvalue()
    # openpyxl 不写公式缓存：给指定的合成公式提供在 Excel 中上次计算的结果。
    out=io.BytesIO()
    with ZipFile(b) as source,ZipFile(out,'w') as dest:
        for i in source.infolist():
            data=source.read(i)
            if i.filename=='xl/worksheets/sheet1.xml':
                doc=ET.fromstring(data); ns={'x':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
                elem=doc.find(".//x:c[@r='G2']/x:v",ns); assert elem is not None; elem.text='30'
                data=ET.tostring(doc,encoding='utf-8')
            dest.writestr(i,data)
    return out.getvalue()
fixtures={
    'a.xlsx':asbook([['0007',20,True,D,'=1+1',None,'=10+20','=10+20'],['0010',0,False,None,'',None,None,None],
                     ['0011','20',None,'2026-12-30','mix',None,None,None]],cache=True),
    'b.xlsx':asbook([['0008',30,False,None,'x',None,None,None],['0009',-5.25,True,None,'y',None,None,None],['0012',None,False,None,'z',7.5,None,None]],extra=True),
    'legacy.csv':b'code,amount,flag\n0007,42,TRUE\n',
}
(a.out/'inputs').mkdir(exist_ok=True)
for filename,data in fixtures.items(): (a.out/'inputs'/filename).write_bytes(data)
def file(n):
    return {'name':n,'mimeType':xls_mime if n.endswith('xlsx') else 'text/csv','buffer':fixtures[n]}
results=[]; blocked=[]; errors=[]; notices=[]; gate={'requested':True}
def record(name,expected,actual):
    results.append({'case':name,'pass':expected==actual,'actual':actual,'expected':expected})
def safe_val(c):
    v=c.value
    if isinstance(v,datetime): v=v.isoformat()
    return [v,c.data_type]
def wb_file(name):return load_workbook(a.out/name,data_only=False)
def download(page,sink,button='#downloadBtn'):
    with page.expect_download() as e:page.locator(button).click()
    dest=a.out/sink; e.value.save_as(dest); return dest
appurl='https://excel-test.invalid/tools/merge.html'
jsurl={'0.18.5':'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js','0.20.3':'https://excel-test.invalid/vendor/sheetjs-0.20.3/xlsx.full.min.js'}[a.sheetjs_version]
html=a.html.read_bytes();js=a.xlsx_js.read_bytes()
script_hash=hashlib.sha256(js).hexdigest()
assert script_hash=={'0.18.5':'c9506197caf809a075b6dee1da0d36fb19da7158ffe8a88e7b0c96c5d8623c99','0.20.3':'cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41'}[a.sheetjs_version],'Use exactly the pinned SheetJS release'
def intercept(route):
    u=route.request.url
    if u==appurl:route.fulfill(body=html,content_type='text/html; charset=utf-8')
    elif u==jsurl:route.fulfill(body=js,content_type='application/javascript')
    else:blocked.append(urlsplit(u).netloc);route.abort()
def load_main(page):
    page.goto(appurl)
    page.locator('#fileInput').set_input_files([file('a.xlsx'),file('b.xlsx')])
    page.locator('#sheetConfirm').click() # 只取第一张，第二张有一个用于排除验证的占位行
    page.locator('#mappingSection:not(.hidden)').wait_for()
    page.locator('#mergeBtn').click(); page.locator('#previewSection:not(.hidden)').wait_for()
    page.locator('#loadingOverlay').wait_for(state='hidden')
def data_dict(s):
    keys=[c.value for c in s[1]]; return {r[0].value:{k:c for k,c in zip(keys,r)} for r in list(s.iter_rows())[1:]}
def ln(v):return None if v in (None,'') else v
with sync_playwright() as pw:
    opts={'chromium_sandbox':True,'headless':True,'timeout':12000}
    if a.browser:opts['executable_path']=str(a.browser.resolve())
    browser=pw.chromium.launch(**opts)
    try:
        # 从上传到下载都只允许两个上面声明的本地拦截资源，不连接 CDN。
        context=browser.new_context(viewport={'width':a.width,'height':847},accept_downloads=True,service_workers='block',timezone_id=a.timezone)
        context.route('**/*',intercept);p=context.new_page();p.set_default_timeout(10000)
        if sys.platform.startswith('linux') and a.browser:
            import psutil
            procs=[z for z in psutil.Process().children(recursive=True) if z.name()==a.browser.name]
            renderers=[z for z in procs if '--type=renderer' in z.cmdline()]
            launcher=[z for z in procs if not any(o.startswith('--type=') for o in z.cmdline())][0]
            def sfilters(z):
                lines=Path('/proc',str(z.pid),'status').read_text().splitlines()
                return int(next(l.split(':')[1] for l in lines if l.startswith('Seccomp_filters:')))
            gate.update(parent_seccomp_filters=sfilters(launcher),renderer_seccomp_filters=max(sfilters(z) for z in renderers),
                        no_disable_flag=not any('--no-sandbox' in z.cmdline() for z in [launcher,*renderers]))
            if not gate['no_disable_flag'] or gate['renderer_seccomp_filters']<=gate['parent_seccomp_filters']:raise RuntimeError('No verified renderer sandbox; stop before loading app.')
        p.on('pageerror',lambda e: errors.append(str(e)))
        p.on('dialog',lambda d:(notices.append(d.message),d.accept()))
        load_main(p)
        actual_library=p.evaluate('XLSX.version')
        if actual_library!=a.sheetjs_version: raise RuntimeError('Running dependency version mismatch')
        record('数据预览存在离线合并结果',True,'0007' in p.locator('#previewBody').inner_text() and '0008' in p.locator('#previewBody').inner_text())
        download(p,'default.xlsx')
        s=wb_file('default.xlsx').active; d=data_dict(s)
        record('二文件＋多工作表选择，没有混入未选 sheet',list('0007 0010 0011 0008 0009 0012'.split()),list(d))
        record('仅所选源字段，默认不加来源列',False,'数据源' in d['0007'])
        record('前导零文本工号', [['0007','s'],['0008','s']], [safe_val(d[k]['工号']) for k in ('0007','0008')])
        record('原生金额＋零＋负小数',[[20,'n'],[30,'n'],[0,'n'],[-5.25,'n']],[safe_val(d[k]['金额']) for k in ('0007','0008','0010','0009')])
        record('可直接合计的金额为44.75（文本数字不算）',44.75,sum(r['金额'].value for r in d.values() if r['金额'].data_type=='n' and r['金额'].value is not None))
        record('看似数字的文本不猜测', ['20','s'],safe_val(d['0011']['金额']))
        record('布尔 True/False 类型不变', [[True,'b'],[False,'b']], [safe_val(d[k]['有效']) for k in ('0007','0008')])
        with ZipFile(io.BytesIO(fixtures['a.xlsx'])) as inz:
            rawserial=float(ET.fromstring(inz.read('xl/worksheets/sheet1.xml')).find(".//{*}c[@r='D2']/{*}v").text)
        with ZipFile(a.out/'default.xlsx') as exported_xml:
            raw_output=float(ET.fromstring(exported_xml.read('xl/worksheets/sheet1.xml')).find(".//{*}c[@r='D2']/{*}v").text)
        record('原生日期恢复日期类型与格式，原1900序号没有变化', [[D.isoformat(),'d'],rawserial,'yyyy-mm-dd h:mm:ss'],[safe_val(d['0007']['日期']),raw_output,d['0007']['日期'].number_format])
        record('文本日期保持原样',['2026-12-30','s'],safe_val(d['0011']['日期']))
        record('显式空值不变为数值0/字符串null',None,ln(d['0012']['金额'].value))
        record('等号开头的文本仍是文本不为公式',['=1+1','s'],safe_val(d['0007']['字面文本']))
        record('只读取缓存值，不执行或迁移公式', [30,'n'],safe_val(d['0007']['计算结果']))
        record('无缓存公式不被另行计算',None,ln(d['0007'].get('无缓存公式').value if '无缓存公式' in d['0007'] else None))
        p.locator('#includeSourceCol').check();p.locator('#splitBySource').check()
        download(p,'sources.xlsx')
        w=wb_file('sources.xlsx');record('分表和来源勾选',2,len(w.sheetnames))
        record('分表保留来源名和数值', [['a.xlsx',20,'n'],['b.xlsx[来源]',30,'n']], [[v['数据源'].value,*safe_val(v['金额'])] for v in [data_dict(w.worksheets[0])['0007'],data_dict(w.worksheets[1])['0008']]])
        p.locator('#splitBySource').uncheck();p.locator('#includeSourceCol').uncheck()
        p.locator('input.filter-text-input[data-col="工号"]').fill('0008');download(p,'filtered.xlsx')
        fd=data_dict(wb_file('filtered.xlsx').active);record('按文本筛选只导出命中数据，金额未变型', [['0008',30,'n']], [[k,*safe_val(v['金额'])] for k,v in fd.items()])
        p.locator('input.filter-text-input[data-col="工号"]').fill('')
        p.locator('.header-name[data-col="备用金额"]').dblclick()
        p.locator('#headerEditInput').fill('金额');p.locator('#headerEditInput').press('Enter');p.locator('#dialogConfirm').click()
        download(p,'merged-column.xlsx');dd=data_dict(wb_file('merged-column.xlsx').active)
        record('预览将“备用金额”合并入“金额”仍是原生数值',[7.5,'n'],safe_val(dd['0012']['金额']))
        p.locator('#undoBtn').click();download(p,'undo.xlsx')
        ud=data_dict(wb_file('undo.xlsx').active);record('撤销恢复正确列和类型',[7.5,'n'],safe_val(ud['0012']['备用金额']))
        p.locator('#redoBtn').click();download(p,'redo.xlsx')
        rd=data_dict(wb_file('redo.xlsx').active);record('重做恢复正确列和类型',[7.5,'n'],safe_val(rd['0012']['金额']))
        # CSV 无单元格类型：维持此前导出文件的值（包含旧版布尔小写）。
        download(p,'text.csv','#downloadCsvBtn')
        with (a.out/'text.csv').open(encoding='utf-8-sig',newline='') as f: exported=list(csv.DictReader(f))
        record('CSV 导出维持原文本表示', ['0007','20','true'],[exported[0][k] for k in ('工号','金额','有效')])
        p.locator('input.filter-text-input[data-col="工号"]').fill('zzzz-no-match')
        p.locator('#downloadBtn').click();record('空筛选有易懂提示',True,'无数据可导出' in p.locator('#toastMsg').inner_text())
        p.goto(appurl);p.locator('#fileInput').set_input_files(file('legacy.csv'));p.locator('#mappingSection:not(.hidden)').wait_for();p.locator('#mergeBtn').click();p.locator('#previewSection:not(.hidden)').wait_for();download(p,'csv-to-excel.xlsx')
        cs=wb_file('csv-to-excel.xlsx').active;record('CSV 默认原样文本：原编号0007、原TRUE和文本数字均保真', [['0007','s'],['42','s'],['TRUE','s']], [safe_val(c) for c in cs[2][:3]])
        for cb in p.locator('.col-checkbox').all():cb.uncheck()
        p.locator('#mergeBtn').click();record('取消全部列有明确反馈',True,'请至少选择一列' in notices)
        # 同一离线解析库生成真正 BIFF8 输入，经 UI 导入、导出为 XLSX 后，另一个库重读。
        import base64
        b64=p.evaluate("""() => {const w=XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(w,XLSX.utils.aoa_to_sheet([['工号','金额','有效','排除'],['0005',2.75,false,9]]),'Data');
            return XLSX.write(w,{bookType:'biff8',type:'base64'});}""")
        p.goto(appurl);p.locator('#fileInput').set_input_files({'name':'legacy.xls','mimeType':'application/vnd.ms-excel','buffer':base64.b64decode(b64)})
        p.locator('#mappingSection:not(.hidden)').wait_for();p.locator('.col-checkbox[data-row="3"]').uncheck()
        p.locator('#mergeBtn').click();download(p,'biff-to-excel.xlsx')
        bs=wb_file('biff-to-excel.xlsx').active
        record('旧版 .xls 经用户排除一列仍按原类型导出', [['0005','s'],[2.75,'n'],[False,'b']], [safe_val(c) for c in bs[2]])
        p.locator('#fileInput').set_input_files({'name':'nonexcel.txt','mimeType':'text/plain','buffer':b'not an Excel workbook'})
        record('不接受的文件后缀有明确反馈且现有结果未丢',True,'请上传有效的 Excel 或 CSV 文件' in notices and '0005' in p.locator('#previewBody').inner_text())
        if a.mapping:
            from mapping_cases import run as mapping_run
            mapping_run(p,appurl,record,download,a.out)
        if a.duplicate_csv:
            from duplicate_csv_cases import run as duplicate_csv_run
            duplicate_csv_run(p,appurl,record,download,a.out)
        if a.source_name:
            from source_name_cases import run as source_name_run
            source_name_run(p,appurl,record,download,a.out)
        if a.dependency_compat:
            from dependency_compat_cases import run as dependency_compat_run
            dependency_compat_run(p,appurl,record,download,a.out,a.legacy_fixture)
        if a.temporal:
            from temporal_cases import run as temporal_run
            temporal_run(p,appurl,record,download,a.out)
        if a.csv_fidelity:
            from csv_fidelity_cases import run as csv_fidelity_run
            csv_fidelity_run(p,appurl,record,download,a.out)
        record('浏览器运行无异常',[],errors); record('无未预期网络请求',[],blocked)
        version=browser.version
    finally:
        browser.close()
out={'engine':version,'viewport_width':a.width,'local_only':True,'sheetjs':actual_library,'sheetjs_sha256':script_hash,'script_url':jsurl,'timezone':a.timezone,'sha256':hashlib.sha256(html).hexdigest(),'sandbox':gate,'passed':sum(c['pass'] for c in results),'total':len(results),'cases':results}
(a.out/'results.json').write_text(json.dumps(out,ensure_ascii=False,indent=2),encoding='utf-8')
for c in results:
    print(('PASS ' if c['pass'] else 'FAIL ')+c['case']+('' if c['pass'] else ': '+repr(c['actual'])))
print(f"{out['passed']}/{out['total']}; {version}, {a.width}px; sandbox {gate}; HTML {out['sha256']}")
sys.exit(0 if out['passed']==out['total'] else 1)

