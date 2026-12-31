"""针对合并页“全选”、普通特殊字符、字段选择的独立黑盒用例（不使用攻击样本）。"""
import io
from openpyxl import Workbook,load_workbook

def fixture(sheets):
    w=Workbook();w.remove(w.active)
    for name,rows in sheets:
        s=w.create_sheet(name)
        for row in rows:s.append(row)
    out=io.BytesIO();w.save(out);return out.getvalue()

def upload(name,data):
    return {'name':name,'mimeType':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','buffer':data}

def run(p,url,record,download,book_dir):
    f='Q1 & <Plan>.xlsx'  # 合成类 Unix 文件名；在 Windows 上也通过内存 File 上传
    sh='汇总 <Plan> & "甲"'; col='金额 "计划" & <Plan> \'甲\''
    data=fixture([('备选页',[['不应选入'],[999]]),(sh,[[col,'编号','城市'],[20,'0007','天津'],[30,'0008','成都']])])
    p.goto(url);p.locator('#fileInput').set_input_files(upload(f,data))
    labels=p.locator('.sheet-picker-item')
    record('多表选择器原样展示文件名/工作表',True,f in p.locator('.confirm-dialog').inner_text() and sh in labels.nth(1).inner_text())
    labels.nth(0).click();labels.nth(1).click()
    cb=labels.locator('input');record('点击工作表标签只切换一次，勾选与高亮一致',
        [[False,False],[True,True]], [[cb.nth(i).is_checked(), 'selected' in labels.nth(i).get_attribute('class').split()] for i in range(2)])
    cb.nth(0).set_checked(False);cb.nth(1).set_checked(True);p.locator('#sheetConfirm').click()
    p.locator('#mappingSection:not(.hidden)').wait_for();p.locator('#loadingOverlay').wait_for(state='hidden')
    long=f+'['+sh+']'
    record('文件清单、表头与映射列表将来源标题当普通文本', [long,long,long], [
        p.locator('.file-name').get_attribute('title'),p.locator('.header-row-item span').get_attribute('title'),
        p.locator('.file-header').get_attribute('title')])
    record('不把工作表/来源名字中的普通尖括号词当成标签', [True,0], [sh in p.locator('.file-meta').inner_text(),p.locator('#fileList plan,#headerRowPanel plan,#mappingHead plan').count()])
    master=p.locator('#selectAllCols'); items=p.locator('.col-checkbox'); total=items.count()
    record('全部列默认选中',True,total==3 and master.is_checked() and p.locator('.col-checkbox:checked').count()==total)
    master.uncheck()
    record('全选开关能真正清空所有列',0,p.locator('.col-checkbox:checked').count())
    # 用界面逐项调整，让其余断言独立，即使旧版的“全选”失灵也继续检查。
    for item in items.all():item.set_checked(False)
    items.nth(0).check()
    record('逐项改选正确显示半选', [False,True],[master.is_checked(),master.evaluate('n=>n.indeterminate')])
    master.click()
    record('从半选点击总开关恢复全选', [True,False,total],[master.is_checked(),master.evaluate('n=>n.indeterminate'),p.locator('.col-checkbox:checked').count()])
    for item in items.all():item.set_checked(True)
    items.nth(2).uncheck()
    cell=p.locator('#mappingBody td.column-cell').first
    field=cell.locator('.column-input')
    record('字段完整文本展示和编辑值一致', [col,col],[cell.locator('.cell-name-row span').inner_text(),field.input_value()])
    field.click()
    record('含引号的字段可正常显示原名建议', True,p.locator('#suggestionBox').count()>0 and col in p.locator('#suggestionBox').inner_text())
    p.get_by_text('上传文件',exact=False).first.click()
    dialogs=[]
    # 主测试已自动确认 dialog；这个探针只记录不重复处理。
    def received(d): dialogs.append(d.message)
    p.on('dialog',received)
    cell.locator('.cell-delete-btn').click()
    record('含特殊字符的字段可删除，确认框原样显示准确来源与字段',[True,True],
           [any(col in x and long in x for x in dialogs),p.locator('#mappingBody .deleted-cell').count()==1])
    record('删字段刷新后保留未勾选的其他行', False,items.nth(2).is_checked())
    if p.locator('#mappingBody .deleted-cell').count():p.locator('#mappingBody .deleted-cell .cell-original-row').first.click()
    p.remove_listener('dialog',received)
    record('恢复字段不改变其他行的选择',[0,False],[p.locator('#mappingBody .deleted-cell').count(),items.nth(2).is_checked()])
    for i,it in enumerate(items.all()):it.set_checked(i!=2)
    p.locator('#mergeBtn').click();download(p,'field-special.xlsx')
    s=load_workbook(book_dir/'field-special.xlsx').active
    record('特别字段正常导出选中两列，排除城市列，金额原生', [[col,'编号'],[20,'0007']],[[c.value for c in s[1]],[c.value for c in s[2]]])
    # 两个源文件的列顺序不同，A源的中间空字段不会出现在映射表。
    p.goto(url)
    A=fixture([('Data',[['ID','间隔','金额'],['A',None,5]])]);B=fixture([('Data',[['金额','ID'],[9,'B']])])
    p.locator('#fileInput').set_input_files([upload('left.xlsx',A),upload('right.xlsx',B)])
    p.locator('#mappingSection:not(.hidden)').wait_for();p.locator('#loadingOverlay').wait_for(state='hidden')
    cb=p.locator('.col-checkbox')
    for i,it in enumerate(cb.all()):it.set_checked(i==0)
    p.locator('#mergeBtn').click();download(p,'row-selected.xlsx')
    s=load_workbook(book_dir/'row-selected.xlsx').active
    rv=[[cell.value if cell.value not in ('',None) else None for cell in row] for row in s.iter_rows()]
    record('不同源列顺序不同时，未选源字段不得写入同名已选目标', [['ID','金额'],['A',None],[None,9]],rv)
    # 在有中间空列的来源上改名，删除其它来源的同名字段。
    for it in cb.all():it.check()
    Aamount=p.locator('#mappingBody .column-input[data-file-index="0"][data-col-index="2"]')
    Aamount.fill('A独立金额');Aamount.press('Tab')
    p.wait_for_function("() => document.querySelector('#mappingBody .column-input[data-file-index=\"0\"][data-col-index=\"2\"]').classList.contains('modified')")
    p.locator('#mergeBtn').click();download(p,'gap-renamed.xlsx')
    s=load_workbook(book_dir/'gap-renamed.xlsx').active
    headers=[c.value for c in s[1]]
    rows=[dict(zip(headers,(c.value for c in rr))) for rr in list(s.iter_rows())[1:]]
    record('中间有空列时，映射到新名字的金额仍落在正确列',[5,9],[rows[0].get('A独立金额'),rows[1].get('金额')])

    # 来源小徽章要追随本次真正选入的列，改名、合并、撤销、重做不能又显示旧来源。
    def sources(colname):
        badge=p.locator('.source-badge')
        for i in range(badge.count()):
            if badge.nth(i).get_attribute('data-col')==colname:
                badge.nth(i).click();break
        else: return []
        pop=p.locator('.source-popover-list li')
        names=sorted(x.removeprefix('📄 ').strip() for x in pop.all_text_contents())
        p.locator('.section-title').first.click()
        return names
    record('来源标注按实际选中的字段，不是所有文件', ['left.xlsx'],sources('A独立金额'))
    p.locator('.header-name[data-col="A独立金额"]').dblclick()
    p.locator('#headerEditInput').fill('金额');p.locator('#headerEditInput').press('Enter');p.locator('#dialogConfirm').click()
    record('预览合列后，两来源均可追溯', ['left.xlsx','right.xlsx'],sources('金额'))
    p.locator('#undoBtn').click();record('撤销合列后恢复独立来源', ['left.xlsx'],sources('A独立金额'))
    p.locator('#redoBtn').click();record('重做并保留两来源', ['left.xlsx','right.xlsx'],sources('金额'))
    # 直接点击合并，不能因防抖尚未触发而使用旧的修改前列名。
    inp=p.locator('#mappingBody .column-input[data-file-index="0"][data-col-index="2"]')
    inp.fill('确认金额');p.locator('#mergeBtn').click();download(p,'immediate-rename.xlsx')
    s=load_workbook(book_dir/'immediate-rename.xlsx').active
    record('改完字段立即合并，最新名称和数值不丢',5,dict(zip([c.value for c in s[1]],[c.value for c in s[2]])).get('确认金额'))
    p.locator('.col-checkbox').first.uncheck();p.locator('#clearBtn').click()
    p.locator('#fileInput').set_input_files(upload('left.xlsx',A))
    p.locator('#mappingSection:not(.hidden)').wait_for();p.locator('#loadingOverlay').wait_for(state='hidden')
    record('清空后重新导入不继承旧表的取消勾选', [2,True,False],[p.locator('.col-checkbox:checked').count(),p.locator('#selectAllCols').is_checked(),p.locator('#selectAllCols').evaluate('n=>n.indeterminate')])

