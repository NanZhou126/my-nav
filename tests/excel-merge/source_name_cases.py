"""只使用普通合成业务字段，验证同名来源追溯与导出。"""
import csv
from openpyxl import load_workbook
from mapping_cases import fixture,upload

def run(p,url,record,download,book_dir):
    def start(files):
        p.goto(url);p.locator('#fileInput').set_input_files(files)
        p.locator('#mappingSection:not(.hidden)').wait_for();p.locator('#loadingOverlay').wait_for(state='hidden')
        p.locator('#mergeBtn').click();p.locator('#previewSection:not(.hidden)').wait_for()
    def data(rows):return fixture([('Data',rows)])
    def xlsx(name):
        w=load_workbook(book_dir/name)
        return [[list(r) for r in s.values] for s in w.worksheets]
    def csvrows(name):
        with (book_dir/name).open(encoding='utf-8-sig',newline='') as f:return list(csv.reader(f))
    def preview():return [r.locator('td').all_text_contents() for r in p.locator('#previewBody tr').all()]
    columns=['ID','__source__','__source__#2','数据源','数据源（文件来源）']
    left=['A','biz-left','other-left','业务来源甲','保留甲']
    right=['B','biz-right','other-right','业务来源乙','保留乙']
    initial=[columns,left,right]
    start([upload('left.xlsx',data([columns,left])),upload('right.xlsx',data([columns,right]))])
    record('来源元数据与原始同名字段在预览里各自独立',
           [['1',*left,'left.xlsx'],['2',*right,'right.xlsx']],preview())
    source_filter=p.locator('#previewHead .filter-text-input').last
    business_filter=p.locator('#previewHead .filter-text-input').nth(1)
    record('业务字段与来源列有独立的筛选键',True,source_filter.get_attribute('data-col')!=business_filter.get_attribute('data-col'))
    source_filter.fill('left.xlsx')
    record('来源列筛选按上传文件名，保留正确一行',[['1',*left,'left.xlsx']],preview())
    source_filter.fill('')
    business_filter.fill('biz-right')
    record('原 __source__ 业务字段筛选按业务值，不误匹配来源文件',[['1',*right,'right.xlsx']],preview())
    business_filter.fill('')
    p.locator('#regexColumnSelect').select_option(index=0)
    p.locator('#regexPattern').fill('^right[.]xlsx$');p.locator('#regexMatchBtn').click()
    record('来源正则校验仍只匹配真实文件名',[['1',*right,'right.xlsx']],preview())
    p.locator('#regexClearBtn').click()
    download(p,'source-collision-unchecked.xlsx')
    record('关闭来源导出时，业务列完整无额外字段',[initial],xlsx('source-collision-unchecked.xlsx'))
    p.locator('#includeSourceCol').check()
    label=p.locator('#sourceExportLabel')
    novel='数据源（文件来源）2'
    record('冲突时显示实际额外来源列的独立名字',True,label.count()>0 and novel in label.inner_text())
    if label.count():label.screenshot(path=book_dir/'source-label.png')
    expected=[[*columns,novel],[*left,'left.xlsx'],[*right,'right.xlsx']]
    download(p,'source-collision-included.xlsx')
    record('同名业务数据源列和新增来源列均保值保名且不重复',[expected],xlsx('source-collision-included.xlsx'))
    download(p,'source-collision.csv','#downloadCsvBtn')
    record('CSV同样保留业务字段及新增独立来源列',expected,csvrows('source-collision.csv'))
    p.locator('#splitBySource').check();download(p,'source-collision-split.xlsx')
    w=load_workbook(book_dir/'source-collision-split.xlsx')
    record('按来源分工作表只以真实文件分组',['left.xlsx','right.xlsx'],w.sheetnames)
    record('按源分表保持两个同名业务字段及各自真实来源值',
           [[expected[0],expected[1]],[expected[0],expected[2]]],xlsx('source-collision-split.xlsx'))
    # 当前没有原 __source__ 表头时，对预览普通列主动改此名字；同时已有撤销快照。
    start(upload('normal.xlsx',data([['字段','保留'],['值甲',30]])))
    p.locator('#includeSourceCol').check()
    def rename(old,new):
        p.locator(f'.header-name[data-col="{old}"]').dblclick()
        p.locator('#headerEditInput').fill(new);p.locator('#headerEditInput').press('Enter')
        if p.locator('#dialogConfirm').count():p.locator('#dialogConfirm').click()
    rename('保留','保留新')   # 存在早先快照
    rename('字段','__source__')
    download(p,'rename-source.xlsx')
    record('预览将普通列改名 __source__ 不覆盖真实来源',
           [[['__source__','保留新','数据源'],['值甲',30,'normal.xlsx']]],xlsx('rename-source.xlsx'))
    p.locator('#undoBtn').click();download(p,'rename-undo.xlsx')
    record('第一次撤销恢复原列且真实来源仍在',
           [[['字段','保留新','数据源'],['值甲',30,'normal.xlsx']]],xlsx('rename-undo.xlsx'))
    p.locator('#undoBtn').click();download(p,'older-undo.xlsx')
    record('改源字段前的旧快照也保留真实来源',
           [[['字段','保留','数据源'],['值甲',30,'normal.xlsx']]],xlsx('older-undo.xlsx'))
    p.locator('#redoBtn').click();p.locator('#redoBtn').click();download(p,'rename-redo.xlsx')
    record('两次重做后业务字段名、值与来源均不变',
           [[['__source__','保留新','数据源'],['值甲',30,'normal.xlsx']]],xlsx('rename-redo.xlsx'))
    # 正常新合并仍使用约定的来源列，不被上次冲突污染。
    start(upload('reset.xlsx',data([['ID','金额'],['0007',20]])))
    p.locator('#includeSourceCol').check()
    download(p,'reset-normal.xlsx')
    record('重新合并无冲突时来源导出仍名为数据源',
           [[['ID','金额','数据源'],['0007',20,'reset.xlsx']]],xlsx('reset-normal.xlsx'))
