"""真实合成文件专测同源重复映射及 CSV 起始字符安全；没有调用外部服务。"""
import csv, io
from openpyxl import load_workbook, Workbook
from mapping_cases import fixture,upload

def run(p,url,record,download,book_dir):
    def start(files):
        p.goto(url);p.locator('#fileInput').set_input_files(files)
        p.locator('#mappingSection:not(.hidden)').wait_for();p.locator('#loadingOverlay').wait_for(state='hidden')
    def data(rows):
        w=Workbook(); sh=w.active; sh.title='Data'
        for raw in rows:
            sh.append(raw)
            for i,v in enumerate(raw,1):
                if isinstance(v,str): sh.cell(sh.max_row,i).data_type='s'
        out=io.BytesIO(); w.save(out);return out.getvalue()
    def mapcol(col,value):
        inp=p.locator(f'#mappingBody .column-input[data-file-index="0"][data-col-index="{col}"]')
        inp.fill(value);inp.press('Tab')
    def read(name):
        s=load_workbook(book_dir/name).active
        return [[(c.value if c.value not in ('',None) else None,c.data_type) for c in r] for r in s.iter_rows()]
    def error():
        obj=p.locator('#mappingError')
        return obj.inner_text() if obj.count() and obj.is_visible() else ''
    def visible():
        return p.locator('#previewSection').is_visible()
    # 初始结果正常，然后改成有冲突的映射；故意测试失败后不能误下载旧预览。
    start(upload('conflict.xlsx',data([['编号','金额A','金额B'],['A',20,30],['B',None,40]])))
    p.locator('#mergeBtn').click();download(p,'before-collision.xlsx')
    mapcol(2,'金额A');p.locator('#mergeBtn').click()
    message=error()
    if message: p.locator('#mappingError').screenshot(path=book_dir/'collision-message.png')
    record('同源两列有不同非空数值：阻止整次合并、不展示可误导的旧/新结果',True,not visible() and bool(message) and p.locator('#downloadBtn').is_disabled() and p.locator('#downloadCsvBtn').is_disabled())
    record('同源冲突提示明确文件、工作表、源行、两原字段和修改办法',True,all(x in message for x in ('conflict.xlsx','Data','2','金额A','金额B','改名')))
    if visible():
        download(p,'red-silent-overwrite.xlsx')
        record('冲突后不得默默产生丢失金额的文件',None,read('red-silent-overwrite.xlsx'))
    else:
        record('冲突后不得默默产生丢失金额的文件',None,None)
    mapcol(2,'金额B');p.locator('#mergeBtn').click();download(p,'after-collision.xlsx')
    record('修复映射重合并，两个原金额均可完整导出',read('before-collision.xlsx'),read('after-collision.xlsx'))
    record('成功重合并后清除原有冲突提示','',error())
    # 同一源表空值互补、相同值，以及其它各源表同名不应误拦。
    start([upload('left.xlsx',data([['ID','金额A','金额B'],['A',20,None],['B',None,30],
                                  ['C',0,0],['D',False,False],['E','0007','0007']])),
           upload('right.xlsx',data([['ID','金额A'],['F',-4.25]]))])
    mapcol(2,'金额A');p.locator('#mergeBtn').click()
    if visible():
        download(p,'coalesced.xlsx')
        rows=read('coalesced.xlsx')
    else:rows=[]
    record('同源非空互补及相同原生值可合成，不因空白或其他文件产生误拦',
           [[('ID','s'),('金额A','s')],[('A','s'),(20,'n')],[('B','s'),(30,'n')],[('C','s'),(0,'n')],[('D','s'),(False,'b')],[('E','s'),('0007','s')],[('F','s'),(-4.25,'n')]],rows)
    # 数字20与文本20必须当不同值；预览中二次合列也一样。
    start(upload('mixed-types.xlsx',data([['ID','原生金额','文本金额'],['A',20,'20']])))
    mapcol(2,'原生金额');p.locator('#mergeBtn').click()
    record('数字与同形文本冲突，不丢失原始值或类型',True,not visible() and '原生金额' in error() and '文本金额' in error())
    mapcol(2,'文本金额');p.locator('#mergeBtn').click();p.locator('#previewSection:not(.hidden)').wait_for()
    p.locator('.header-name[data-col="文本金额"]').dblclick()
    p.locator('#headerEditInput').fill('原生金额');p.locator('#headerEditInput').press('Enter')
    dialog=p.locator('.confirm-overlay')
    record('预览再合列也保护同形异型值',True,'数据冲突警告' in dialog.inner_text())
    p.locator('#dialogCancel').click();download(p,'mixed-safe.xlsx')
    record('取消冲突保留两列值和类型',[[20,'n'],['20','s']],[[v,t] for v,t in read('mixed-safe.xlsx')[1][1:]])
    # 只有源表数值完全相同或不存在竞争才安全，不能把“不同但看似相同”当成相同。
    start(upload('duplicate-header.xlsx',data([['编号','同名','同名'],['A','甲','乙']])))
    p.locator('#mergeBtn').click()
    record('原始文件本身有重名表头也同样保护',True,not visible() and '同名' in error())
    # CSV 导出的大小写和多字符场景全部实际读出；文本样例并非可执行命令或网址。
    samples=['=示例','+44','-文本','@记录','\t例','\r例','\n例','  =例','＝示例','一般 "文字", 值','正常文字','0007']
    start(upload('+source.xlsx',data([['=标题','原生金额','编号']]+[[sample,-5.25 if i==0 else i,'0007'] for i,sample in enumerate(samples)])))
    p.locator('#mergeBtn').click();p.locator('#includeSourceCol').check()
    download(p,'formula-like.xlsx')
    s=load_workbook(book_dir/'formula-like.xlsx').active
    # OOXML按规定编码CR为_x000d_，openpyxl对本库的写法提供编码文本；仅对已知这个控制字符样本做还原。
    decoded=[[s.cell(i+2,1).value,s.cell(i+2,1).data_type] for i in range(len(samples))]
    if decoded[5][0]=='_x000d_例': decoded[5][0]='\r例'
    record('XLSX各文本（CR按OOXML编码重读）及公式形状的文本仍原样',[[sample,'s'] for sample in samples],decoded)
    record('XLSX公式样式的文本标题和来源仍是原文本值', [['=标题','s'],['+source.xlsx','s'],[-5.25,'n']],[[c.value,c.data_type] for c in [s.cell(1,1),s.cell(2,4),s.cell(2,2)]])
    download(p,'safe.csv','#downloadCsvBtn')
    with (book_dir/'safe.csv').open(encoding='utf-8-sig',newline='') as f: rows=list(csv.reader(f))
    record('CSV风险文本以单引号隔离，普通文字/前导零不变',["'"+x if i<9 else x for i,x in enumerate(samples)],[r[0] if r else None for r in rows[1:]])
    def field(i,j):return rows[i][j] if i<len(rows) and j<len(rows[i]) else None
    record('CSV标题、来源也按文本风险保护',["'=标题", "'+source.xlsx"],[field(0,0),field(1,3)])
    record('CSV中负数原生金额不添加单引号', '-5.25',field(1,1))
    record('CSV风险处理后列分隔、引号、换行仍准确，没有新增行或列',
           [len(samples)+1,[4]*(len(samples)+1)], [len(rows),[len(r) for r in rows]])
    notice=p.locator('#csvSafetyHint')
    if notice.count(): notice.screenshot(path=book_dir/'csv-safety-notice.png')
    record('CSV导出前手动可见安全处理及需精确保留时应选Excel的提示',True,notice.count()>0 and '单引号' in notice.inner_text() and 'Excel' in notice.inner_text())
    status=p.locator('#toastMsg')
    record('发生CSV文本保护后通知用户发生变化',True,status.count()>0 and '已保护' in status.inner_text())
    p.locator('#splitBySource').check();download(p,'safe-split.csv','#downloadCsvBtn')
    record('选择按来源分Sheet时，仅CSV仍以单文件安全导出且明示',True,'单文件' in status.inner_text() and '已保护' in status.inner_text())
    # CSV解析旧规则不变，作为无类型文本的负号开头与Excel原生负数区分。
    start({'name':'input.csv','mimeType':'text/csv','buffer':b'code,amount\nAB,-7\n'})
    p.locator('#mergeBtn').click()
    download(p,'csv-negative-to-excel.xlsx');download(p,'csv-negative-safe.csv','#downloadCsvBtn')
    record('CSV原先无类型解析负数仍在XLSX保存为文本',('-7','s'),tuple(read('csv-negative-to-excel.xlsx')[1][1]))
    with (book_dir/'csv-negative-safe.csv').open(encoding='utf-8-sig',newline='') as f: rows=list(csv.reader(f))
    record('CSV来源的负号文本按字面值风险处理，不与Excel原生数混同',"'-7",rows[1][1])
