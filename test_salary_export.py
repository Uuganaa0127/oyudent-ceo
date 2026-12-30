"""Check the saved employee sheets and filtered monthly totals on a temporary database."""
from io import BytesIO
import unittest
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from salary_excel import X
import test_personal
import test_server


class SalaryExportTests(unittest.TestCase):
    def setUp(self):
        self.app = test_personal.LocalTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()

    def test_two_salary_amounts_and_advance_are_not_added_twice(self):
        app = self.app
        person = app.act('hr.save', code='001', name='=1+1', dept='HR', contract='full',
                         rev=0, mode='monthly', scheduled=160, rate=3000000, overtimeRate=0,
                         taxEnabled=True, taxBase=2500000, mealRate=10000)['id']
        rows = [dict(date=f'2026-01-{d:02}', clockIn='09:00', clockOut='17:30',
                     breakMinutes=30, overtime=0) for d in range(1,19)]
        sheet = app.act('timesheets.submit',person=person,period='2026-01',rev=0,rows=rows)['id']
        app.act('timesheets.approve', id=sheet, rev=1)
        common = dict(period='2026-01',version=0,mode='monthly',hoursPerDay=8,
                      workdays=20,overtime=0,overtimeRate=0,other=0)
        app.act('payroll.save', id=test_server.key(),person=person,timesheetId=sheet,
                rate=3000000,hours=144,bonus=10000,advance=1250000,**common)
        app.act('payroll.save', id=test_server.key(),person='',name='B',dept='HR',rate=2000000,
                paidDays=20,bonus=0,taxMode='none',**common)
        result = app.book()
        self.assertEqual(result.status,200)
        with ZipFile(BytesIO(result.body)) as archive:
            self.assertIsNone(archive.testzip())
            book = ET.fromstring(archive.read('xl/workbook.xml'))
            self.assertEqual(book.find(X+'bookViews')[0].get('activeTab'),'0')
            self.assertEqual(book.find(X+'sheets')[0].get('name'),'Цалингийн нэгтгэл')
            areas = {n.get('localSheetId'):n.text for n in book.iter(X+'definedName')
                     if n.get('name')=='_xlnm.Print_Area'}
            self.assertEqual(areas['0'],"'Цалингийн нэгтгэл'!$B$2:$O$13")
            self.assertEqual(areas['1'],"'=1+1'!$B$2:$I$36,'=1+1'!$B$39:$I$59")
            self.assertEqual(areas['2'],"'B'!$B$2:$I$36")
            summary = ET.fromstring(archive.read('xl/worksheets/sheet1.xml'))
            self.assertEqual(summary.find(X+'autoFilter').get('ref'),'B5:O7')
            self.assertEqual(summary.find(X+'pageSetup').get('orientation'),'landscape')
            self.assertEqual(summary.find('.//'+X+'pane').get('state'),'frozen')
            values = {c.get('r'):c for c in summary.iter(X+'c')}
            self.assertEqual(values['B6'].get('t'),'inlineStr')
            self.assertEqual(values['B6'].findtext(X+'is/'+X+'t'),'=1+1')
            self.assertIsNone(values['B6'].find(X+'f'))
            self.assertIn('гарын үсэг', ''.join(values['O5'].itertext()).casefold())
            for key in ('O6','O7'):
                self.assertFalse(''.join(values[key].itertext()).strip(),key)
            for addr, value in dict(E6=18,F6=0,G6=144,H6=2890000,I6=496750,J6=1250000,
                                    K6=0,L6=1143250,L7=2000000,J8=1250000,L8=3143250).items():
                self.assertEqual(float(values[addr].findtext(X+'v')),value,addr)
            self.assertEqual(values['L6'].findtext(X+'f'),"'=1+1'!I26")
            self.assertEqual(values['L8'].findtext(X+'f'),'SUBTOTAL(109,L6:L7)')
            self.assertEqual(values['H2'].findtext(X+'f'),'L8')
            self.assertEqual(values['H2'].findtext(X+'v'),'3143250')
            self.assertEqual(values['L2'].findtext(X+'f'),'SUBTOTAL(103,B6:B7)')
            self.assertEqual(values['L2'].findtext(X+'v'),'2')
            self.assertEqual(''.join(values['B13'].itertext()),'Баталсан')
            self.assertFalse(''.join(values['G13'].itertext()).strip())
            employee = ET.fromstring(archive.read('xl/worksheets/sheet2.xml'))
            cells = {c.get('r'):c for c in employee.iter(X+'c')}
            self.assertEqual(cells['B3'].get('t'),'inlineStr')
            self.assertEqual(cells['B3'].findtext(X+'is/'+X+'t'),'=1+1')
            self.assertIsNone(cells['B3'].find(X+'f'))
            for addr, value in dict(E6=20,E7=8,E8=160,E9=18,I6=3000000,I7=18750,I8=144,
                                    I9=18,I10=10000,E14=2700000,E15=180000,E17=10000,
                                    E19=2890000,I14=287500,I15=209250,I16=496750,I17=1250000,
                                    I18=0,I19=1746750,E22=2500000,I26=1143250).items():
                self.assertEqual(float(cells[addr].findtext(X+'v')),value,addr)
            self.assert_signatures(employee)
            other = ET.fromstring(archive.read('xl/worksheets/sheet3.xml'))
            self.assertIsNone(other.find(f".//{X}c[@r='E22']/{X}v"))
            self.assertFalse(any(int(row.get('r'))>=41 for row in other.iter(X+'row')))
        with ZipFile(BytesIO(app.book('&employee='+person).body)) as single:
            self.assertNotIn('xl/worksheets/sheet2.xml',single.namelist())
            self.assert_signatures(ET.fromstring(single.read('xl/worksheets/sheet1.xml')))

    def assert_signatures(self, employee):
        cells = {c.get('r'):c for c in employee.iter(X+'c')}
        self.assertEqual(employee.find(X+'pageSetup').get('orientation'),'portrait')
        self.assertEqual(employee.find(X+'pageSetup').get('fitToWidth'),'1')
        self.assertEqual(''.join(cells['D36'].itertext()),''.join(cells['B3'].itertext()))
        for col, label in zip('BDGI', ('Үүрэг','Овог, нэр','Гарын үсэг','Огноо')):
            self.assertEqual(''.join(cells[col+'32'].itertext()).strip().casefold(),label.casefold())
        for row, role in enumerate(('Боловсруулсан','Хянасан','Баталсан','Танилцсан ажилтан'),33):
            self.assertEqual(''.join(cells[f'B{row}'].itertext()).strip(),role)
            for col in 'GI':
                cell = cells[f'{col}{row}']
                self.assertFalse(''.join(cell.itertext()).strip(),f'{role} must be signed and dated by hand')
                self.assertIsNotNone(cell.get('s'))

    def test_navigation_to_quoted_and_reserved_sheet_names(self):
        app = self.app
        for name in ("D'Angelo", 'Цалингийн нэгтгэл', 'Ө'*35):
            app.act('payroll.save',id=test_server.key(),person='',name=name,dept='Lab',
                    period='2026-01',version=0,mode='hourly',rate=10000,hours=12,
                    overtime=0,overtimeRate=0,bonus=0,taxMode='none',other=0)
        with ZipFile(BytesIO(app.book().body)) as archive:
            book = ET.fromstring(archive.read('xl/workbook.xml'))
            names = [s.get('name') for s in book.find(X+'sheets')]
            self.assertEqual(names[0],'Цалингийн нэгтгэл')
            self.assertEqual(len({name.casefold() for name in names}),4)
            summary = ET.fromstring(archive.read('xl/worksheets/sheet1.xml'))
            links = {l.get('ref'):l.get('location') for l in summary.iter(X+'hyperlink')}
            for row, title in enumerate(names[1:],6):
                self.assertLessEqual(len(title.encode('utf-16-le')),62)
                self.assertEqual(links[f'B{row}'].split('!')[0],"'" + title.replace("'","''") + "'")

    def test_rounded_daily_amounts_match_salary_exactly_with_a_branch_day(self):
        app = self.app
        person = app.act('hr.save',code='001',name='A',dept='HR',contract='full',rev=0,
                         mode='monthly',scheduled=24,rate=2500000,overtimeRate=0,
                         taxEnabled=False,mealRate=0)['id']
        rows = [dict(date='2026-01-01',hours=8),dict(date='2026-01-02',otherBranch=True),
                dict(date='2026-01-03',hours=8),dict(date='2026-01-04',hours=8)]
        sheet = app.act('timesheets.submit',person=person,period='2026-01',rev=0,rows=rows)['id']
        app.act('timesheets.approve',id=sheet,rev=1)
        app.act('payroll.save',id=test_server.key(),person=person,timesheetId=sheet,
                period='2026-01',version=0,mode='monthly',workdays=3,hoursPerDay=8,
                rate=2500000,hours=24,overtime=0,overtimeRate=0,bonus=0,other=0)
        with ZipFile(BytesIO(app.book().body)) as archive:
            page = ET.fromstring(archive.read('xl/worksheets/sheet1.xml'))
            cells = {c.get('r'):c for c in page.iter(X+'c')}
            daily = [int(cells['H'+str(n)].findtext(X+'v')) for n in range(41,45)]
            self.assertEqual(daily,[833333,0,833334,833333])
            self.assertEqual(cells['H45'].findtext(X+'f'),'SUM(H41:H44)')
            for key in ('H45','E14','I26'):
                self.assertEqual(int(cells[key].findtext(X+'v')),sum(daily),key)

    def test_client_in_attendance_print_area_as_literal_text(self):
        app = self.app
        person = app.act('hr.save',code='03',name='A',dept='Office',contract='full',rev=0,
                         mode='monthly',scheduled=160,rate=1600000,overtimeRate=0,
                         taxEnabled=False,mealRate=10000)['id']
        rows = [dict(date='2026-01-01',hours=3,client='=1+1',note='Support'),
                dict(date='2026-01-01',hours=5,client='ХХК & Co')]
        sheet = app.act('timesheets.submit',person=person,period='2026-01',rev=0,rows=rows)['id']
        app.act('timesheets.approve',id=sheet,rev=1)
        app.act('payroll.save',id=test_server.key(),person=person,timesheetId=sheet,
                period='2026-01',version=0,mode='monthly',workdays=20,hoursPerDay=8,
                rate=1600000,hours=8,overtime=0,overtimeRate=0,bonus=0,other=0)
        with ZipFile(BytesIO(app.book().body)) as archive:
            book = ET.fromstring(archive.read('xl/workbook.xml'))
            self.assertIn('$B$39:$J$43', book.find(X+'definedNames')[0].text)
            page = ET.fromstring(archive.read('xl/worksheets/sheet1.xml'))
            cells = {c.get('r'):c for c in page.iter(X+'c')}
            self.assert_signatures(page)
            for address, text in [('J40','Харилцагч'), ('J41','=1+1'), ('I41','Support'), ('J42','ХХК & Co')]:
                self.assertEqual(cells[address].findtext(X+'is/'+X+'t'),text)
                self.assertIsNone(cells[address].find(X+'f'))
            for key,value in dict(E9=1,I9=1,I8=8,E15=10000,I26=90000).items():
                self.assertEqual(float(cells[key].findtext(X+'v')),value)

    def test_home_days_pay_regular_hours_and_show_meal_choice(self):
        app = self.app
        person = app.act('hr.save', code='002', name='Employee', dept='HR', contract='full',
                         rev=0, mode='monthly',scheduled=160,rate=2400000,overtimeRate=0,
                         taxEnabled=False,mealRate=10000)['id']
        rows = [dict(date=f'2026-01-{d:02}',clockIn='09:00',clockOut='17:30',
                     breakMinutes=30) for d in range(1,20)]
        rows += [dict(date=f'2026-01-{d}',hours=8,workFromHome=True,
                      includeMeal=(d==20),note='Work from home') for d in (20,21)]
        sheet = app.act('timesheets.submit',person=person,period='2026-01',rev=0,rows=rows)['id']
        app.act('timesheets.approve',id=sheet,rev=1)
        app.act('payroll.save',id=test_server.key(),person=person,timesheetId=sheet,
                period='2026-01',version=0,mode='monthly',hoursPerDay=8,workdays=20,
                rate=2400000,hours=168,overtime=0,overtimeRate=0,bonus=0,other=0)
        with ZipFile(BytesIO(app.book().body)) as archive:
            page = ET.fromstring(archive.read('xl/worksheets/sheet1.xml'))
            cells = {c.get('r'):c for c in page.iter(X+'c')}
            for key, amount in dict(I26=2720000,E9=21,E11=2,I9=20,E15=200000,E27=16,
                                    I11=1,I8=168,E14=2520000).items():
                self.assertEqual(float(cells[key].findtext(X+'v')),amount,key)
            for n, meal in [(60,'Хоолны мөнгөтэй'),(61,'Хоолны мөнгөгүй')]:
                self.assertEqual(cells[f'C{n}'].findtext(X+'is/'+X+'t'),'Гэрээс')
                self.assertIn(meal,cells[f'I{n}'].findtext(X+'is/'+X+'t'))
                for col in 'DE':
                    ref = col+str(n)
                    self.assertTrue(ref not in cells or cells[ref].find(X+'v') is None,ref)
                self.assertEqual(float(cells[f'G{n}'].findtext(X+'v')),8)
                self.assertEqual(float(cells[f'H{n}'].findtext(X+'v')),120000)

    def test_fixed_portion_and_separate_balance_split_net_only(self):
        app = self.app
        for name, rate, fixed in [('A',3000000,755255), ('B',500000,755255), ('C',400000,0)]:
            profile = dict(name=name, code='00'+name, dept='HR', contract='full', mode='monthly',
                           rate=rate, scheduled=160, overtimeRate=0, taxEnabled=name=='A',
                           taxBase=2500000 if name=='A' else 0)
            person = app.act('hr.save', rev=0, secondPayment=fixed, **profile)['id']
            app.act('payroll.save', id=test_server.key(), person=person, period='2026-01',
                    version=0, mode='monthly', rate=rate, hours=160, scheduled=160, overtime=0,
                    overtimeRate=0, bonus=0, other=0, advance=1250000 if name=='A' else 0)
            if name=='A':
                # An HR change must not rewrite this payslip's saved split.
                app.act('hr.save',person=person,rev=1,secondPayment=0,**profile)
        with ZipFile(BytesIO(app.book().body)) as archive:
            def page(index):
                return ET.fromstring(archive.read(f'xl/worksheets/sheet{index}.xml'))

            for i, net, due, separate in [(2,1253250,755255,497995), (3,500000,500000,0)]:
                sheet = page(i)
                cells = {c.get('r'):c for c in sheet.iter(X+'c')}
                self.assertEqual(cells['I26'].findtext(X+'f'),'E19-I19')
                self.assertEqual(int(cells['I26'].findtext(X+'v')),net)
                self.assertEqual(int(cells['I27'].findtext(X+'v')),755255)
                self.assertEqual(int(cells['I28'].findtext(X+'v')),due)
                self.assertEqual(int(cells['I29'].findtext(X+'v')),separate)
                self.assertEqual(cells['I28'].findtext(X+'f'),'MIN(I27,I26)')
                self.assertEqual(cells['I29'].findtext(X+'f'),'I26-I28')
            no_split = page(4)
            self.assertNotIn('Тусад нь олгох үлдэгдэл',''.join(no_split.itertext()))
            for addr in ('I27','I28','I29'):
                self.assertIsNone(no_split.find(f".//{X}c[@r='{addr}']/{X}v"))
            summary = page(1)
            self.assertEqual(summary.find(X+'autoFilter').get('ref'),'B5:O8')
            values = {c.get('r'):c for c in summary.iter(X+'c')}
            for addr, amount in dict(H6=3000000,I6=496750,J6=1250000,
                                     L6=1253250,M6=755255,N6=497995,L7=500000,M7=500000,N7=0,
                                     L8=400000,M8=0,N8=400000,L9=2153250,M9=1255255,N9=897995).items():
                self.assertEqual(int(values[addr].findtext(X+'v')),amount,addr)
            for col in 'LMN':
                self.assertEqual(values[col+'9'].findtext(X+'f'),f'SUBTOTAL(109,{col}6:{col}8)')

    def test_other_branch_days_count_with_no_local_pay_or_meal(self):
        app = self.app
        rows = [dict(date='2026-01-01',otherBranch=True,branchName='=Branch A',hours=0,overtime=0),
                dict(date='2026-01-02',otherBranch=True,note='Training')]
        for name, hours in [('A',0), ('B',8)]:
            person = app.act('hr.save',code='00'+name,name=name,dept='HR',contract='full',
                             rev=0,mode='monthly',scheduled=160,rate=2400000,overtimeRate=0,
                             taxEnabled=not hours,taxBase=2000000 if not hours else 0,mealRate=10000)['id']
            local = [dict(date='2026-01-03',hours=hours)] if hours else []
            sheet = app.act('timesheets.submit',person=person,period='2026-01',rev=0,rows=rows+local)['id']
            app.act('timesheets.approve',id=sheet,rev=1)
            app.act('payroll.save',id=test_server.key(),person=person,timesheetId=sheet,
                    period='2026-01',version=0,mode='monthly',hoursPerDay=8,workdays=20,
                    rate=2400000 if hours else 0,hours=hours,overtime=0,overtimeRate=0,bonus=0,other=0)
        with ZipFile(BytesIO(app.book().body)) as archive:
            page = ET.fromstring(archive.read('xl/worksheets/sheet2.xml'))
            cells = {c.get('r'):c for c in page.iter(X+'c')}
            self.assertEqual(cells['C41'].findtext(X+'is/'+X+'t'),'Өөр салбарт')
            self.assertIn('=Branch A',cells['I41'].findtext(X+'is/'+X+'t'))
            self.assertIsNone(cells['I41'].find(X+'f'))
            self.assertIn('Training',cells['I42'].findtext(X+'is/'+X+'t'))
            for key in ('I8','E14','E15','E19','I16','I19','I26','G41','G42','H41','H42'):
                self.assertEqual(float(cells[key].findtext(X+'v')),0,key)
            for key in ('E9','E10'):
                self.assertEqual(float(cells[key].findtext(X+'v')),2,key)
            self.assertFalse(any('/' in f.text for f in page.iter(X+'f')))
            summary = ET.fromstring(archive.read('xl/worksheets/sheet1.xml'))
            self.assertEqual(summary.find(X+'autoFilter').get('ref'),'B5:O7')
            values = {c.get('r'):c for c in summary.iter(X+'c')}
            for key, amount in dict(E6=2,F6=2,G6=0,H6=0,I6=0,L6=0,E7=3,F7=2,G7=8,H7=130000,L7=130000,F8=4).items():
                self.assertEqual(float(values[key].findtext(X+'v')),amount,key)
            local = ET.fromstring(archive.read('xl/worksheets/sheet3.xml'))
            amounts = {c.get('r'):c.findtext(X+'v') for c in local.iter(X+'c')}
            self.assertEqual(float(amounts['E14']),120000)
            self.assertEqual(float(amounts['E15']),10000)
            self.assertEqual(float(amounts['H43']),120000)
        # Branch totals and split payments must coexist in the same monthly summary.
        slip = next(e for e in app.app.state()['payroll']['entries'] if e['person']==person)
        app.act('payroll.save',id=slip['id'],person=person,timesheetId=sheet,
                period='2026-01',version=slip['version'],mode='monthly',hoursPerDay=8,workdays=20,
                rate=2400000,hours=8,overtime=0,overtimeRate=0,bonus=0,other=0,secondPayment=100000)
        with ZipFile(BytesIO(app.book().body)) as archive:
            summary = ET.fromstring(archive.read('xl/worksheets/sheet1.xml'))
            self.assertEqual(summary.find(X+'autoFilter').get('ref'),'B5:O7')
            values = {c.get('r'):c.findtext(X+'v') for c in summary.iter(X+'c')}
            for key, amount in dict(L8=130000,F8=4,M8=100000,N8=30000).items():
                self.assertEqual(int(values[key]),amount,key)
