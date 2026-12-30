"""Regression coverage for the local launcher and employee salary workbook."""
import contextlib
import io
from pathlib import Path
import tempfile
import unittest
from unittest import mock
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import salary_excel
import server
import test_server as fixtures


class LocalTests(unittest.TestCase):
    def setUp(self):
        self.app = fixtures.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.normal = self.app.srv.db_file
        self.folder = Path(self.app.directory.name)/'personal'
        self.app.srv.lan=False
        self.app.srv.lan_url=''
        self.app.srv.personal=True
        self.app.srv.db_file=server.initialize(self.folder,personal=True)

    def act(self,action,**kw):
        return self.app.act('',action,**kw).body

    def test_mode_and_restart(self):
        state=self.app.state()
        self.assertTrue(state['personal'] and state['user']['admin'])
        self.assertFalse(state['demo'] or state['setup'] or state['hr']['records'])
        self.assertEqual(self.app.send(remote=True).status,403)
        self.assertEqual(self.app.send(host='unrelated.test:8732').status,403)
        self.assertEqual(self.app.send({'action':'invite'},origin='https://elsewhere.test').status,403)
        for action in ('login','setup','logout','hr.invite','invite','join'):
            self.app.act('',action,403)
        self.act('submit',id=fixtures.key(),plan=fixtures.sample())
        self.app.srv.db_file = server.initialize(self.folder,personal=True)
        recreated=self.app.state()
        self.assertEqual(recreated['user'],state['user'])
        self.assertEqual(len(recreated['requests']),1)
        with self.assertRaises(ValueError):
            server.initialize(self.normal.parent,personal=True)
        with self.assertRaises(ValueError):
            server.initialize(self.folder)
        self.app.srv.db_file=self.normal
        self.assertEqual(self.app.send().status,403)

    def test_open_twice(self):
        self.app.srv.default_personal=True
        marker=self.app.send(path='/').headers['X-Oyudent-Workspace']
        with mock.patch('http.client.HTTPConnection') as http_client, \
                mock.patch('webbrowser.open',return_value=True) as launch:
            response=http_client.return_value.getresponse.return_value.__enter__.return_value
            response.status=200
            response.getheader.return_value=None
            self.assertFalse(server.reopen_local(8735))
            launch.assert_not_called()
            response.getheader.return_value=marker
            self.assertTrue(server.reopen_local(8735))
            launch.assert_called_once_with("http://127.0.0.1:8735/")

    def test_live_upgrade_uses_existing_workspace_on_loopback(self):
        import versions
        from contextlib import ExitStack
        for releases, expected_port in (([None],8736), ([versions.VERSION],8736), (["legacy",None],8737),
                                        (["legacy","2.6.2",None],8738), (["legacy","2.6.2","2.6.3",None],8739), (["legacy",versions.VERSION],8737),
                                        (["legacy","2.6.2","2.6.3","2.6.4"],8740), (["unrecognized"],8736), (["9.0.0"],8736)):
            with self.subTest(releases=releases), ExitStack() as stack:
                stack.enter_context(mock.patch.object(server.sys, "argv", ["server.py","--open","--live"]))
                stack.enter_context(mock.patch.object(server.os, "umask"))
                stack.enter_context(mock.patch("threading.Thread"))
                stack.enter_context(contextlib.redirect_stdout(io.StringIO()))
                init=stack.enter_context(mock.patch.object(server, "initialize"))
                stack.enter_context(mock.patch.object(server, "local_release", side_effect=releases))
                http=stack.enter_context(mock.patch.object(server, "ThreadingHTTPServer"))
                server.main()
                http.assert_called_once_with(("127.0.0.1",expected_port),server.Handler)
                init.assert_called_once_with("~/.oyudent-ceo-live",personal=True)

    def test_host_only(self):
        with mock.patch.object(server.sys,'argv',['server.py','--personal']), \
                mock.patch.object(server.os,'umask'), mock.patch.object(server,'initialize') as init, \
                mock.patch.object(server,'ThreadingHTTPServer') as http, \
                contextlib.redirect_stdout(io.StringIO()),contextlib.redirect_stderr(io.StringIO()):
            server.main()
            http.assert_called_once_with(('127.0.0.1',8735),server.Handler)
            init.assert_called_once_with('~/.oyudent-ceo-local',personal=True)
            for flag in ('--demo','--manager','--lan','--survey-lan'):
                server.sys.argv=['server.py','--personal',flag]
                with self.assertRaises(SystemExit):
                    server.main()

    def test_live_workspace_is_persistent_and_separate(self):
        with mock.patch.object(server.sys, "argv", ["server.py", "--live"]), \
                mock.patch.object(server.os, "umask"), mock.patch.object(server, "initialize") as init, \
                mock.patch.object(server, "ThreadingHTTPServer") as http, \
                contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            server.main()
            http.assert_called_once_with(("127.0.0.1",8736),server.Handler)
            init.assert_called_once_with("~/.oyudent-ceo-live",personal=True)
            for flags in [["--demo"], ["--personal"], ["--manager"], ["--survey-lan"], ["--lan"], ["--data-dir","folder"]]:
                server.sys.argv=["server.py","--live",*flags]
                with self.assertRaises(SystemExit):
                    server.main()
        self.app.srv.default_personal = self.app.srv.live = True
        self.assertEqual(self.app.send(path="/").headers["X-Oyudent-Workspace"],"local-live")
        state = self.app.state()
        self.assertTrue(state["live"] and state["personal"])
        self.assertFalse(state["demo"])
        for collection in (state["hr"]["records"],state["payroll"]["entries"],state["monthly"]["items"],
                           state["requests"],state["workflow"]["projects"],state["bank"]["items"]):
            self.assertEqual(collection, [])

    def wages(self, name='Test A',code='0002',locked=True):
        worker=self.act('hr.save',code=code,company='Example',name=name,dept='Training',mode='monthly',
                        rate=2400000,scheduled=160,overtimeRate=20000,rev=0,contract='full')['id']
        submit=self.act('timesheets.submit',person=worker,period='2026-01',rev=0,rows=[
            dict(date='2026-01-03',clockIn='09:00',clockOut='17:30',breakMinutes=30,overtime=1,note='=Test'),
            dict(date='2026-01-05',hours=8)])
        self.act('timesheets.approve',id=submit['id'],rev=1)
        body=dict(id=fixtures.key(),person=worker,version=0,period='2026-01',mode='monthly',
                  rate=2400000,hours=15,scheduled=160,workdays=20,overtime=1,overtimeRate=20000,
                  bonus=3000,insurance=1000,tax=2000,other=500,advance=1500,
                  cleaning=1000,delivery=2000,training=3000,meals=4000,timesheetId=submit['id'])
        self.act('payroll.save',**body)
        if locked:
            self.act('payroll.finalize',id=body['id'],version=1)
        return body

    def book(self,query=''):
        return self.app.send(path='/api/payroll.xlsx?period=2026-01'+query)

    def test_export_and_reopen(self):
        first=self.wages('Test/a')
        self.wages('Test:a','0003',False)
        self.app.srv.db_file=server.initialize(self.folder,personal=True)
        entry=self.app.state()['payroll']['entries'][0]
        self.assertEqual((entry['regular'],entry['gross'],entry['net']),(225000,258000,253000))
        self.assertEqual(entry['company'],'Example')
        result=self.book()
        self.assertEqual(result.headers['Content-Type'],salary_excel.MIME)
        self.assertIn('Tsalin 2026.01.xlsx',result.headers['Content-Disposition'])
        ns=salary_excel.X
        with ZipFile(io.BytesIO(result.body)) as f:
            self.assertIsNone(f.testzip())
            sheets=ET.fromstring(f.read('xl/workbook.xml')).find(ns+'sheets')
            self.assertEqual([s.get('name') for s in sheets],['Цалингийн нэгтгэл','Test a','Test a (2)'])
            summary=ET.fromstring(f.read('xl/worksheets/sheet1.xml'))
            links={l.get('ref'):l.get('location') for l in summary.iter(ns+'hyperlink')}
            for ref, title in [('B6','Test a'),('B7','Test a (2)')]:
                self.assertEqual(links[ref].split('!')[0], f"'{title}'")
            root=ET.fromstring(f.read('xl/worksheets/sheet2.xml'))
            self.assertIn("'Цалингийн нэгтгэл'!B2",[link.get('location') for link in root.iter(ns+'hyperlink')])
            cells={c.get('r'):c for c in root.iter(ns+'c')}
            for address,amount in dict(E14=225000,E15=4000,E16=3000,E17=3000,E18=23000,E19=258000,
                                       I14=1000,I15=2000,I17=1500,I18=500,I19=5000,I26=253000,
                                       F41=30,G41=7,H41=105000,G42=8,H42=120000).items():
                self.assertEqual(float(cells[address].findtext(ns+'v')),amount,address)
            self.assertEqual(cells['I41'].get('t'),'inlineStr')
            self.assertIn('=Test',cells['I41'].findtext(ns+'is/'+ns+'t'))
            self.assertIsNone(cells['I41'].find(ns+'f'))
            self.assertAlmostEqual(float(cells['D41'].findtext(ns+'v'))*24,9)
            self.assertAlmostEqual(float(cells['E41'].findtext(ns+'v'))*24,17.5)
            for page in (summary,root):
                labels = [text.strip().casefold() for text in page.itertext()]
                for label in ('AC-No','Department','Хэлтэс','Код','Өдөр','Хүргэлт','Цэвэрлэгээ',
                              'Илүү цаг','Илүү цагийн тариф','Нийт илүү цагийн цалин'):
                    self.assertNotIn(label.casefold(),labels)
                for word in ('AC-No','Department','Training','Хүргэлт','Цэвэрлэгээ','Илүү цаг'):
                    self.assertFalse(any(word.casefold() in label for label in labels),word)
            self.assertNotIn('0002', [x.text for x in root.iter(ns+'t')])
        for query in ('&status=final','&employee='+first['person']):
            with ZipFile(io.BytesIO(self.book(query).body)) as f:
                self.assertNotIn('xl/worksheets/sheet2.xml',f.namelist())
                single=ET.fromstring(f.read('xl/worksheets/sheet1.xml'))
                self.assertIn('Test/a',list(single.itertext()))
                self.assertNotIn('Test:a',list(single.itertext()))
                for link in single.iter(ns+'hyperlink'):
                    location = link.get('location')
                    self.assertIsNotNone(location)
                    if '!' in location:
                        self.assertEqual(location.split('!')[0], "'Test a'")

    def test_export_scope_and_month(self):
        self.assertEqual(self.book().status,404)
        self.assertEqual(self.app.send(path='/api/payroll.xlsx?period=2026-13').status,400)
        self.assertEqual(self.app.send(path='/api/payroll.xlsx?period=2026-01',remote=True).status,403)
        self.app.srv.personal=False
        self.app.srv.db_file=self.normal
        owner=self.app.owner()
        member=self.app.staff(owner)
        self.assertEqual(self.book().status,401)
        self.assertEqual(self.app.send(path='/api/payroll.xlsx?period=2026-01',cookie=member).status,403)

    def test_export_rejects_stale_approved_attendance(self):
        item = self.wages()
        previous = self.act('timesheets.history',id=item['timesheetId'])['versions'][0]
        with mock.patch('timesheets.get_approved', return_value=dict(previous,rev=previous['rev']+1)):
            self.assertEqual(self.book().status,409)
        self.assertEqual(self.book().status,200)

    def test_salary_breakdown_uses_saved_values_without_changing_net(self):
        ns = salary_excel.X
        with ZipFile(salary_excel.TEMPLATE) as layout:
            template = layout.read('xl/worksheets/sheet1.xml')

        def cells(entry):
            sheet = ET.fromstring(salary_excel._worksheet(template,entry,[]))
            merges = sheet.find(ns+'mergeCells')
            self.assertEqual(int(merges.get('count')),len(merges))
            return {c.get('r'):c for c in sheet.iter(ns+'c')}

        base = dict(name='Fixture',dept='Test',period='2026-09',status='draft',mode='monthly',
                    rate=2100000,scheduled=160,hours=160,regular=2100000,bonus=0,
                    overtime=0,overtimeRate=0,overtimePay=0,meals=144000,gross=2244000,
                    advance=500000,other=21000,tax=163000,insurance=230000,deductions=914000,net=1330000)
        legacy = cells(base)
        automatic = cells(dict(base,taxMode='auto',mealMode='daily',mealDays=18,mealRate=8000,
                               assessmentBase=2000000,taxableIncome=1770000,taxBeforeCredit=177000,
                               taxCredit=14000,employerInsurance=250000,employerRateBps=1250))
        for key in ('E14','E15','E16','E17','E18','E19','I14','I15','I16','I17','I18','I19','I26'):
            self.assertEqual(automatic[key].findtext(ns+'v'),legacy[key].findtext(ns+'v'),key)
        for key,amount in dict(I9=18,I10=8000,E15=144000,E22=2000000,I14=230000,I22=1770000,
                               E23=177000,I23=14000,I15=163000,E24=250000,I16=393000,
                               E19=2244000,I19=914000,I26=1330000).items():
            self.assertEqual(automatic[key].findtext(ns+'v'),str(amount),key)
        self.assertIn('12.5%',automatic['B24'].findtext(ns+'is/'+ns+'t'))
        for key,formula in dict(E19='SUM(E14:E18)',I16='SUM(I14:I15)',I19='SUM(I16:I18)',I26='E19-I19').items():
            self.assertEqual(automatic[key].findtext(ns+'f'),formula,key)
        for mode,withheld in [('manual',393000),('none',0)]:
            entry = dict(base,taxMode=mode,mealMode='manual')
            if mode == 'none':
                entry.update(tax=0,insurance=0,deductions=521000,net=1723000)
            sheet = cells(entry)
            self.assertEqual(sheet['I16'].findtext(ns+'v'),str(withheld))
            self.assertEqual(sheet['I26'].findtext(ns+'v'),str(entry['net']))
            for key in ('E22','I22','E23','I23','E24'):
                self.assertTrue(key not in sheet or sheet[key].find(ns+'v') is None,key)
                self.assertTrue(key not in legacy or legacy[key].find(ns+'v') is None,key)

    def test_untimed_hourly_salary_and_validation(self):
        body=dict(id=fixtures.key(),person='',name='Test',dept='Training',period='2026-01',version=0,
                  mode='hourly',rate=15000,hours=10.5,overtime=0,overtimeRate=0,bonus=0,tax=0,insurance=0,other=0)
        for bad in (dict(advance=160000),dict(workdays=32),dict(meals=-1),dict(training=0.1)):
            self.app.act('','payroll.save',400,**body,**bad)
        self.act('payroll.save',**body)
        with ZipFile(io.BytesIO(self.book().body)) as f:
            root=ET.fromstring(f.read('xl/worksheets/sheet1.xml'))
            cells={c.get('r'):c for c in root.iter(salary_excel.X+'c')}
            ns = salary_excel.X
            self.assertEqual(cells['I26'].findtext(ns+'v'),'157500')
            self.assertEqual(float(cells['I8'].findtext(ns+'v')),10.5)
            self.assertEqual(float(cells['I7'].findtext(ns+'v')),15000)
            for key in ('E6','E8','I6','B41','D41','E41'):
                self.assertTrue(key not in cells or cells[key].find(ns+'v') is None,key)
