"""CSV保真，真实合成文件的浏览器导入/导出；独立Python csv + openpyxl重读。"""
import io,csv
from datetime import datetime
from openpyxl import Workbook,load_workbook
from mapping_cases import upload

def run(p,url,record,download,book_dir):
    def csv_bytes(rows,sep=',',encoding='utf-8',bom=b'',quote=csv.QUOTE_MINIMAL):
        t=io.StringIO(newline='');w=csv.writer(t,delimiter=sep,lineterminator='\r\n',quoting=quote);w.writerows(rows)
        return bom+t.getvalue().encode(encoding)
    def f(name,data):return {'name':name,'mimeType':'text/csv','buffer':data}
    def start(files,enc=None,sep=None,mode=None,expect_success=True,fresh=True):
        if fresh:p.goto(url)
        if enc and p.locator('#csvEncoding').count():p.locator('#csvEncoding').select_option(enc)
        if sep and p.locator('#csvDelimiter').count():p.locator('#csvDelimiter').select_option(sep)
        if mode and p.locator('#csvValueMode').count():p.locator('#csvValueMode').select_option(mode)
        p.locator('#fileInput').set_input_files(files)
        p.locator('#loadingOverlay').wait_for(state='hidden')
        if expect_success:
            p.locator('#mappingSection:not(.hidden)').wait_for()
            p.locator('#mergeBtn').click();p.locator('#previewSection:not(.hidden)').wait_for()
    def typed(name):
        sheet=load_workbook(book_dir/name).active
        def v(c):
            value=c.value
            if isinstance(value,datetime):value=value.isoformat()
            # 既有SheetJS写入OOXML回车的合法编码，独立库返回转义字面；仅还原受控合成回车样本。
            if isinstance(value,str):value=value.replace('_x000d_','\r')
            return [value if value not in (None,'') else '',c.data_type if value not in (None,'') else 'blank']
        return [[v(c) for c in r] for r in sheet.iter_rows()]
    def textrows(name):return [[v[0] for v in r] for r in typed(name)]
    def csvrows(name):
        with (book_dir/name).open(encoding='utf-8-sig',newline='') as h:return list(csv.reader(h))
    has_options=p.locator('#csvEncoding').count()>0 if p.url==url else False
    p.goto(url);has_options=p.locator('#csvEncoding').count()>0
    record('CSV预上传设置有默认原样文本和可解释的源编码选择',True,
           has_options and p.locator('#csvValueMode').input_value()=='raw' and p.locator('#csvEncoding').input_value()=='auto' and p.locator('#csvDelimiter').input_value()=='auto')
    if has_options:p.locator('#csvImportOptions').screenshot(path=book_dir/'csv-options.png')
    head=[' 编号 ','日期','布尔','金额样式','原样空格','备注,说明','空列','危险文本']
    line=['0007','2026-12-30','TRUE','001.2300','  前后空格  ','甲,"乙"\r\n下一行\n第三行','','=示例']
    ws=['','','','','   ','','','']
    raw=csv_bytes([head,line,ws],bom=b'\xef\xbb\xbf',quote=csv.QUOTE_ALL)
    start(f('literal.csv',raw));download(p,'literal.xlsx')
    got=textrows('literal.xlsx')
    record('默认CSV字面字段、前导零、日期文字、原大小写、原数字拼写、空字段完整', [head,line,ws],got)
    raw_types=typed('literal.xlsx')
    record('默认CSV有值字段在XLSX确实是文本，危险形状不变公式',True,all(t=='s' for row in raw_types[1:] for v,t in row if v!=''))
    download(p,'literal-safe.csv','#downloadCsvBtn')
    want=[head,[*line[:-1],"'"+line[-1]],ws]
    record('默认CSV重新导出独立csv阅读还原引用、CRLF/LF、逗号、双引号和空字段；风险前缀保护',want,csvrows('literal-safe.csv'))
    record('已导入文件显示实际UTF-8 BOM、分隔符和原样文本',True,has_options and 'UTF-8' in p.locator('.file-meta').inner_text() and '逗号' in p.locator('.file-meta').inner_text() and '原样文本' in p.locator('.file-meta').inner_text())
    # Excel原生金额及日期与CSV同形字段不会相互改变类型。
    xw=Workbook();x=xw.active;x.append(['ID','金额','日期']);x.append(['X',20,datetime(2026,12,30,9,30)])
    b=io.BytesIO();xw.save(b)
    cr=csv_bytes([['ID','金额','日期'],['C','20','2026-12-30 09:30']])
    start([upload('native.xlsx',b.getvalue()),f('literal-mixed.csv',cr)]);download(p,'mixed-native.xlsx')
    record('Excel原生数字/日期与同列CSV文字仍分别保留真实类型',
           [[['X','s'],[20,'n'],['2026-12-30T09:30:00','d']],[['C','s'],['20','s'],['2026-12-30 09:30','s']]],typed('mixed-native.xlsx')[1:])
    # UTF16LE BOM；无BOM需明确选源编码，UTF8默认不能吞NUL。
    charset_rows=[['工号','名称'],['0008','汉字𠮷 Café']]
    if has_options:
        for bom,tag in [(b'\xef\xbb\xbf','utf8-ext-bom'),(b'','utf8-ext')]:
            start(f(tag+'.csv',csv_bytes(charset_rows,encoding='utf-8',bom=bom)));download(p,tag+'.xlsx')
            record(tag+'扩展中文及西文重音、前导零完整保真',charset_rows,textrows(tag+'.xlsx'))
    u16=csv_bytes(charset_rows,encoding='utf-16le',bom=b'\xff\xfe')
    start(f('utf16le.csv',u16));download(p,'utf16le-literal.xlsx')
    record('UTF16LE有BOM自动识别且文本前导零/非ASCII原样',charset_rows,textrows('utf16le-literal.xlsx'))
    if has_options:
        raw_u16=csv_bytes(charset_rows,encoding='utf-16le')
        start(f('no-bom-u16.csv',raw_u16),expect_success=False)
        msg=p.locator('#csvImportFeedback').inner_text()
        record('无BOM UTF16样式NUL默认不误读为UTF8，提示选择源编码',True,'UTF' in msg and '编码' in msg and p.locator('.file-item').count()==0)
        start(f('no-bom-u16.csv',raw_u16),enc='utf-16le',fresh=False);download(p,'explicit-u16.xlsx')
        record('同件文件显式UTF16LE无BOM重试成功而不改变原字段',charset_rows,textrows('explicit-u16.xlsx'))
        gb=csv_bytes([['工号','名称'],['0009','中国𠮷']],encoding='gb18030')
        start(f('gb18030.csv',gb),expect_success=False)
        msg=p.locator('#csvImportFeedback').inner_text()
        record('GB18030无BOM错误编码默认拒绝而非替换乱码',True,'编码' in msg and 'UTF-8' in msg and p.locator('.file-item').count()==0)
        p.locator('#csvImportFeedback').screenshot(path=book_dir/'csv-encoding-error.png')
        start(f('gb18030.csv',gb),enc='gb18030',fresh=False);download(p,'gb18030.xlsx')
        record('显式GB18030四字节扩展字符、中文及前导零真实保留',[['工号','名称'],['0009','中国𠮷']],textrows('gb18030.xlsx'))
        record('文件清单确认实际GB18030编码',True,'GB18030' in p.locator('.file-meta').inner_text())
        start(f('mismatch.csv',u16),enc='utf-8',expect_success=False)
        record('显式UTF8与UTF16LE BOM冲突不继续解析',True,'BOM' in p.locator('#csvImportFeedback').inner_text() and p.locator('.file-item').count()==0)
        # 逗号/分号/TAB；字面字段中双引号和其他分隔符不拆错。
        sep_rows=[['编号','备注'],['0007','甲;乙,丙\t丁"引号"']]
        for sep,tag in [(';','semicolon'),('\t','tab')]:
            start(f(tag+'.csv',csv_bytes(sep_rows,sep=sep)));download(p,tag+'.xlsx')
            record('自动识别'+tag+'并避免误拆引用内其他分隔符',sep_rows,textrows(tag+'.xlsx'))
        amb=b'a;b,c\r\nX;Y,Z\r\n'
        start(f('ambiguous.csv',amb),expect_success=False)
        record('分隔候选歧义不猜测，提供明确选择',True,'分隔' in p.locator('#csvImportFeedback').inner_text() and p.locator('.file-item').count()==0)
        start(f('ambiguous.csv',amb),sep='comma',fresh=False);download(p,'explicit-comma.xlsx')
        record('显式逗号后保留分号字面值',[['a;b','c'],['X;Y','Z']],textrows('explicit-comma.xlsx'))
        malformed=b'ID,name\n1,"unclosed\n'
        start(f('bad-quote.csv',malformed),expect_success=False)
        record('未闭合引用CSV明确错误且不留下半份数据',True,'引号' in p.locator('#csvImportFeedback').inner_text() and p.locator('.file-item').count()==0)
        # 空/缺少表头的字段仍保留位置，额外字段自动命名而非截断。
        start(f('ragged.csv',b'ID,name\r\n0007,A,EXTRA\r\n0008,B,\r\n'));download(p,'ragged.xlsx')
        rr=textrows('ragged.xlsx')
        record('CSV宽于表头的实际字段保留，缺名自动命名不截断',
               True,len(rr[0])==3 and rr[0][:2]==['ID','name'] and '列' in rr[0][2] and rr[1]==['0007','A','EXTRA'] and rr[2]==['0008','B',''])
        # 旧兼容模式只有用户明示选择才规范化，并仍输出文本不产生公式。
        legacy_rows=[['编号','日期','布尔','金额','字面'],['0007','2026-12-30','TRUE','001.2300','=示例']]
        start(f('legacy-choice.csv',csv_bytes(legacy_rows)),mode='legacy');download(p,'legacy-choice.xlsx')
        record('仅显式旧式识别才对常见数字、ISO日期、布尔规范化为文本且不执行公式',
               [[['7','s'],['46386','s'],['true','s'],['1.23','s'],['=示例','s']]],typed('legacy-choice.xlsx')[1:])
        record('旧式识别有明确风险说明和实际文件模式标记',True,
               '前导零' in p.locator('#csvModeHint').inner_text() and '旧式' in p.locator('.file-meta').inner_text())
        # 同一批Excel和CSV，即使开启旧式模式也不能触碰原生Excel类型。
        start([upload('native.xlsx',b.getvalue()),f('legacy-mixed.csv',cr)],mode='legacy')
        download(p,'legacy-mixed.xlsx')
        r=typed('legacy-mixed.xlsx')
        record('显式旧式识别只作用CSV，同批Excel原始日期/金额不变',
               [[['X','s'],[20,'n'],['2026-12-30T09:30:00','d']], [['C','s'],['20','s'],['46386.39583333333','s']]],r[1:])
        p.locator('#clearBtn').click()
        record('清空后CSV默认恢复原样文本不继续旧式识别', 'raw',p.locator('#csvValueMode').input_value())
        # 常规业务字段也可能恰好与JS对象或来源名相同，不能将字段与内部属性混淆。
        named=[['constructor','toString','__proto__','__source__','数据源','备注\r\n标题'],
               ['甲','乙','丙','业务源','业务数据','普通文本']]
        start(f('field-names.csv',csv_bytes(named)));download(p,'field-names.xlsx')
        record('普通特名字段与带换行标题按原字面实际保存',named,textrows('field-names.xlsx'))
        # 仅含空格的原样CSV字段与实际非空值不同，合列不能把空格悄悄吞掉。
        start(f('space-conflict.csv',csv_bytes([['A','B'],['   ','X']])),expect_success=False)
        p.locator('#mappingBody .column-input[data-col-index="1"]').fill('A');p.locator('#mergeBtn').click()
        record('原样CSV的空格文本和非空值不静默合列覆盖',True,p.locator('#mappingError').is_visible() and not p.locator('#previewSection').is_visible())
        p.locator('#mappingBody .column-input[data-col-index="1"]').fill('B');p.locator('#mergeBtn').click();download(p,'space-kept.xlsx')
        record('纠正字段映射后空格字面仍原样',[['A','B'],['   ','X']],textrows('space-kept.xlsx'))
        # CSV允许超过Excel单元格的文本：XLSX拒绝而非截断，完整CSV仍可下载。
        long_text='文'*32768
        start(f('long-value.csv',csv_bytes([['ID','备注'],['A',long_text]])))
        dialogs=[]
        def seen(d): dialogs.append(d.message)
        p.on('dialog',seen);p.locator('#downloadBtn').click();p.remove_listener('dialog',seen)
        record('超Excel长度的CSV值有明确非截断提示',True,any('32767' in m and 'CSV' in m for m in dialogs))
        download(p,'long-preserved.csv','#downloadCsvBtn')
        record('超过Excel限制的CSV原始长文字仍可完整下载',32768,len(csvrows('long-preserved.csv')[1][1]))
    else:
        for name in ['无BOM UTF16需要明确选择','显式GB18030保真','错误编码反馈','分隔歧义明确选择','引用异常反馈','缺表头保留','旧式识别须显式选择']:
            record(name,True,False)
