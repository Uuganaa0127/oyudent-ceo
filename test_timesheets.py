"""Through the real JSON handlers, in an isolated database."""
import base64
import unittest

import server
import test_server as base
import timesheets


def upload(text):
    return dict(name='days.csv',data=base64.b64encode(text.encode('utf-8-sig')).decode('ascii'))


class TimesheetTests(unittest.TestCase):
    def setUp(self):
        self.app=base.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.ceo=self.app.owner()
        self.staff=self.app.staff(self.ceo)
        self.pid=self.app.state(self.staff)['user']['id']
        self.rows=[dict(date='2028-02-29',hours=7.5,overtime=1,note='Inventory review')]
        self.params=dict(person=self.pid,period='2028-02',rev=0)

    def post(self,action,expected=200,user=None,**kw):
        return self.app.act(user or self.staff,'timesheets.'+action,expected,**kw).body

    def test_preview_then_submit_only_once(self):
        f=upload('date,hours,overtime,note,budgetId\r\n2028-02-29,7.25,1,"A, B",\n2028-02-03,8,,,')
        result=self.post('preview',file=f,**self.params)
        self.assertEqual((result['hours'],result['overtime'],result['days']),(15.25,1,2))
        self.assertEqual(result['rows'][1]['note'],'A, B')
        self.assertEqual(self.app.state(self.ceo)['timesheets']['sheets'],[])
        self.post('submit',rows=result['rows'],hours=999,status='approved',**self.params)
        self.post('submit',409,file=f,**self.params)
        saved=self.app.state(self.ceo)['timesheets']['sheets'][0]
        self.assertEqual((saved['hours'],saved['status'],saved['person']),(15.25,'submitted',self.pid))
        self.assertNotIn('rows',saved)

    def test_scope_and_non_owner(self):
        other=self.app.staff(self.ceo,'other@example.test')
        self.post('preview',403,user=other,rows=self.rows,**self.params)
        key=self.post('submit',rows=self.rows,**self.params)['id']
        self.post('approve',403,id=key,rev=1)
        self.post('return',403,id=key,rev=1,reason='No')
        self.post('history',404,user=other,id=key)
        self.assertFalse(self.app.state(other)['timesheets']['sheets'])
        self.app.act('', 'timesheets.history',401,id=key)

    def test_correction_versions_and_lock(self):
        key=self.post('submit',rows=self.rows,**self.params)['id']
        self.post('return',400,user=self.ceo,id=key,rev=1)
        self.post('return',user=self.ceo,id=key,rev=1,reason='Fix hours')
        self.rows[0]['hours']=8
        self.post('submit',409,rows=self.rows,**self.params)
        self.params['rev']=2
        self.assertEqual(self.post('submit',rows=self.rows,**self.params)['id'],key)
        self.post('approve',409,user=self.ceo,id=key,rev=1)
        self.post('approve',user=self.ceo,id=key,rev=3,hours=12)
        self.post('return',409,user=self.ceo,id=key,rev=4,reason='x')
        self.params['rev']=4
        self.post('submit',409,user=self.ceo,rows=self.rows,**self.params)
        versions=self.post('history',id=key)['versions']
        self.assertEqual([r['status'] for r in versions],['approved','submitted','returned','submitted'])
        self.assertEqual([r['hours'] for r in versions],[8,8,7.5,7.5])
        self.assertEqual(versions[2]['reason'],'Fix hours')
        with server.database(self.app.srv.db_file) as db:
            self.assertEqual(timesheets.get_approved(db,key)['hours'],8)

    def test_invalid_data_with_row_feedback(self):
        errors=['date,hours\n2028-02-30,1','date,hours\n2028-03-01,1','date,hours\n2028-02-29,7.001',
                'date,hours\n2028-02-29,-1','date,hours\n2028-02-29,0','date,hours\n2028-02-29,24.01',
                'date,hours\n2028-02-29,8\n2028-02-29,9','date,hours\n2028-02-29,=5+3',
                'date,date,hours\n2028-02-01,2028-02-02,2','date,name\n2028-02-29,Worker']
        for text in errors:
            with self.subTest(text=text):
                self.post('submit',400,file=upload(text),**self.params)
        mn=upload('Огноо,Үндсэн цаг,Илүү цаг,Тайлбар\n2028-02-01,6.75,2,Сургалт')
        self.assertEqual(self.post('preview',file=mn,**self.params)['hours'],6.75)
        self.assertFalse(self.app.state(self.ceo)['timesheets']['sheets'])

    def test_clock_hours_and_approval_history(self):
        entries = [dict(date='2028-02-01', clockIn='08:40', clockOut='18:10',
                        breakMinutes=30, overtime=1.5),
                   dict(date='2028-02-02', clockIn='09:00', clockOut='09:01',
                        breakMinutes=0, overtime=0),
                   dict(date='2028-02-03', hours=8)]
        preview = self.post('preview', rows=entries, **self.params)
        self.assertEqual((preview['hours'], preview['overtime']), (15.52, 1.5))
        self.assertNotIn('breakMinutes', preview['rows'][2])
        key = self.post('submit', rows=preview['rows'], **self.params)['id']
        self.post('approve', user=self.ceo, id=key, rev=1)
        history = self.post('history', id=key)['versions']
        self.assertEqual([r['status'] for r in history], ['approved', 'submitted'])
        for version in history:
            self.assertEqual(version['rows'], preview['rows'])
            first = version['rows'][0]
            self.assertEqual((first['clockIn'], first['clockOut'], first['breakMinutes'], first['hours']),
                             ('08:40', '18:10', 30, 7.5))

    def test_invalid_clock_entries(self):
        row = dict(date='2028-02-01', clockIn='08:00', clockOut='16:00', breakMinutes=30, overtime=1)
        for bad in (dict(clockIn=''), dict(clockIn='8:00'), dict(clockOut='24:00'), dict(clockOut='16:60'),
                    dict(clockOut='08:00'), dict(clockOut='07:00'), dict(breakMinutes=480),
                    dict(breakMinutes=1.2), dict(breakMinutes=-1), dict(breakMinutes=True),
                    dict(breakMinutes=None), dict(overtime=7.51), dict(hours=8),
                    dict(clockIn='', clockOut='', hours=7)):
            with self.subTest(changes=bad):
                self.post('preview', 400, rows=[{**row, **bad}], **self.params)
        row.pop('breakMinutes')
        self.post('preview', 400, rows=[row], **self.params)

    def test_multi_budget_clock_times(self):
        key = base.key()
        self.app.act(self.staff, 'submit', id=key, plan=base.sample())
        self.app.act(self.ceo, 'decide', id=key, status='approved', approved=100000)
        rows = [dict(date='2028-02-29', clockIn='09:00', clockOut='12:00', breakMinutes=0),
                dict(date='2028-02-29', clockIn='11:59', clockOut='18:00', breakMinutes=30, budgetId=key)]
        self.post('preview', 400, rows=rows, **self.params)
        rows[1]['clockIn'] = '12:00'
        result = self.post('preview', rows=rows, **self.params)
        self.assertEqual((result['hours'], result['days']), (8.5, 1))

    def test_budget_scope_daily_limit(self):
        key=base.key()
        self.app.act(self.staff,'submit',id=key,plan=base.sample())
        self.rows.append(dict(date='2028-02-29',hours=3,budgetId=key))
        self.post('submit',400,rows=self.rows,**self.params)
        self.app.act(self.ceo,'decide',id=key,status='approved',approved=100000)
        other=self.app.staff(self.ceo,'sales@example.test','Sales')
        self.post('preview',400,user=other,rows=self.rows,person=self.app.state(other)['user']['id'],period='2028-02',rev=0)
        self.rows[1]['hours']=16
        self.post('submit',400,rows=self.rows,**self.params)
        self.rows[1]['hours']=15.5
        result=self.post('preview',rows=self.rows,**self.params)
        self.assertEqual((result['days'],result['hours'],result['overtime']),(1,23,1))

    def test_employee_without_login(self):
        record=self.app.act(self.ceo,'hr.save',name='Tutor',dept='Education',code='OD-013',rev=0,
                            contract='part',mode='hourly',rate=20000,scheduled=0,overtimeRate=0).body
        self.params['person']=record['id']
        key=self.post('submit',user=self.ceo,rows=self.rows,**self.params)['id']
        self.post('approve',user=self.ceo,id=key,rev=1)
        self.assertEqual(self.post('history',user=self.ceo,id=key)['versions'][0]['name'],'Tutor')

    def test_payroll_requires_approved_sheet_matching_worker_period_and_hours(self):
        key=self.post('submit',rows=self.rows,**self.params)['id']
        pay=dict(id=base.key(),person=self.pid,period='2028-02',mode='hourly',version=0,
                 hours=7.5,overtime=1,rate=11000,overtimeRate=15000,bonus=0,
                 tax=0,insurance=0,other=0,timesheetId=key)
        self.app.act(self.ceo,'payroll.save',409,**pay)
        self.post('approve',user=self.ceo,id=key,rev=1)
        for mismatch in [dict(hours=7),dict(overtime=0),dict(period='2028-01'),
                         dict(person=self.app.state(self.ceo)['user']['id'])]:
            self.app.act(self.ceo,'payroll.save',409,**{**pay,**mismatch})
        self.app.act(self.ceo,'payroll.save',**pay)
        entry=self.app.state(self.ceo)['payroll']['entries'][0]
        self.assertEqual((entry['gross'],entry['timesheetRev']), (97500,2))
        self.app.act(self.ceo,'payroll.save',409,**{**pay,'version':1,'timesheetId':''})
