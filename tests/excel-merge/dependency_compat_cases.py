"""新增：非英语CSV、真实BIFF8 XLS、1900/1904源日期序号及浏览器时区兼容。均是合成数据。"""
import io,base64,hashlib
from datetime import datetime,time
from pathlib import Path
from zipfile import ZipFile
from xml.etree import ElementTree as ET
from openpyxl import Workbook,load_workbook
from openpyxl.utils.datetime import CALENDAR_MAC_1904,CALENDAR_WINDOWS_1900
from mapping_cases import upload
import xlrd

def run(p,url,record,download,book_dir,legacy_fixture=None):
    def start(files):
        p.goto(url);p.locator('#fileInput').set_input_files(files)
        p.locator('#mappingSection:not(.hidden)').wait_for();p.locator('#loadingOverlay').wait_for(state='hidden')
        p.locator('#mergeBtn').click();p.locator('#previewSection:not(.hidden)').wait_for()
    def xlsx(name):
        return load_workbook(book_dir/name).active
    def cell_values(s,row):
        return [[c.value.isoformat() if isinstance(c.value,(datetime,time)) else c.value,c.data_type] for c in s[row]]
    # 标准 UTF-8 BOM、UTF-16LE BOM CSV，由Python产生，模拟中国及欧洲姓名/地点。
    csv_text='编号,名称,金额\r\n0007,"北京 Café, München",-3.5\r\n'
    for mode,csvdata in [('utf8-bom',b'\xef\xbb\xbf'+csv_text.encode('utf-8')),('utf16le-bom',b'\xff\xfe'+csv_text.encode('utf-16le'))]:
        (book_dir/'inputs'/f'{mode}.csv').write_bytes(csvdata)
        start({'name':f'{mode}.csv','mimeType':'text/csv','buffer':csvdata})
        download(p,f'{mode}.xlsx')
        s=xlsx(f'{mode}.xlsx')
        record(f'{mode} 含中文和带重音文字的CSV列名、内容、逗号及不猜测的原样文本数字', 
               [[['编号','s'],['名称','s'],['金额','s']],[['0007','s'],['北京 Café, München','s'],['-3.5','s']]],
               [cell_values(s,1),cell_values(s,2)])
    # BIFF8文件由旧版沙盒生成一次并通过独立xlrd验证，新版重复使用完全相同的字节。
    if legacy_fixture:
        legacy=Path(legacy_fixture).read_bytes()
    else:
        p.goto(url)
        b64=p.evaluate("""() => {const w=XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(w,XLSX.utils.aoa_to_sheet([['工号','地名','金额','有效'],['0008','上海 café',-4.25,false]]),'数据');
            return XLSX.write(w,{bookType:'biff8',type:'base64'});}""")
        legacy=base64.b64decode(b64)
    (book_dir/'inputs'/'legacy-noneng.xls').write_bytes(legacy)
    independent=xlrd.open_workbook(file_contents=legacy)
    rs=independent.sheet_by_index(0)
    record('旧BIFF8输入独立xlrd证实中文、西文重音、文本工号、负数及布尔', 
           [['工号','地名','金额','有效'],['0008','上海 café',-4.25,0]], [rs.row_values(0),rs.row_values(1)])
    (book_dir/'inputs'/'legacy-noneng.sha256').write_text(hashlib.sha256(legacy).hexdigest())
    start({'name':'legacy-noneng.xls','mimeType':'application/vnd.ms-excel','buffer':legacy})
    download(p,'legacy-noneng.xlsx')
    s=xlsx('legacy-noneng.xlsx')
    record('真实非英语BIFF8读取并导出XLSX的字段和值/类型', 
           [[['工号','s'],['地名','s'],['金额','s'],['有效','s']],[['0008','s'],['上海 café','s'],[-4.25,'n'],[False,'b']]],
           [cell_values(s,1),cell_values(s,2)])
    # 候选06明确修正上一版本的日期语义：统一1900基准，留存日期时间格式。
    dates=[datetime(2026,12,30,9,30),datetime(2000,1,1,0,0),time(23,45)]
    expected=[]; expected_serials=[]
    sources=[]
    for epoch,label in [(CALENDAR_WINDOWS_1900,'1900'),(CALENDAR_MAC_1904,'1904')]:
        w=Workbook();w.epoch=epoch;s=w.active;s.title='日期校验'
        s.append(['标识','日期时间','日期','时间值','日期形状文本','裸序号'])
        s.append([label,*dates,'2026-12-30 09:30',1.25])
        buf=io.BytesIO();w.save(buf);raw=buf.getvalue()
        with ZipFile(io.BytesIO(raw)) as z:
            xml=ET.fromstring(z.read('xl/worksheets/sheet1.xml'))
            serials=[float(xml.find(f".//{{*}}c[@r='{col}2']/{{*}}v").text) for col in 'BCD']
        expected.append([[label,'s'],*[[v.isoformat(),'d'] for v in dates],['2026-12-30 09:30','s'],[1.25,'n']])
        expected_serials.extend([serials[0]+(1462 if label=='1904' else 0),serials[1]+(1462 if label=='1904' else 0),serials[2]])
        name=f'epoch-{label}.xlsx'; (book_dir/'inputs'/name).write_bytes(raw);sources.append(upload(name,raw))
    start(sources);download(p,'epoch-values.xlsx')
    s=xlsx('epoch-values.xlsx')
    with ZipFile(book_dir/'epoch-values.xlsx') as z:
        xml=ET.fromstring(z.read('xl/worksheets/sheet1.xml'))
        got_serials=[float(xml.find(f".//{{*}}c[@r='{col}{row}']/{{*}}v").text) for row in (2,3) for col in 'BCD']
    record('两纪元源日期归一为真实日期，时刻保持原值/格式、数值与文本仍原类型',
           [expected,expected_serials,['yyyy-mm-dd h:mm:ss','yyyy-mm-dd h:mm:ss','h:mm:ss']*2],
           [[cell_values(s,2),cell_values(s,3)],got_serials,[s.cell(row,col).number_format for row in (2,3) for col in (2,3,4)]])
    # 明示是否跨时区运行，证据记录浏览器实际时区。
    zone=p.evaluate("Intl.DateTimeFormat().resolvedOptions().timeZone")
    record('浏览器时区实际可核对',True,zone in ('Asia/Shanghai','UTC'))
