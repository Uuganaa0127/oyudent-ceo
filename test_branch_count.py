"""Monthly branch totals must never add local pay, hours or invented dates."""
from io import BytesIO
import unittest
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import salary_excel
import server
import test_attendance_pay
import test_exchange
import test_server
import test_timesheets


class BranchCountTests(unittest.TestCase):
    def setUp(self):
        self.case = test_attendance_pay.AttendancePayTests()
        self.addCleanup(self.case.doCleanups)
        self.case.setUp()

    def test_mixed_count_dated_and_remote_days_keep_pay_and_meals_separate(self):
        c = self.case
        row = dict(c.item(days=17), otherBranchDays=3)
        row['rows'].append(dict(date='2026-01-18', otherBranch=True))
        row['rows'].append(dict(date='2026-01-19', workFromHome=True, hours=8, includeMeal=False))
        entry = c.preview(row)[0]['entry']
        self.assertEqual((entry['workedDays'], entry['otherBranchDays'], entry['mealDays']), (21, 3, 17))
        self.assertEqual((entry['hours'], entry['regular'], entry['meals']), (144, 2_700_000, 170_000))
        self.assertEqual((entry['employeeWithheld'], entry['net']), (496_750, 2_373_250))
        c.save(dict(row, otherBranchDays=4), expected=409)
        saved = c.save(row)[0]['entry']
        sheet = c.act('timesheets.history', id=saved['timesheetId'])['versions'][0]
        self.assertEqual((sheet['days'], sheet['otherBranchDays'], len(sheet['rows'])), (21, 3, 19))
        c.act('payroll.save', **dict(saved, workedDays=22, otherBranchDays=6))
        updated, = c.app.state(c.owner)['payroll']['entries']
        self.assertEqual((updated['workedDays'], updated['otherBranchDays']), (21, 3))

    def test_count_only_and_excel_with_no_dated_rows(self):
        c = self.case
        a = dict(c.item(days=0), otherBranchDays=20)
        b = dict(c.item(c.profile('B', taxEnabled=False), days=16), otherBranchDays=4)
        c.preview(a, b)
        first, second = (it['entry'] for it in c.save(a, b))
        self.assertEqual((first['workedDays'], first['otherBranchDays'], first['taxMode']), (20, 20, 'none'))
        for k in ('hours', 'mealDays', 'meals', 'tax', 'insurance', 'gross', 'net'):
            self.assertEqual(first[k], 0, k)
        self.assertEqual((second['workedDays'], second['otherBranchDays'], second['hours']), (20, 4, 128))
        self.assertEqual(c.act('timesheets.history', id=first['timesheetId'])['versions'][0]['rows'], [])
        with server.database(c.app.srv.db_file) as db:
            report = salary_excel.export(db, c.plan['period'])
        with ZipFile(BytesIO(report)) as book:
            def cells(n):
                page = ET.fromstring(book.read(f'xl/worksheets/sheet{n}.xml'))
                return {cell.get('r'): cell for cell in page.iter(salary_excel.X+'c')}
            totals, first_sheet = cells(1), cells(2)
            v = salary_excel.X + 'v'
            self.assertNotIn('B41', first_sheet, 'A count alone must never create an attendance record')
            for address, expected in dict(E9=20, E10=20, I8=0, E14=0, E15=0, E19=0, I26=0).items():
                self.assertEqual(float(first_sheet[address].findtext(v)), expected, address)
            for address, expected in dict(E6=20, E7=20, G6=0, G7=128, F6=20, F7=4, F8=24).items():
                self.assertEqual(float(totals[address].findtext(v)), expected, address)
            self.assertEqual(totals['F8'].findtext(salary_excel.X+'f'), 'SUBTOTAL(109,F6:F7)')

    def test_validation_includes_dated_days_and_month_length(self):
        c = self.case
        row = dict(person=c.person, period='2026-02', rev=0, rows=[
            dict(date='2026-02-01', hours=8), dict(date='2026-02-02', otherBranch=True)])
        for invalid in (0, -1, True, 1.5, '2', 28):
            with self.subTest(invalid=invalid):
                c.act('timesheets.preview', 400, **row, otherBranchDays=invalid)
        result = c.act('timesheets.preview', **row, otherBranchDays=27)
        self.assertEqual((result['days'], result['mealDays'], result['hours']), (28, 1, 8))
        c.act('timesheets.preview', 400, **dict(row, rows=[]), otherBranchDays=0)

    def test_csv_monthly_count_and_daily_flags_roundtrip(self):
        c = self.case
        request = dict(person=c.person, period='2026-01', rev=0)
        def preview(text, expected=200, count=0):
            return c.act('timesheets.preview', expected, file=test_timesheets.upload(text),
                         otherBranchDays=count, **request)
        simple = preview('otherBranchDays\n15')
        self.assertEqual((simple['days'], simple['hours'], simple['rows']), (15, 0, []))
        header = 'date,hours,overtime,note,budgetId,otherBranch,branchName,otherBranchDays\n'
        empty = preview(header+',,,,,,,15')
        self.assertEqual(simple, empty)
        data = header+'2026-01-01,8,0,,,,,4\n2026-01-02,0,0,,,1,Branch A,'
        mixed = preview(data)
        self.assertEqual((mixed['days'], mixed['otherBranchDays'], mixed['hours']), (5, 4, 8))
        self.assertTrue(mixed['rows'][1]['otherBranch'])
        dated = preview('date,hours,otherBranch\n2026-01-02,,1')
        self.assertEqual((dated['days'], dated['otherBranchDays'], dated['hours']), (1, 1, 0))
        preview(data, 400, 2)
        preview('otherBranchDays\n2\n2', 400)
        preview('otherBranchDays\n1.5', 400)

    def test_approved_sheet_reuse_requires_matching_count(self):
        c = self.case
        row = dict(c.item(days=16), otherBranchDays=4)
        ref = c.act('timesheets.submit', period=c.plan['period'], rev=0, **row)
        c.act('timesheets.approve', **ref)
        self.assertIn('error', c.preview(dict(row, otherBranchDays=3))[0])
        self.assertTrue(c.preview(row)[0]['existingSheet'])
        self.assertEqual(c.save(row)[0]['entry']['timesheetId'], ref['id'])

    def test_manual_paid_days_do_not_pay_branch_days(self):
        c = self.case
        pay = dict(c.plan, id=test_server.key(), person=c.person, version=0, mode='monthly',
                   rate=3_000_000, overtime=0, overtimeRate=0, bonus=0, other=0,
                   paidDays=16, otherBranchDays=4)
        c.act('payroll.save', 400, **dict(pay, otherBranchDays=16))
        c.act('payroll.save', **pay)
        result, = c.app.state(c.owner)['payroll']['entries']
        self.assertEqual((result['workedDays'], result['hours'], result['mealDays']), (20, 128, 16))
        self.assertEqual((result['regular'], result['meals']), (2_400_000, 160_000))
        c.act('payroll.save', **dict(pay, version=1, paidDays=0, otherBranchDays=20))
        result, = c.app.state(c.owner)['payroll']['entries']
        self.assertEqual((result['workedDays'], result['hours'], result['net']), (20, 0, 0))


class BranchExchangeTests(unittest.TestCase):
    def test_manager_submits_a_count_without_rows(self):
        pair = test_exchange.ExchangeTests()
        self.addCleanup(pair.doCleanups)
        pair.setUp()
        pair.start()
        ref = pair.m('timesheets.submit', person=pair.sid, period='2026-01', rev=0,
                     rows=[], otherBranchDays=18)
        packet = pair.export()
        review = pair.tx('preview', packet)['review']
        pair.tx('apply', packet, review=review, selected=['hours:' + ref['id']])
        v, = pair.ceo_act('timesheets.history', id=ref['id'])['versions']
        self.assertEqual((v['days'], v['otherBranchDays'], v['hours'], v['rows']), (18, 18, 0, []))

