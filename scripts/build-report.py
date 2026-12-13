"""Create the V2 report using the bundled python-docx runtime."""
import re
from pathlib import Path
from PIL import Image
from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.section import WD_SECTION_START, WD_ORIENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'docs' / '校园墙管理系统V2分析设计报告.docx'

def font(run, size=None, bold=None):
    run.font.name = 'Calibri'
    run._element.get_or_add_rPr().get_or_add_rFonts().set(qn('w:eastAsia'), '宋体')
    run.font.color.rgb = RGBColor(0,0,0)
    if size: run.font.size = Pt(size)
    if bold is not None: run.bold = bold

def inline(paragraph, value):
    for part in re.split(r'(\*\*.+?\*\*|`[^`]+`)', value):
        run = paragraph.add_run(part.strip('*') if part.startswith('**') else part.strip('`'))
        font(run, bold=part.startswith('**'))

def table(doc, rows):
    t = doc.add_table(rows=1, cols=len(rows[0]))
    t.autofit = False
    t.style = 'Table Grid'
    widths = [1.0,5.5] if len(rows[0]) == 2 else ([1.0,1.9,3.6] if len(rows[0]) == 3 else [1.0,1.5,1.8,2.2])
    for c,w in zip(t.columns,widths): c.width = Inches(w)
    for j,value in enumerate(rows[0]):
        cell=t.rows[0].cells[j]
        cell.text=value
        pr=cell._tc.get_or_add_tcPr(); shade=OxmlElement('w:shd');shade.set(qn('w:fill'),'E9EEF1');pr.append(shade)
    repeat=OxmlElement('w:tblHeader'); t.rows[0]._tr.get_or_add_trPr().append(repeat)
    for values in rows[1:]:
        cells=t.add_row().cells
        for cell,value in zip(cells,values): cell.text=value
    borders=OxmlElement('w:tblBorders')
    for edge in ('top','left','bottom','right','insideH','insideV'):
        e=OxmlElement('w:'+edge);e.set(qn('w:val'),'single');e.set(qn('w:sz'),'4');e.set(qn('w:color'),'D9D9D9');borders.append(e)
    t._tbl.tblPr.append(borders)
    for i,row in enumerate(t.rows):
        for j,cell in enumerate(row.cells):
            cell.width=Inches(widths[j])
            cell.vertical_alignment=1
            margins=OxmlElement('w:tcMar')
            for edge in ('top','bottom','left','right'):
                e=OxmlElement('w:'+edge);e.set(qn('w:w'),'90');e.set(qn('w:type'),'dxa');margins.append(e)
            cell._tc.get_or_add_tcPr().append(margins)
            for p in cell.paragraphs:
                p.paragraph_format.space_after=Pt(3)
                p.paragraph_format.space_before=Pt(2)
                p.paragraph_format.line_spacing=1.15
                for run in p.runs:font(run,10.5,bold=i==0)
    doc.add_paragraph().paragraph_format.space_after=Pt(1)

def figure(doc, filename, title, caption):
    path=ROOT / filename
    if not path.exists(): return
    w,h=Image.open(path).size
    landscape=w/h>1.2
    section=doc.add_section(WD_SECTION_START.NEW_PAGE)
    section.orientation=WD_ORIENT.LANDSCAPE if landscape else WD_ORIENT.PORTRAIT
    section.page_width=Inches(11 if landscape else 8.5)
    section.page_height=Inches(8.5 if landscape else 11)
    section.top_margin=section.bottom_margin=Inches(.65)
    section.left_margin=section.right_margin=Inches(.65)
    doc.add_heading(title,level=1)
    available_w=(11 if landscape else 8.5)-1.3
    available_h=(8.5 if landscape else 11)-2.4
    scale=min(available_w/w,available_h/h)
    p=doc.add_paragraph();p.alignment=WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_after=Pt(6)
    p.add_run().add_picture(str(path),width=Inches(w*scale),height=Inches(h*scale))
    p=doc.add_paragraph(caption);p.alignment=WD_ALIGN_PARAGRAPH.CENTER
    for run in p.runs:font(run,10)

def main():
    doc=Document()
    sec=doc.sections[0]
    sec.page_width=Inches(8.5);sec.page_height=Inches(11)
    sec.top_margin=sec.bottom_margin=Inches(.8)
    sec.left_margin=sec.right_margin=Inches(.85)
    normal=doc.styles['Normal'];normal.font.name='Calibri';normal.font.size=Pt(11)
    normal._element.get_or_add_rPr().get_or_add_rFonts().set(qn('w:eastAsia'),'宋体')
    normal.paragraph_format.line_spacing=1.3
    normal.paragraph_format.space_after=Pt(6)
    for name,size in [('Title',24),('Heading 1',16),('Heading 2',13),('Heading 3',11.5)]:
        style=doc.styles[name];style.font.name='Calibri';style.font.size=Pt(size);style.font.color.rgb=RGBColor(0,0,0)
        style._element.get_or_add_rPr().get_or_add_rFonts().set(qn('w:eastAsia'),'黑体')
        style.paragraph_format.keep_with_next=True
        style.paragraph_format.space_before=Pt(12 if name!='Title' else 5)
        style.paragraph_format.space_after=Pt(7)
    header=sec.header.paragraphs[0];header.alignment=WD_ALIGN_PARAGRAPH.RIGHT
    font(header.add_run('校园墙管理系统  分析设计报告  V2'),8)
    footer=sec.footer.paragraphs[0];footer.alignment=WD_ALIGN_PARAGRAPH.CENTER
    font(footer.add_run('第 '),9)
    field=OxmlElement('w:fldSimple');field.set(qn('w:instr'),'PAGE');footer._p.append(field)
    font(footer.add_run(' 页'),9)
    doc.core_properties.title='校园墙管理系统分析设计报告'
    doc.core_properties.subject='固定匿名社区 私信 二手交易与模拟支付'
    doc.core_properties.author='课程小组'
    lines=(ROOT/'docs/分析设计报告.md').read_text(encoding='utf-8').splitlines();i=0
    while i<len(lines):
        s=lines[i].strip()
        if not s:i+=1;continue
        if s.startswith('|'):
            rows=[]
            while i<len(lines) and lines[i].strip().startswith('|'):
                row=[c.strip() for c in lines[i].strip().strip('|').split('|')]
                if not all(re.fullmatch(r'[:\- ]+',c) for c in row):rows.append(row)
                i+=1
            table(doc,rows);continue
        if s.startswith('# '):
            p=doc.add_paragraph(s[2:],style='Title');p.alignment=WD_ALIGN_PARAGRAPH.CENTER
        elif s.startswith('## '):doc.add_heading(s[3:],level=1)
        elif s.startswith('### '):doc.add_heading(s[4:],level=2)
        elif s.startswith('- '):inline(doc.add_paragraph(style='List Bullet'),s[2:])
        else:inline(doc.add_paragraph(),s)
        i+=1
    figures=[
        ('docs/diagrams/use-cases-overview.png','附图一 核心用例总览','详细用例关系见同目录 use-cases.png，UC01 至 UC16 的流程见正文。'),
        ('docs/diagrams/design-classes.png','附图二 设计类与服务职责','服务协调业务流程，Repository 提供共用数据操作，Database 提供事务。'),
        ('docs/diagrams/activity-post-review.png','附图三 帖子发布与审核','草稿与审核分支保持清晰，过期版本不能通过审核。'),
        ('docs/diagrams/sequence-anonymous-chat.png','附图四 匿名私信协作','匿名会话使用独立的成员标识，读取与发送均校验参与者。'),
        ('docs/diagrams/sequence-payment.png','附图五 模拟付款与结算','扣款、流水、托管和订单状态在数据库事务中完成。'),
        ('docs/diagrams/sequence-refund.png','附图六 退款与争议处理','托管退款与已结算售后分别校验资金来源。'),
        ('docs/diagrams/state-order.png','附图七 订单状态','取消、退款与争议均具备明确的允许转换。'),
        ('docs/screenshots/02-market-full.jpg','附图八 二手集市实际界面','示例商品与价格用于课程演示，全部图片在本地保存。'),
        ('docs/screenshots/04-anonymous-chat.jpg','附图九 私信实际界面','普通与匿名会话模式独立，匿名会话持续提示当前身份。'),
        ('docs/screenshots/06-admin-dashboard.jpg','附图十 管理总览实际界面','统计来自 MySQL 数据，显示的是截图时刻的业务状态。')
    ]
    for args in figures:figure(doc,*args)
    settings=doc.settings.element;update=OxmlElement('w:updateFields');update.set(qn('w:val'),'true');settings.append(update)
    for element in (doc.element,doc.styles.element):
        for border in element.xpath('.//w:pBdr'):
            border.getparent().remove(border)
    doc.save(OUT);print(OUT)

if __name__=='__main__':main()
