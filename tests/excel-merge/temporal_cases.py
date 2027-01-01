"""独立合成原生日期、纯时间/时长与同列金额/文本测试。采用 openpyxl 和 OOXML 原始数值双重重读。"""
import io,csv
from datetime import datetime,time,timedelta
from zipfile import ZipFile
from xml.etree import ElementTree as ET
from openpyxl import Workbook,load_workbook
from openpyxl.utils.datetime import CALENDAR_MAC_1904,CALENDAR_WINDOWS_1900
from mapping_cases import upload

def readable(c):
    v=c.value
    if isinstance(v,(datetime,time)):v=v.isoformat()
    if isinstance(v,timedelta):v=v.total_seconds()
    return [v,c.data_type,c.number_format]

def run(p,url,record,download,book_dir):
    def begin(files,merge=True):
        p.goto(url);p.locator('#fileInput').set_input_files(files)
        p.locator('#mappingSection:not(.hidden)').wait_for();p.locator('#loadingOverlay').wait_for(state='hidden')
        if merge:
            p.locator('#mergeBtn').click();p.locator('#previewSection:not(.hidden)').wait_for()
    def workbook(epoch,rows):
        w=Workbook();w.epoch=epoch;s=w.active;s.title='Data'
        for vals in rows:s.append(vals)
        b=io.BytesIO();w.save(b);return b.getvalue()
    def xlsx(name):return load_workbook(book_dir/name)
    def xrow(s,i):return [readable(c) for c in s[i]]
    def col(s,n,i):return readable(s.cell(i,n))
    def rename(old,new):
        p.locator(f'.header-name[data-col="{old}"]').dblclick()
        p.locator('#headerEditInput').fill(new);p.locator('#headerEditInput').press('Enter')
        if p.locator('#dialogConfirm').count():p.locator('#dialogConfirm').click()
    def raw_values(xfile,refs):
        with ZipFile(xfile) as z:
            xml=ET.fromstring(z.read('xl/worksheets/sheet1.xml'))
            return [float(xml.find(f".//{{*}}c[@r='{ref}']/{{*}}v").text) for ref in refs]
    cols=['ID','日期和金额混合','时刻','时长','备用日期','文本日期']
    day=datetime(2026,12,30,9,30)
    text='2026-12-30 09:30'
    left=workbook(CALENDAR_WINDOWS_1900,[cols,['A',day,time(23,45),timedelta(hours=26,minutes=30),None,text],
                                         ['B',46386.39583333334,None,None,None,text],
                                         ['C',text,None,None,None,text],
                                         ['D',None,None,None,day,text]])
    right=workbook(CALENDAR_MAC_1904,[cols,['E',day,time(7,15),timedelta(hours=49),None,text]])
    begin([upload('date-1900.xlsx',left),upload('date-1904.xlsx',right)])
    dl=download(p,'temporal-main.xlsx');w=xlsx('temporal-main.xlsx');s=w.active
    record('同样日期1900/1904源合并后为同一个原生日期值及日期格式',
           [[day.isoformat(),'d','yyyy-mm-dd h:mm:ss']]*2,[col(s,2,2),col(s,2,6)])
    record('普通金额与同形日期文本不会因为相邻原生日期而被改成日期',
           [[46386.39583333334,'n','General'],[text,'s','General']],[col(s,2,3),col(s,2,4)])
    record('输出Excel统一1900基准',CALENDAR_WINDOWS_1900.isoformat(),w.epoch.isoformat())
    serial=raw_values(dl,['B2','B3','B6'])
    record('两个来源日期统一同一数值序号，普通同数额仍数值', [46386.39583333334]*3,serial)
    record('纯时刻与超过24小时的时长不因1904而平移，格式可读',
           [[['23:45:00','d','h:mm:ss'],[95400.0,'d','[hh]:mm:ss']],
            [['07:15:00','d','h:mm:ss'],[176400.0,'d','[hh]:mm:ss']]],
           [[col(s,3,2),col(s,4,2)],[col(s,3,6),col(s,4,6)]])
    before=p.locator('#previewBody').inner_text()
    record('预览显示可读日期和时间而非对象/原1904序号',True, '2026-12-30' in before and '23:45' in before and '26:30' in before and '[object Object]' not in before and '44924.395' not in before)
    # 按日期文字筛选能检索到日期原生值；文本日期仍可按显示匹配，纯数不应命中。
    p.locator('#previewHead .filter-text-input[data-col="日期和金额混合"]').fill('2026-12-30')
    rows=p.locator('#previewBody tr').all()
    ids=[r.locator('td').nth(1).inner_text() for r in rows if r.locator('td').count()>2]
    record('日期文本筛选命中两个日期及原文本、不误命中纯金额',['A','C','E'],ids)
    p.locator('#previewHead .filter-text-input[data-col="日期和金额混合"]').fill('')
    download(p,'temporal.csv','#downloadCsvBtn')
    with (book_dir/'temporal.csv').open(encoding='utf-8-sig',newline='') as f: r=list(csv.reader(f))
    record('CSV仅把原生日期/时间时长显示为可读文本，裸数与文本日期原表示保留',
           ['2026-12-30 9:30:00','46386.39583333334',text,'2026-12-30 9:30:00'],
           [r[1][1],r[2][1],r[3][1],r[5][1]])
    rename('备用日期','日期和金额混合')
    download(p,'date-combined.xlsx');s=xlsx('date-combined.xlsx').active
    record('合并到空字段仍保留原生日期类型及格式',[day.isoformat(),'d','yyyy-mm-dd h:mm:ss'],col(s,2,5))
    p.locator('#undoBtn').click();p.locator('#redoBtn').click()
    download(p,'date-redo.xlsx');s=xlsx('date-redo.xlsx').active
    record('撤销重做恢复日期元数据',[day.isoformat(),'d','yyyy-mm-dd h:mm:ss'],col(s,2,5))
    p.locator('#splitBySource').check();download(p,'date-split.xlsx');w=xlsx('date-split.xlsx')
    record('分来源表导出均采用新工作簿同一日期基准，两份日期一致',
           [[day.isoformat(),'d','yyyy-mm-dd h:mm:ss']]*2,[col(w.worksheets[0],2,2),col(w.worksheets[1],2,2)])
    # 去重只按日期列时，同源日期和跨源同实际日期可去重；普通金额和文本不被吞。
    begin([upload('date-1900.xlsx',left),upload('date-1904.xlsx',right)])
    p.locator('#dedupColSelect').select_option('日期和金额混合')
    p.get_by_text('🧹 执行去重',exact=True).click();download(p,'temporal-dedup.xlsx')
    s=xlsx('temporal-dedup.xlsx').active
    record('以日期去重保留日期一条且不误删相同序号的纯金额/文本',
           ['A','B','C','D'],[s.cell(i,1).value for i in range(2,s.max_row+1)])
    record('日期去重后仍保留原生格式',[day.isoformat(),'d','yyyy-mm-dd h:mm:ss'],col(s,2,2))
    p.locator('#undoBtn').click();p.locator('#splitColSelect').select_option('日期和金额混合')
    p.locator('#splitDelimiter').fill('-');p.get_by_text('✂️ 执行拆分',exact=True).click()
    download(p,'temporal-split.xlsx');s=xlsx('temporal-split.xlsx').active
    found=[readable(s.cell(i,2)) for i in range(2,s.max_row+1) if s.cell(i,1).value in ('A','E')]
    record('拆分文本日期时原生日期不被拆成字符',[[day.isoformat(),'d','yyyy-mm-dd h:mm:ss']]*2,found)
    record('跳过真实日期拆分有易懂提示',True,'未拆分' in p.locator('#toastMsg').inner_text())
    # 向上填充、统计不把日期类型误当金额。
    fill=workbook(CALENDAR_WINDOWS_1900,[['ID','日期','金额'],['A',day,20],['B',None,30],['C',None,40]])
    begin(upload('fill-date.xlsx',fill))
    p.locator('#fillColSelect').select_option('日期');p.get_by_text('⬆️ 执行填充',exact=True).click()
    download(p,'temporal-fill.xlsx');s=xlsx('temporal-fill.xlsx').active
    record('填充日期后每行仍是原生日期同格式和实际时间',
           [[day.isoformat(),'d','yyyy-mm-dd h:mm:ss']]*3,[col(s,2,i) for i in range(2,5)])
    p.locator('.stats-btn[data-col="日期"]').click()
    record('日期列不显示误导性金额合计统计',True,'数值统计' not in p.locator('.col-stats-panel').inner_text())
    p.locator('.stats-btn[data-col="金额"]').click()
    record('正常金额列仍显示数值统计',True,'数值统计' in p.locator('.col-stats-panel').inner_text())
    # ISO原生日期单元格和非A1起始范围仍按原单元格坐标及实际日期保留。
    iso=[]
    for epoch,name in [(CALENDAR_WINDOWS_1900,'offset-iso-1900.xlsx'),(CALENDAR_MAC_1904,'offset-iso-1904.xlsx')]:
        w=Workbook();w.epoch=epoch;w.iso_dates=True;sh=w.active;sh['C4']='原生日期';sh['D4']='金额';sh['C5']=day;sh['D5']=20
        b=io.BytesIO();w.save(b);iso.append(upload(name,b.getvalue()))
    begin(iso);download(p,'offset-iso.xlsx');s=xlsx('offset-iso.xlsx').active
    record('非A1的原Excel ISO类型日期在两纪元仍正确且纯金额不误标',
           [[[day.isoformat(),'d','yyyy-mm-dd h:mm:ss'],[20,'n','General']]]*2,[xrow(s,2),xrow(s,3)])
    # 1904负序号的有效早期日期需绕过Excel虚拟闰日；超出统一范围不擅自转。
    ancient=workbook(CALENDAR_MAC_1904,[['ID','日期'],['A',datetime(1900,2,28)],['B',datetime(1900,3,1)]])
    begin(upload('epoch-edge.xlsx',ancient));dl=download(p,'epoch-edge.xlsx');s=xlsx('epoch-edge.xlsx').active
    record('1904有效负序号换算到1900真实日期59和61，避免跨入虚拟闰日',
           [[59.0,61.0],['1900-02-28T00:00:00','1900-03-01T00:00:00']],
           [raw_values(dl,['B2','B3']),[s.cell(i,2).value.isoformat() for i in (2,3)]])
    outof=workbook(CALENDAR_MAC_1904,[['ID','日期'],['A',datetime(1899,12,25)]])
    begin(upload('epoch-outside.xlsx',outof),False);p.locator('#mergeBtn').click()
    record('超出统一1900输出日期的安全可显示范围不冒然换算',True,not p.locator('#previewSection').is_visible() and '范围' in p.locator('#mappingError').inner_text())
    # 非日期输入的 CSV 列，解析器本来可能推断序号；必须仍按原CSV文本规则，不新增日期猜测。
    raw='编号,日期\nA,2026-12-30\n'.encode()
    begin({'name':'date-in.csv','mimeType':'text/csv','buffer':raw})
    download(p,'csv-date-in.xlsx');cell=xlsx('csv-date-in.xlsx').active.cell(2,2)
    record('CSV输入的真实日期文字仍原样2026-12-30文本，不擅自猜成日期序号',['2026-12-30','s'],[cell.value,cell.data_type])
    # Excel 1900虚拟闰日：底层serial60与59虽然openpyxl均显示2月28，必须保留原样区别。
    w=Workbook();s=w.active;s.append(['ID','边界日期']);s.append(['59',59]);s.append(['60',60]);s.append(['61',61])
    for c in s['B'][1:]:c.number_format='yyyy-mm-dd'
    b=io.BytesIO();w.save(b)
    begin(upload('1900-special.xlsx',b.getvalue()))
    dl=download(p,'1900-special.xlsx');s=xlsx('1900-special.xlsx').active
    record('1900特殊虚拟闰日保留原始59/60/61三个不同日期序号且日期格式持续',
           [[59.0,60.0,61.0],['yyyy-mm-dd']*3],[raw_values(dl,['B2','B3','B4']),[s.cell(i,2).number_format for i in range(2,5)]])
    # 若同一行两列日期恰同值可安全合并；日期和金额即使底层数值相同仍要冲突。
    begin(upload('date-collision.xlsx',workbook(CALENDAR_WINDOWS_1900,[['ID','日期甲','日期乙','金额'],['A',day,day,46386.39583333334]])),False)
    p.locator('#mappingBody .column-input[data-col-index="2"]').fill('日期甲');p.locator('#mergeBtn').click()
    record('同一天两个原生日期可安全合并',True,p.locator('#previewSection').is_visible())
    if p.locator('#previewSection').is_visible():
        download(p,'date-equal.xlsx')
        record('相同日期合列后仍原生类型',[day.isoformat(),'d','yyyy-mm-dd h:mm:ss'],col(xlsx('date-equal.xlsx').active,2,2))
    else:record('相同日期合列后仍原生类型',[day.isoformat(),'d','yyyy-mm-dd h:mm:ss'],None)
    p.locator('#mappingBody .column-input[data-col-index="3"]').fill('日期甲');p.locator('#mergeBtn').click()
    record('同形日期和纯数不同类型，禁止映射覆盖',True,not p.locator('#previewSection').is_visible() and p.locator('#mappingError').is_visible())
