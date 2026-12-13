"""Use the packaged DOCX rasterizer with an existing Word-exported PDF on Windows."""
import importlib.util
import os
from pathlib import Path

root=Path(__file__).resolve().parent.parent
source=Path(os.environ['DOCUMENT_RENDERER'])
spec=importlib.util.spec_from_file_location('packaged_docx_renderer', source)
renderer=importlib.util.module_from_spec(spec)
spec.loader.exec_module(renderer)
pdf=root/'.runtime/report-word.pdf'
if not pdf.exists(): raise RuntimeError('请先由 Word 导出 .runtime/report-word.pdf')
renderer.convert_to_pdf=lambda *args,**kwargs:(str(pdf),'Windows Word PDF export; LibreOffice not installed')
renderer.rasterize(str(root/'docs/校园墙管理系统V2分析设计报告.docx'),str(root/os.environ.get('REPORT_QA_DIR','.runtime/report-qa-v2')),150,False,True)
print('已使用文档技能的 render_docx.py 栅格化所有页面。')
