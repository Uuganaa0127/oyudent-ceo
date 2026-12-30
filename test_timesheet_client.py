"""Client labels stay on their own work entries, including reviewed revisions."""
import base64
import unittest

import test_attendance_pay
import test_exchange
import test_server
import test_sheetread
import test_time_requests
import test_timesheets


class TimesheetClientTests(unittest.TestCase):
    def fixture(self, cls=test_timesheets.TimesheetTests):
        c = cls()
        self.addCleanup(c.doCleanups)
        c.setUp()
        return c

    def test_import_csv_xlsx_and_missing_client_on_legacy_rows(self):
        c = self.fixture()
        self.assertTrue(c.app.state(c.staff)['timesheets']['clientField'])
        csv = test_timesheets.upload(
            'date,hours,overtime,note,budgetId,client,otherBranch,branchName\n'
            '2028-02-01,3,0,Visit,,"First, LLC",,\n'
            '2028-02-01,5,0,Follow up,,Second,,\n'
            '2028-02-02,0,0,,,Third,1,West\n'
            '2028-02-03,8,0,,, ,,')
        data = c.post('preview', file=csv, **c.params)
        self.assertEqual((data['days'], data['mealDays'], data['hours']), (3, 2, 16))
        self.assertEqual([r.get('client') for r in data['rows']], ['First, LLC', 'Second', 'Third', None])
        sheet = c.post('submit', rows=data['rows'], **c.params)
        c.post('approve', user=c.ceo, **sheet)
        for v in c.post('history', id=sheet['id'])['versions']:
            self.assertEqual(v['rows'], data['rows'])
        xml = """<worksheet><sheetData>
            <row r="1"><c r="A1" t="s"><v>0</v></c>
             <c r="B1" t="inlineStr"><is><t>Харилцагч</t></is></c><c r="C1" t="s"><v>1</v></c></row>
            <row r="2"><c r="A2" t="d"><v>2028-03-01</v></c>
             <c r="B2" t="inlineStr"><is><t>Нар ХХК</t></is></c><c r="C2"><v>6</v></c></row>
            </sheetData></worksheet>"""
        book = test_sheetread.workbook(extra={'xl/worksheets/sheet3.xml': xml})
        upload = dict(name='clients.xlsx', data=base64.b64encode(book).decode('ascii'))
        result = c.post('preview', file=upload, **dict(c.params, period='2028-03'))
        self.assertEqual(result['rows'][0]['client'], 'Нар ХХК')

    def test_per_client_work_with_day_limits_and_unchanged_budget_rules(self):
        c = self.fixture()
        key = test_server.key()
        c.app.act(c.staff, 'submit', id=key, plan=test_server.sample())
        c.app.act(c.ceo, 'decide', id=key, status='approved', approved=100000)
        first = dict(date='2028-02-01', budgetId=key, clockIn='08:00', clockOut='12:00',
                     breakMinutes=0, client='  South Office  ')
        second = dict(first, clockIn='12:00', clockOut='16:00', client='North')
        info = c.post('preview', rows=[first, second], **c.params)
        self.assertEqual((info['days'], info['mealDays'], info['hours']), (1, 1, 8))
        self.assertEqual([r['client'] for r in info['rows']], ['South Office', 'North'])
        for bad in [dict(second, client='sOUTH   Office'), dict(second, clockIn='11:59'),
                    dict(date=first['date'], client='North', hours=21),
                    dict(date=first['date'], client='North', otherBranch=True)]:
            with self.subTest(second=bad):
                c.post('preview', 400, rows=[first, bad], **c.params)
        for label in [None, False, 655, ['North'], 'A\nB', 'A'*121]:
            error = c.post('submit', 400, rows=[dict(first, client=label)], **c.params)
            self.assertIn('Row 1', error['error'])
        home = dict(date='2028-02-02', hours=4, workFromHome=True, includeMeal=False, client='Нар')
        rows = c.post('preview', rows=[home, dict(home, client='Сар')], **c.params)
        self.assertEqual((rows['days'], rows['mealDays'], rows['hours']), (1, 0, 8))

    def test_client_only_request_requires_approval_without_changing_pay(self):
        c = self.fixture(test_time_requests.TimeRequestsTests)
        pay = c.pay()
        other = c.app.staff(c.owner, 'second@example.test')
        fields = dict(rev=2, otherBranchDays=0, reason='Correct client')
        c.propose(status=400, rows=[dict(r, client='') for r in c.rows], **fields)
        proposed = [dict(c.rows[0], client='East office'), *c.rows[1:]]
        ref = c.propose(rows=proposed, **fields)['id']
        c.act(other, 'detail', 404, id=ref)
        c.app.act(other, 'timesheets.history', 404, id=c.sheet)
        self.assertNotIn('East office', str(c.app.state(other)))
        for actor in [c.owner, c.worker]:
            review = c.detail(ref, actor)
            self.assertNotIn('client', review['original']['rows'][0])
            self.assertEqual(review['proposed']['rows'][0]['client'], 'East office')
        self.assertNotIn('client', c.hours()[0]['rows'][0])
        self.assertEqual(c.payslip(), pay)
        c.approve(ref)
        self.assertEqual(c.hours()[0]['rows'][0]['client'], 'East office')
        self.assertEqual(c.payslip()['timesheetRev'], 3)
        for field in ('hours', 'gross', 'meals', 'deductions', 'advance', 'net', 'secondDue', 'separateDue'):
            self.assertEqual(c.payslip()[field], pay[field], field)
        remove = c.propose(rev=3, rows=c.rows, reason='Remove client', otherBranchDays=0)['id']
        c.approve(remove)
        self.assertNotIn('client', c.hours()[0]['rows'][0])
        self.assertEqual(c.hours()[1]['rows'][0]['client'], 'East office')

    def test_attendance_review_binds_client_and_preserves_approved_labels(self):
        c = self.fixture(test_attendance_pay.AttendancePayTests)
        item = c.item()
        item['rows'][0]['client'] = 'East'
        c.preview(item)
        item['rows'][0]['client'] = 'South'
        c.save(item, expected=409)
        ref = c.act('timesheets.submit', person=c.person, period=c.plan['period'], rows=item['rows'], rev=0)
        c.act('timesheets.approve', **ref)
        item['rows'][0]['client'] = 'West'
        self.assertIn('error', c.preview(item)[0])
        # A clock import with no labels can still reuse the approved timesheet.
        item['rows'][0].pop('client')
        self.assertTrue(c.preview(item)[0]['existingSheet'])
        c.save(item)
        saved = c.act('timesheets.history', id=ref['id'])['versions'][0]
        self.assertEqual(saved['rows'][0]['client'], 'South')

    def test_manager_roundtrip_keeps_clients_on_separate_rows(self):
        c = self.fixture(test_exchange.ExchangeTests)
        ref = c.ceo_act('timesheets.submit', person=c.sid, period='2026-01', rev=0,
                        rows=[dict(date='2026-01-02', hours=4, client='First')])
        c.ceo_act('timesheets.return', reason='Add the other visit', **ref)
        c.start()
        original, = c.m('timesheets.history', id=ref['id'])['versions']
        self.assertEqual(original['rows'][0]['client'], 'First')
        c.m('timesheets.submit', person=c.sid, period='2026-01', rev=2,
            rows=original['rows'] + [dict(date='2026-01-02', hours=3, client='Second')])
        packet = c.export()
        review = c.tx('preview', packet)['review']
        c.tx('apply', packet, review=review, selected=['hours:' + ref['id']])
        latest = c.ceo_act('timesheets.history', id=ref['id'])['versions'][0]
        self.assertEqual([r['client'] for r in latest['rows']], ['First', 'Second'])
        self.assertEqual((latest['days'], latest['hours'], latest['mealDays']), (1, 7, 1))
