"""Local Excel export. No office suite or external service is required at runtime."""
import datetime as dt
import io
import json
from pathlib import Path
import re
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZIP_DEFLATED

import payroll
import server as srv
import timesheets

MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
TEMPLATE = Path(__file__).parent / 'source' / 'salary-styles.xlsx'
MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
PKG = 'http://schemas.openxmlformats.org/package/2006/relationships'
CT = 'http://schemas.openxmlformats.org/package/2006/content-types'
ET.register_namespace('r', REL)
ET.register_namespace('x', MAIN)
X = '{'+MAIN+'}'
COLUMNS = 'ABCDEFGHIJKLMNO'
SECOND_DUE = 'Хоёр дахь удаад олгох дүн'
SEPARATE_DUE = 'Тусад нь олгох үлдэгдэл'


def _xml(root):
    return ET.tostring(root, encoding='utf-8', xml_declaration=True)


def _clean(text):
    return re.sub(r'[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]', '', str(text))[:32767]


def _title(name, used):
    base = re.sub(r'[\\/:?*\[\]]', ' ', _clean(name)).strip(" '") or 'Цалин'
    # Excel limits names to 31 UTF-16 units, including duplicate suffixes.
    for i in range(1, len(used)+3):
        suffix = '' if i == 1 else f' ({i})'
        short = base.encode('utf-16-le')[:2*(31-len(suffix))].decode('utf-16-le','ignore').strip(" '")
        title = (short or 'Цалин')+suffix
        if title.casefold() not in used:
            used.add(title.casefold())
            return title


def _clock(value):
    return (int(value[:2])*60+int(value[3:]))/1440


SUMMARY = 'Цалингийн нэгтгэл'
SLIP_WIDTHS = (2, 15, 14, 10, 17, 14, 12, 16, 22)
TOTAL_WIDTHS = (2, 24, 18, 13, 12, 12, 12, 17, 16, 16, 15, 17, 16, 16, 20)


def _ref(name, address):
    return "'" + name.replace("'", "''") + "'!" + address


def _height(value, width, minimum=23):
    lines = sum(1+len(s)//width for s in str(value).split('\n'))
    return max(minimum, min(405, lines * 15 + 5))


class _Page:
    """Place data and styles independently so varying attendance never shifts pay formulas."""

    def __init__(self, template, widths, summary=False, hidden=()):
        self.styles = {c.findtext(X+'v'): c.get('s') for c in ET.fromstring(template).iter(X+'c')}
        root = self.root = ET.Element(X+'worksheet')
        props = ET.SubElement(root, X+'sheetPr')
        ET.SubElement(props, X+'tabColor', rgb='FF00685F' if summary else 'FF365771')
        ET.SubElement(props, X+'pageSetUpPr', fitToPage='1')
        view = ET.SubElement(ET.SubElement(root, X+'sheetViews'), X+'sheetView',
                             showGridLines='0', zoomScale='85' if summary else '95', workbookViewId='0')
        pane = (dict(xSplit='2', ySplit='5', topLeftCell='C6', activePane='bottomRight') if summary
                else dict(ySplit='3', topLeftCell='A4', activePane='bottomLeft'))
        ET.SubElement(view, X+'pane', state='frozen', **pane)
        ET.SubElement(root, X+'sheetFormatPr', defaultRowHeight='15')
        cols = ET.SubElement(root, X+'cols')
        for i, width in enumerate(widths, 1):
            col = ET.SubElement(cols, X+'col', min=str(i), max=str(i), width=str(width), customWidth='1')
            if COLUMNS[i-1] in hidden:
                col.set('hidden','1')
        self.data = ET.SubElement(root, X+'sheetData')
        self.rows, self.cells = {}, {}
        self.merged = ET.Element(X+'mergeCells')
        self.links = ET.Element(X+'hyperlinks')
        self.height(1, 7)

    def height(self, n, points):
        if n not in self.rows:
            self.rows[n] = ET.Element(X+'row', r=str(n), customHeight='1')
            self.cells[n] = {}
        self.rows[n].set('ht',str(points))

    def put(self, n, span, value=None, style='value', formula=None, target=None):
        # Spans are a single column or their first and last column, inclusive.
        if n not in self.rows:
            self.height(n,22)
        address = span[0]+str(n)
        if len(span)>1:
            ET.SubElement(self.merged, X+'mergeCell', ref=address+':'+span[-1]+str(n))
        if target:
            ET.SubElement(self.links, X+'hyperlink', ref=address, location=target)
        for col in COLUMNS[COLUMNS.index(span[0]):COLUMNS.index(span[-1])+1]:
            if col in self.cells[n]:
                raise ValueError('Overlapping payslip cells at '+col+str(n))
            self.cells[n][col] = ET.Element(X+'c', r=col+str(n), s=self.styles[style])
        c = self.cells[n][span[0]]
        if formula:
            ET.SubElement(c, X+'f').text = formula
        if isinstance(value, str):
            # A leading '=' in an employee name or note is always literal text.
            c.set('t', 'inlineStr')
            ET.SubElement(ET.SubElement(c, X+'is'), X+'t').text = _clean(value)
        elif value is not None:
            ET.SubElement(c, X+'v').text = str(value)

    def section(self, n, left, right=None):
        self.height(n,24)
        self.put(n,'A','x','mark')
        self.put(n,'BE' if right else 'BI',left,'band')
        if right:
            self.put(n,'FI',right,'accent')

    def pair(self, n, right, label, value, fmt='money', formula=None, label_style='label'):
        self.put(n,'FH' if right else 'BD',label,label_style)
        self.put(n,'I' if right else 'E',value,fmt,formula)

    def finish(self, filters=None):
        for n, row in sorted(self.rows.items()):
            row.extend(c for _,c in sorted(self.cells[n].items()))
            self.data.append(row)
        if filters:
            ET.SubElement(self.root, X+'autoFilter', ref=filters)
        if len(self.merged):
            self.merged.set('count',str(len(self.merged)))
            self.root.append(self.merged)
        if len(self.links):
            self.root.append(self.links)
        ET.SubElement(self.root, X+'printOptions', horizontalCentered='1')
        ET.SubElement(self.root, X+'pageMargins', left='0.25',right='0.25',top='0.34',bottom='0.42',
                      header='0.15',footer='0.2')
        ET.SubElement(self.root, X+'pageSetup', paperSize='9', orientation='landscape' if filters else 'portrait',
                      fitToWidth='1',fitToHeight='0')
        footer = ET.SubElement(self.root, X+'headerFooter')
        ET.SubElement(footer, X+'oddFooter').text = '&L&A&R&P / &N'
        return _xml(self.root)


def _signatures(page, start, employee=None):
    """Leave confirmations empty for the people actually reviewing the printed sheet."""
    roles = ['Боловсруулсан', 'Хянасан', 'Баталсан']
    if employee is not None:
        roles.append('Танилцсан ажилтан')
        spans = ('BC','DF','GH','I')
    else:
        spans = ('BC','DF','GI','JK')
    page.height(start,24)
    for span, label in zip(spans,('Үүрэг','Овог, нэр','Гарын үсэг','Огноо')):
        page.put(start,span,label,'paleHead')
    for i, role in enumerate(roles, start+1):
        name = employee if role == 'Танилцсан ажилтан' else None
        page.height(i,_height(name or '',32,35))
        page.put(i,spans[0],role,'signLabel')
        page.put(i,spans[1],name,'sign')
        page.put(i,spans[2],None,'sign')
        page.put(i,spans[3],None,'sign')


def _worked(entry, rows):
    if 'workedDays' in entry:
        return entry['workedDays']
    return len({d['date'] for d in rows}) if rows else entry.get('paidDays')


def _branch_days(entry, rows):
    if 'otherBranchDays' in entry:
        return entry['otherBranchDays']
    return len({r['date'] for r in rows if r.get('otherBranch')})


def _status(page, n, col, entry):
    final = entry['status']=='final'
    page.put(n,col,'Баталсан' if final else 'Ноорог','status' if final else 'draft')


def _has_clients(rows):
    return any(row.get('client') for row in rows)


def _worksheet(template, entry, rows, title=None, summary=False):
    page = _Page(template, SLIP_WIDTHS + ((26,) if _has_clients(rows) else ()))
    monthly = entry['mode']=='monthly'
    daily = entry.get('mealMode')=='daily'
    automatic = entry.get('taxMode')=='auto'
    rate = entry['rate']
    scheduled = entry.get('scheduled')
    worked = _worked(entry, rows)
    branches = _branch_days(entry, rows)
    branch_only = bool(branches and branches == worked)
    home = [r for r in rows if r.get('workFromHome')]
    home_days = len({r['date'] for r in home})
    home_meals = len({r['date'] for r in home if r.get('includeMeal')})
    home_hours = round(sum(r['hours']+r.get('overtime',0) for r in home),2)
    page.height(2,33)
    page.put(2,'BF' if summary else 'BI',f"Цалингийн хуудас   {entry['period']}   (₮)",'title')
    if summary:
        page.put(2,'GI','Нэгтгэл рүү буцах','nav',target=_ref(SUMMARY,'B2'))
    page.height(3,max(_height(entry['name'],32,28),_height(entry.get('company',''),35)))
    page.put(3,'BE',entry['name'],'name')
    page.put(3,'FH',entry.get('company',''),'note')
    _status(page,3,'I',entry)
    for n in (4,12,20,25,30):
        page.height(n,8)

    page.section(5,'Ажлын хуваарь ба ирц','Цалингийн суурь ба хоол')
    page.pair(6,False,'Сарын ажлын өдөр',entry.get('workdays') or None)
    page.pair(7,False,'Өдөрт ажиллах цаг',entry.get('hoursPerDay'),'hours')
    page.pair(8,False,'Сард ажиллах цаг',scheduled if monthly else None,'hours',
              'ROUND(E6*E7,2)' if monthly and entry.get('hoursPerDay') else None)
    page.pair(9,False,'Нийт ажилласан өдөр',worked,'totalMoney',label_style='total')
    page.pair(10,False,'Үүнээс өөр салбарт',branches)
    page.pair(11,False,'Үүнээс гэрээс',home_days if rows else None)
    page.pair(6,True,'Сарын үндсэн цалин',rate if monthly else None)
    hourly = (rate/scheduled if scheduled else 0) if monthly else rate
    page.pair(7,True,'Цагийн хөлс',hourly,'hours','I6/E8' if monthly and scheduled and not branch_only else None)
    page.pair(8,True,'Цалин бодсон үндсэн цаг',entry['hours'],'hours',
              f'G{41+len(rows)}' if rows else None)
    page.pair(9,True,'Хоолны мөнгө бодсон өдөр',entry.get('mealDays') if daily else None)
    page.pair(10,True,'Нэг өдрийн хоолны мөнгө',entry.get('mealRate') if daily else None)
    page.pair(11,True,'Гэрээс ажилласан өдрөөс хоол тооцсон нь',
              home_meals if daily and rows else None)
    page.height(11,32)

    page.section(13,'Цалин, нэмэгдэл (₮)','Суутгал ба урьдчилгаа (₮)')
    # The payroll engine uses hundredths of an hour and half-up rounding.
    regular = ('ROUND(I6*ROUND(I8*100,0)/ROUND(E8*100,0),0)' if monthly and scheduled
               else 'ROUND(I7*ROUND(I8*100,0)/100,0)')
    page.pair(14,False,'Ажилласан цагийн үндсэн цалин',entry['regular'],'money',None if branch_only else regular)
    page.pair(15,False,'Хоолны мөнгө',entry.get('meals',0),'money','I9*I10' if daily else None)
    page.pair(16,False,'Сургалтын нэмэгдэл',entry.get('training',0))
    page.pair(17,False,'Урамшуулал',entry['bonus'])
    additions = entry['gross']-entry['regular']-entry.get('meals',0)-entry.get('training',0)-entry['bonus']
    page.pair(18,False,'Бусад нэмэгдэл',additions)
    page.pair(19,False,'Нийт бодсон цалин',entry['gross'],'totalMoney','SUM(E14:E18)','total')
    page.pair(14,True,'Ажилтны НДШ',entry['insurance'])
    page.pair(15,True,'Суутгах ХХОАТ',entry['tax'],'money',
              'E23-I23' if automatic and 'taxBeforeCredit' in entry and 'taxCredit' in entry else None)
    page.pair(16,True,'Нийт НДШ ба ХХОАТ',entry['insurance']+entry['tax'],'due','SUM(I14:I15)','dueLabel')
    page.pair(17,True,'Олгосон урьдчилгаа',entry.get('advance',0))
    page.pair(18,True,'Бусад суутгал',entry['other'])
    page.pair(19,True,'Нийт суутгал',entry['deductions'],'totalMoney','SUM(I16:I18)','total')
    page.height(19,26)

    if automatic:
        page.section(21,'Татвар, шимтгэлийн задаргаа (₮)')
        basis = 'Татвар тооцох цалин' if entry.get('taxBase') else 'Татвар тооцох суурь'
        page.pair(22,False,basis,entry.get('assessmentBase'))
        page.pair(22,True,'ХХОАТ ногдох орлого',entry.get('taxableIncome'),'money',
                  'E22-I14' if entry.get('assessmentBase') is not None else None)
        page.pair(23,False,'Хөнгөлөлтийн өмнөх ХХОАТ',entry.get('taxBeforeCredit'))
        page.pair(23,True,'ХХОАТ-ын хөнгөлөлт',entry.get('taxCredit'))
        bps = entry.get('employerRateBps')
        rate_text = f' ({bps/100:g}%)' if bps is not None else ''
        page.pair(24,False,'Ажил олгогчийн НДШ'+rate_text,entry.get('employerInsurance'))
        page.put(24,'FI','Ажил олгогчийн НДШ-ийг цалингаас суутгахгүй.','note')
        page.height(24,30)
    else:
        page.put(21,'BI','Татвар, шимтгэл суутгахгүй.' if entry.get('taxMode')=='none'
                 else 'Татвар, шимтгэлийн дүнг гараар оруулсан.','note')
        for n in (22,23,24):
            page.height(n,3)

    page.height(26,30)
    page.put(26,'BE','Сарын эцсийн тооцоо','band')
    page.pair(26,True,'Сарын эцэст нийт олгох (₮)',entry['net'],'net','E19-I19','accent')
    if home:
        page.pair(27,False,'Гэрээс ажилласан цаг',home_hours,'hours')
    elif worked is not None:
        page.pair(27,False,'Энд цалин бодсон өдөр',worked-branches,'money','E9-E10')
    if branches:
        page.put(28,'BE','Өөр салбарын өдрүүдэд энд цалин, хоолны мөнгө бодохгүй.','note')
        page.height(28,34)
    elif entry.get('secondPayment'):
        page.put(28,'BE','Сарын үлдэгдлийг хоёр хувааж олгоно.','note')
        page.height(28,29)
    if rows:
        page.put(29,'BE','Цагийн бүртгэл харах','nav',target=_ref(title or entry['name'],'B39'))
    else:
        page.put(29,'BE','Өдрийн бүртгэл холбоогүй.','note')
    if entry.get('secondPayment'):
        page.pair(27,True,'Хоёр дахь олголтын дээд дүн',entry['secondPayment'])
        page.pair(28,True,SECOND_DUE,entry['secondDue'],'due','MIN(I27,I26)','dueLabel')
        page.pair(29,True,SEPARATE_DUE,entry['separateDue'],'totalMoney','I26-I28','total')
    page.section(31,'Цалингийн тооцоотой танилцсан гарын үсэг')
    _signatures(page,32,entry['name'])
    if rows:
        _attendance(page,entry,rows,title or entry['name'])
    return page.finish()


def _attendance(page,entry,rows,title):
    # Attendance has its own print area. The signed payslip stays on the first page.
    clients = _has_clients(rows)
    page.height(39,_height(entry['name'],30,32))
    page.put(39,'BF',f"Ирц   {entry['period']}   {entry['name']}",'band')
    page.put(39,'GJ' if clients else 'GI','Цалингийн хуудас руу буцах','nav',target=_ref(title,'B2'))
    page.height(40,36)
    labels = ('Огноо','Ажилласан газар','Ирсэн','Явсан','Завсарлага (мин)','Үндсэн цаг','Үндсэн цалин (₮)','Тайлбар')
    for col, label in zip('BCDEFGHI',labels):
        page.put(40,col,label,'paleHead')
    if clients:
        page.put(40,'J','Харилцагч','paleHead')
    hundredths = previous = 0
    monthly = entry['mode']=='monthly' and entry.get('scheduled')
    for n,day in enumerate(rows,41):
        date = dt.date.fromisoformat(day['date'])
        parts = [day.get('note','')]
        if day.get('otherBranch'):
            place = 'Өөр салбарт'
            parts.append(day.get('branchName'))
        elif day.get('workFromHome'):
            place = 'Гэрээс'
            if entry.get('mealMode')=='daily':
                parts.append('Хоолны мөнгөтэй' if day.get('includeMeal') else 'Хоолны мөнгөгүй')
        else:
            place = 'Үндсэн'
        note = '\n'.join(filter(None,parts))
        page.height(n,max(_height(note,17,27),_height(day.get('client',''),21)))
        page.put(n,'B',(date-dt.date(1899,12,30)).days,'date')
        page.put(n,'C',place,'center')
        for col,key in (('D','clockIn'),('E','clockOut')):
            page.put(n,col,_clock(day[key]) if day.get(key) else None,'time')
        page.put(n,'F',day.get('breakMinutes') if day.get('clockIn') else None,'money')
        page.put(n,'G',day['hours'],'hours')
        # Pay the difference between rounded cumulative totals to avoid per-day drift.
        hundredths += round(day['hours']*100)
        cumulative = payroll._share(entry['rate'],hundredths,round(monthly*100) if monthly else 100)
        hours = f'ROUND(SUM(G$41:G{n})*100,0)'
        amount = f'$I$6*{hours}/ROUND($E$8*100,0)' if monthly else f'$I$7*{hours}/100'
        formula = f'ROUND({amount},0)' + (f'-SUM(H$41:H{n-1})' if n>41 else '')
        page.put(n,'H',cumulative-previous,'money',None if day.get('otherBranch') else formula)
        previous = cumulative
        page.put(n,'I',note)
        if clients:
            page.put(n,'J',day.get('client'))
    end = 41+len(rows)
    page.put(end,'BF','Нийт','total')
    page.put(end,'G',entry['hours'],'totalHours',f'ROUND(SUM(G41:G{end-1}),2)')
    page.put(end,'H',entry['regular'],'totalMoney',f'SUM(H41:H{end-1})')
    page.put(end,'I',None,'total')
    if clients:
        page.put(end,'J',None,'total')


def _summary(template, records, names, worked, branch_days):
    split = any(e.get('secondPayment') for e in records)
    hidden = ('' if split else 'MN') + ('' if any(branch_days) else 'F')
    page = _Page(template, TOTAL_WIDTHS, summary=True, hidden=hidden)
    end = len(records)+5
    page.height(2,34)
    page.put(2,'BD',f"Цалингийн нэгтгэл   {records[0]['period']}   (₮)",'title')
    page.put(2,'EG','Нийт олгох (₮)','accent')
    page.put(2,'HI',sum(r['net'] for r in records),'net',f'L{end+1}')
    page.put(2,'JK','Ажилтны тоо','total')
    page.put(2,'L',len(records),'totalMoney',f'SUBTOTAL(103,B6:B{end})')
    page.height(3,25)
    page.put(3,'BG','Ажилтны нэр дээр дарж цалингийн хуудсыг нээнэ.','note')
    page.put(3,'HO','Нийт дүнд харагдаж буй бүх мөр орно. Зөвхөн баталсан цалинг харахын тулд төлөв шүүнэ үү.','note')
    page.height(4,8)
    page.height(5,52)
    labels = ('Ажилтан','Компани','Төлөв','Ажилласан өдөр','Үүнээс өөр салбарт','Үндсэн цаг',
              'Нийт бодсон цалин','НДШ ба ХХОАТ','Олгосон урьдчилгаа','Бусад суутгал',
              'Сарын эцэст нийт олгох','Хоёр дахь олголт','Тусад нь олгох','Гарын үсэг')
    for col,label in zip('BCDEFGHIJKLMNO',labels):
        page.put(5,col,label,'head')
    totals = dict.fromkeys('EFGHIJKLMN',0)
    for n,(entry,name,days,branches) in enumerate(zip(records,names,worked,branch_days),6):
        company = entry.get('company','')
        page.height(n,max(_height(entry['name'],20,33),_height(company,15)))
        page.put(n,'B',entry['name'],'link',target=_ref(name,'B2'))
        page.put(n,'C',company)
        _status(page,n,'D',entry)
        values = (days,branches,entry['hours'],entry['gross'],entry['insurance']+entry['tax'],
                  entry.get('advance',0),entry['other'],entry['net'],entry['secondDue'],entry['separateDue'])
        references = ('E9','E10','I8','E19','I16','I17','I18','I26',
                      'I28' if entry['secondPayment'] else None, 'I29' if entry['secondPayment'] else 'I26')
        for col,value,cell in zip(totals,values,references):
            formula = _ref(name,cell) if cell and value is not None else None
            style = 'hours' if col=='G' else 'totalMoney' if col=='L' else 'money'
            page.put(n,col,value,style,formula)
            totals[col] += value or 0
        page.put(n,'O',None,'sign')
    page.height(end+1,30)
    page.put(end+1,'BD','Нийт','total')
    for col, amount in totals.items():
        page.put(end+1,col,amount,'totalHours' if col=='G' else 'totalMoney',
                 f'SUBTOTAL(109,{col}6:{col}{end})')
    page.put(end+1,'O',None,'total')
    page.height(end+2,10)
    _signatures(page,end+3)
    return page.finish(f'B5:O{end}')


def export(db, period, employee='', status='all'):
    payroll._month({'period':period})
    srv.check(status in ('all','final'), 'Choose all entries or locked entries.')
    if employee:
        employee=srv.uid({'id':employee})
    records=[json.loads(r[0]) for r in db.execute(
        "SELECT data FROM payroll_entries WHERE period=? AND (?='' OR person=?)",
        (period, employee, employee))]
    records=[e for e in records if status=='all' or e['status']=='final']
    srv.check(records,'No matching payroll entries for this month.',404)
    records.sort(key=lambda r:(r.get('company',''),r['dept'],r['name'],r['person']))
    # Allocate safe tab names once, shared by formulas, print areas and navigation.
    summary = len(records)>1
    used = {'history', SUMMARY.casefold()} if summary else {'history'}
    names = [_title(r['name'],used) for r in records]
    worked, branch_days, details = [], [], []
    output=io.BytesIO()
    with ZipFile(TEMPLATE) as layout, ZipFile(output,'w',ZIP_DEFLATED) as out:
        tpl=layout.read('xl/worksheets/sheet1.xml')
        for path in ('xl/styles.xml','xl/theme/theme1.xml','_rels/.rels'):
            out.writestr(path,layout.read(path))
        book=ET.Element(X+'workbook')
        ET.SubElement(ET.SubElement(book,X+'bookViews'),X+'workbookView',activeTab='0')
        sheets=ET.SubElement(book,X+'sheets')
        definitions=ET.SubElement(book,X+'definedNames')
        rels=ET.Element('Relationships',xmlns=PKG)
        content=ET.Element('Types',xmlns=CT)
        ET.SubElement(content,'Default',Extension='rels',ContentType='application/vnd.openxmlformats-package.relationships+xml')
        ET.SubElement(content,'Default',Extension='xml',ContentType='application/xml')
        def part(path,kind):
            ET.SubElement(content,'Override',PartName='/xl/'+path,ContentType='application/vnd.openxmlformats-officedocument.'+kind+'+xml')
        def link(key,name,target):
            ET.SubElement(rels,'Relationship',Id=key,Type=REL+'/'+name,Target=target)
        part('workbook.xml','spreadsheetml.sheet.main')
        for key,path,kind in [('styles','styles.xml','spreadsheetml.styles'),('theme','theme/theme1.xml','theme')]:
            link(key,key,path)
            part(path,kind)
        def add_sheet(idx, name, xml, areas, repeat=None):
            path=f'worksheets/sheet{idx}.xml'
            ref=f'rId{idx}'
            ET.SubElement(sheets,X+'sheet',name=name,sheetId=str(idx),attrib={'{'+REL+'}id':ref})
            part(path,'spreadsheetml.worksheet')
            link(ref,'worksheet',path)
            out.writestr('xl/'+path,xml)
            area = ET.SubElement(definitions,X+'definedName',name='_xlnm.Print_Area',localSheetId=str(idx-1))
            area.text = ','.join(_ref(name,a) for a in areas)
            if repeat:
                ET.SubElement(definitions,X+'definedName',name='_xlnm.Print_Titles',
                              localSheetId=str(idx-1)).text = _ref(name,repeat)
        for entry in records:
            # Derive the split from the saved payslip, never today's HR defaults.
            payroll._set_split(entry)
            rows=[]
            if entry.get('timesheetId'):
                sheet=timesheets.get_approved(db,entry['timesheetId'])
                srv.check((sheet['rev'],sheet['person'],sheet['period'],sheet['hours'],sheet['overtime'])==
                          (entry['timesheetRev'],entry['person'],period,entry['hours'],entry['overtime']),
                          'The linked timesheet differs from the approved payroll record.',409)
                rows=sheet['rows']
            worked.append(_worked(entry,rows))
            branch_days.append(_branch_days(entry,rows))
            details.append(rows)
        if summary:
            add_sheet(1,SUMMARY,_summary(tpl,records,names,worked,branch_days),
                      [f'$B$2:$O${len(records)+11}'],'$2:$5')
        for idx,(entry,name,rows) in enumerate(zip(records,names,details),1+int(summary)):
            areas = ['$B$2:$I$36']
            if rows:
                last = 'J' if _has_clients(rows) else 'I'
                areas.append(f'$B$39:${last}${41+len(rows)}')
            add_sheet(idx,name,_worksheet(tpl,entry,rows,name,summary),areas)
        ET.SubElement(book,X+'calcPr',calcMode='auto',fullCalcOnLoad='1')
        out.writestr('xl/workbook.xml',_xml(book))
        out.writestr('xl/_rels/workbook.xml.rels',_xml(rels))
        out.writestr('[Content_Types].xml',_xml(content))
    return output.getvalue()

