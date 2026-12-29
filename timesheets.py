"""One reviewed monthly timesheet per account. Store revisions, never source files."""
import datetime as dt
from decimal import Decimal
import json
import re
import uuid

import server as srv


SCHEMA = """
CREATE TABLE IF NOT EXISTS timesheet (
    id TEXT PRIMARY KEY, person TEXT NOT NULL,
    period TEXT NOT NULL, data TEXT NOT NULL, UNIQUE(person,period)
);
CREATE TABLE IF NOT EXISTS timesheet_revision (
    sheet TEXT REFERENCES timesheet(id) NOT NULL, rev INTEGER NOT NULL,
    data TEXT NOT NULL, PRIMARY KEY(sheet,rev)
);
"""


def state(db, user):
    rows = db.execute("SELECT data FROM timesheet WHERE ? OR person=? ORDER BY period DESC, rowid DESC",
                      (user['admin'], user['id']))
    result = []
    for row in rows:
        item = json.loads(row[0])
        del item['rows']
        result.append(item)
    return {'sheets': result}


def _load(db, identifier):
    row = db.execute('SELECT data FROM timesheet WHERE id=?', (identifier,)).fetchone()
    srv.check(row, 'Timesheet not found.', 404)
    return json.loads(row[0])


def get_approved(db, id):
    sheet = _load(db, id)
    srv.check(sheet['status'] == 'approved', 'Approve the timesheet first.', 409)
    return sheet


def _hours(value):
    raw = str(value).strip()
    srv.check(re.fullmatch(r'(?:[0-9]{1,2}(?:\.[0-9]{1,2})?|\.[0-9]{1,2})', raw),
              'Enter decimal hours with at most two decimal places.')
    return int(Decimal(raw) * 100)


def _import(body):
    import sheetread
    cells = sheetread.read(body)
    srv.check(cells and len(cells) > 1, 'Include a heading and at least one work day.')
    alias = {'date': 'date', 'огноо': 'date', 'hours': 'hours', 'regular': 'hours', 'regularhours': 'hours',
             'үндсэнцаг': 'hours', 'ажилласанцаг': 'hours', 'overtime': 'overtime', 'overtimehours': 'overtime',
             'илүүцаг': 'overtime', 'note': 'note', 'work': 'note', 'detail': 'note', 'ажил': 'note',
             'тайлбар': 'note', 'budgetid': 'budgetId', 'төсвийндугаар': 'budgetId'}
    keys = [alias.get(re.sub(r'[ _-]', '', str(h).strip().casefold())) for h in cells[0]]
    srv.check(None not in keys and len(keys) == len(set(keys)) and {'date', 'hours'}.issubset(keys),
              'Use template headings. Date and hours are required.')
    result = []
    for n, values in enumerate(cells[1:], 2):
        if not any(str(x).strip() for x in values):
            continue
        srv.check(len(values) <= len(keys), f'Row {n} has extra columns.')
        row = dict(zip(keys, values))
        row['line'] = getattr(values, 'row_number', n)
        if not str(row.get('overtime', '')).strip():
            row['overtime'] = 0
        result.append(row)
    return result


def _rows(db, employee, period, rows, imported):
    srv.check(isinstance(rows, list) and 1 <= len(rows) <= 124, 'Include 1 to 124 work entries.')
    data, daily, seen = [], {}, set()
    regular = extra = 0
    for i, item in enumerate(rows, 1):
        srv.obj(item)
        try:
            date = srv.date_field(item)
            srv.check(date[:7] == period, 'Date is outside the selected month.')
            hours, overtime = _hours(item.get('hours')), _hours(item.get('overtime', 0))
            srv.check(hours + overtime > 0, 'Enter hours worked or remove empty days.')
            daily[date] = daily.get(date, 0) + hours + overtime
            srv.check(daily[date] <= 2400, 'Combined daily hours exceed 24.')
            budget, title = srv.field(item, 'budgetId', False, 36), ''
            if budget:
                budget = srv.uid(item, 'budgetId')
                row = db.execute('SELECT data FROM budgets WHERE id=? AND dept=?',
                                 (budget, employee['dept'])).fetchone()
                b = json.loads(row[0]) if row else None
                srv.check(b and b['status'] in ('approved','closed'),
                          'Choose an approved or closed budget in the employee’s department.')
                title = b['plan']['title']
            srv.check((date, budget) not in seen, 'Combine entries for the same date and budget.')
            seen.add((date, budget))
            regular += hours
            extra += overtime
            data.append(dict(date=date, hours=hours/100, overtime=overtime/100,
                             note=srv.field(item, 'note', False, 500), budgetId=budget, budgetTitle=title))
        except srv.Problem as exc:
            line = item['line'] if imported else i
            raise srv.Problem(f'Row {line} · {exc}') from exc
    data.sort(key=lambda r: r['date'])
    return dict(rows=data, days=len(daily), hours=regular/100, overtime=extra/100)


def _save(db, user, sheet):
    sheet.update(rev=sheet['rev']+1, updated=srv.now(), actor=user['name'], actorId=user['id'])
    raw = srv.dump(sheet)
    db.execute('''INSERT INTO timesheet(id,person,period,data) VALUES(?,?,?,?)
                  ON CONFLICT(id) DO UPDATE SET data=excluded.data''',
               (sheet['id'], sheet['person'], sheet['period'], raw))
    db.execute('INSERT INTO timesheet_revision VALUES(?,?,?)', (sheet['id'], sheet['rev'], raw))
    return dict(id=sheet['id'], rev=sheet['rev'])


def operate(db, user, body, *, new_id=None):
    srv.check(user, 'Sign in first.', 401)
    action = body['action']
    if action in ('timesheets.submit','timesheets.preview'):
        person = srv.uid(body, 'person')
        srv.check(user['admin'] or user['id'] == person, 'Submit only your own hours.', 403)
        import hr
        employee = hr.employee(db, person)
        srv.check(employee, 'Choose an active employee.', 404)
        period = srv.field(body, 'period')
        srv.check(re.fullmatch(r'[1-9][0-9]{3}-(0[1-9]|1[0-2])', period), 'Use YYYY-MM.')
        rev = srv.amount(body, 'rev')
        row = db.execute('SELECT data FROM timesheet WHERE person=? AND period=?', (person, period)).fetchone()
        old = json.loads(row[0]) if row else None
        if old:
            srv.check(old['status']=='returned' and old['rev']==rev,
                      'This month is already submitted or has changed. Refresh to review it.', 409)
        else:
            srv.check(rev==0, 'Month changed. Refresh to check the timesheet.', 409)
        imported = 'file' in body
        data = _rows(db, employee, period, _import(body) if imported else body.get('rows'), imported)
        if action == 'timesheets.preview':
            return data
        return _save(db, user, dict(**data, id=old['id'] if old else (new_id or str(uuid.uuid4())), rev=rev,
                                    status='submitted', reason='', person=person, period=period,
                                    name=employee['name'], dept=employee['dept']))
    srv.check(action in ('timesheets.history','timesheets.approve','timesheets.return'), 'Unknown timesheet action.')
    sheet = _load(db, srv.uid(body))
    srv.check(user['admin'] or sheet['person']==user['id'], 'Timesheet not found.', 404)
    if action == 'timesheets.history':
        records = db.execute('SELECT data FROM timesheet_revision WHERE sheet=? ORDER BY rev DESC', (sheet['id'],))
        return {'versions': [json.loads(r[0]) for r in records]}
    srv.require_owner(user)
    srv.check(sheet['status']=='submitted' and srv.amount(body,'rev')==sheet['rev'],
              'The submission has changed. Refresh before review.', 409)
    returned = action == 'timesheets.return'
    sheet.update(status='returned' if returned else 'approved', reason=srv.field(body,'reason',returned,500))
    return _save(db,user,sheet)


def seed(db, people, budgets):
    """Example entries for the temporary demo only."""
    month = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date().replace(day=1)-dt.timedelta(days=1)
    period = month.strftime('%Y-%m')
    for i, staff in enumerate(people[1:4]):
        rows = [dict(date=period+suffix, hours=8, overtime=extra, note=note)
                for suffix, extra, note in [('-02',0,'Inventory review'),('-03',1,'Course preparation')]]
        note = operate(db,staff,dict(action='timesheets.submit',person=staff['id'],period=period,rev=0,rows=rows))
        if i:
            operate(db,people[0],dict(action='timesheets.approve' if i==1 else 'timesheets.return',
                                      reason='' if i==1 else 'Check overtime on the third day.', **note))
