"""One reviewed monthly timesheet per account. Store revisions, never source files."""
import calendar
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
    return {'sheets': result, 'branchCounts': True, 'clientField': True}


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
             'тайлбар': 'note', 'budgetid': 'budgetId', 'төсвийндугаар': 'budgetId',
             'client': 'client', 'clientname': 'client', 'харилцагч': 'client', 'харилцагчийннэр': 'client',
             'otherbranch': 'otherBranch', 'branchname': 'branchName',
             'otherbranchdays': 'otherBranchDays', 'өөрсалбартажилласанөдөр': 'otherBranchDays'}
    keys = [alias.get(re.sub(r'[ _-]', '', str(h).strip().casefold())) for h in cells[0]]
    srv.check(None not in keys and len(keys) == len(set(keys))
              and ({'date', 'hours'}.issubset(keys) or keys == ['otherBranchDays']),
              'Use date and hours for local work or otherBranchDays for a monthly branch count.')
    result, branch_total = [], None
    for n, values in enumerate(cells[1:], 2):
        if not any(str(x).strip() for x in values):
            continue
        srv.check(len(values) <= len(keys), f'Row {n} has extra columns.')
        row = dict(zip(keys, values))
        raw_total = str(row.pop('otherBranchDays', '')).strip()
        if raw_total:
            srv.check(branch_total is None and re.fullmatch(r'[0-9]{1,2}', raw_total),
                      'Enter the monthly otherBranchDays total once as a whole number.')
            branch_total = int(raw_total)
            if not any(str(v).strip() for v in row.values()):
                continue  # A monthly count alone is not a shift.
        branch = str(row.get('otherBranch', '')).strip().lower()
        srv.check(branch in ('', '0', '1', 'true', 'false'), f'Row {n} · Use 1 or 0 for otherBranch.')
        row['otherBranch'] = branch in ('1', 'true')
        if row['otherBranch'] and not str(row.get('hours', '')).strip():
            row['hours'] = 0
        row['line'] = getattr(values, 'row_number', n)
        if not str(row.get('overtime', '')).strip():
            row['overtime'] = 0
        result.append(row)
    manual = body.get('otherBranchDays')
    if branch_total is not None and manual is not None:
        srv.check(srv.amount(body, 'otherBranchDays', 0, 31) in (0, branch_total),
                  'Branch day totals differ. Check the count in the file and the editor.')
    # The blank editor sends zero. A sheet with dated branch rows and no
    # monthly total still supplies an implicit count through those rows.
    if branch_total is None and type(manual) is int and manual == 0:
        manual = None
    return result, branch_total if branch_total is not None else manual


def _attendance(item, date, intervals, overtime):
    """Only clocked rows have unpaid breaks. Existing hours are already net."""
    start = srv.field(item, 'clockIn', False, 5)
    end = srv.field(item, 'clockOut', False, 5)
    if not start and not end:
        srv.check('breakMinutes' not in item or srv.amount(item, 'breakMinutes') == 0,
                  'Enter clock times before deducting a break.')
        return _hours(item.get('hours')), {}

    def minutes(value):
        srv.check(re.fullmatch(r'(?:[01][0-9]|2[0-3]):[0-5][0-9]', value),
                  'Enter both clock times in HH:MM format.')
        return int(value[:2]) * 60 + int(value[-2:])

    begin, stop = minutes(start), minutes(end)
    srv.check(stop > begin, 'Clock-out must follow clock-in on the same date.')
    pause = srv.amount(item, 'breakMinutes', 0, 1439)
    srv.check(pause < stop - begin, 'The break must be shorter than the shift.')
    prior = intervals.setdefault(date, [])
    srv.check(all(stop <= a or begin >= b for a, b in prior), 'Clock times overlap another entry.')
    prior.append((begin, stop))
    # Round once to the existing 0.01-hour precision, then split the paid time.
    regular = ((stop - begin - pause) * 100 + 30) // 60 - overtime
    srv.check(regular >= 0, 'Overtime exceeds paid time after the break.')
    if item.get('hours') not in (None, ''):
        srv.check(_hours(item['hours']) == regular, 'Regular hours do not match the clock times and break.')
    return regular, dict(clockIn=start, clockOut=end, breakMinutes=pause)


def _rows(db, employee, period, rows, imported, *, other_branch_days=None):
    """A monthly branch total includes dated branch rows. Count the undated
    remainder as attendance only, without creating dates, hours or meal days."""
    srv.check(isinstance(rows, list) and len(rows) <= 124, 'Include up to 124 work entries.')
    data, daily, seen, intervals = [], {}, set(), {}
    regular = extra = 0
    meal_dates, branch_dates = set(), set()
    for i, item in enumerate(rows, 1):
        srv.obj(item)
        try:
            date = srv.date_field(item)
            srv.check(date[:7] == period, 'Date is outside the selected month.')
            branch = item.get("otherBranch", False)
            branch_name = srv.field(item, "branchName", False, 120)
            remote = item.get("workFromHome", False)
            meal = item.get("includeMeal", not branch)
            srv.check(all(type(flag) is bool for flag in (branch, remote, meal)),
                      'Check location and meal settings.')
            srv.check(branch or not branch_name, 'Choose another branch before entering its name.')
            srv.check(date not in branch_dates and not (branch and date in daily),
                      'A day at another branch cannot overlap another entry.')
            overtime = _hours(item.get('overtime', 0))
            budget, title = srv.field(item, 'budgetId', False, 36), ''
            if branch:
                srv.check(not (remote or meal or budget or overtime or _hours(item.get("hours", 0))),
                          'A day at another branch cannot include local hours, meals or a budget.')
                srv.check(not srv.field(item, 'clockIn', False, 5) and not srv.field(item, 'clockOut', False, 5)
                          and ('breakMinutes' not in item or srv.amount(item, 'breakMinutes') == 0),
                          'Remove clock times and breaks for a day at another branch.')
                branch_dates.add(date)
                hours, clock = 0, dict(otherBranch=True, branchName=branch_name, includeMeal=False)
            else:
                hours, clock = _attendance(item, date, intervals, overtime)
                srv.check(remote or meal, 'Only a work-from-home day can opt out of meals.')
                srv.check(hours + overtime > 0, 'Enter hours worked or remove empty days.')
            if remote:
                srv.check(not clock, 'Enter paid hours for a work-from-home day without clock times.')
                clock.update(workFromHome=True, includeMeal=meal)
            if meal:
                meal_dates.add(date)
            daily[date] = daily.get(date, 0) + hours + overtime
            srv.check(daily[date] <= 2400, 'Combined daily hours exceed 24.')
            if budget:
                budget = srv.uid(item, 'budgetId')
                row = db.execute('SELECT data FROM budgets WHERE id=? AND dept=?',
                                 (budget, employee['dept'])).fetchone()
                b = json.loads(row[0]) if row else None
                srv.check(b and b['status'] in ('approved','closed'),
                          'Choose an approved or closed budget in the employee’s department.')
                title = b['plan']['title']
            client = srv.field(item, 'client', False, 120)
            srv.check(not any(ord(c) < 32 for c in client), 'Enter the client on one line.')
            assignment = (date, budget, ' '.join(client.casefold().split()))
            srv.check(assignment not in seen, 'Combine entries for the same date, budget and client.')
            seen.add(assignment)
            regular += hours
            extra += overtime
            entry = dict(date=date, hours=hours/100, overtime=overtime/100, **clock,
                         note=srv.field(item, 'note', False, 500), budgetId=budget, budgetTitle=title)
            # Omit blank client labels so existing rows and pending corrections
            # keep their canonical representation and compare equal after upgrade.
            if client:
                entry['client'] = client
            data.append(entry)
        except srv.Problem as exc:
            line = item['line'] if imported else i
            raise srv.Problem(f'Row {line} · {exc}') from exc
    data.sort(key=lambda r: r['date'])
    local_days = len(daily) - len(branch_dates)
    max_days = calendar.monthrange(int(period[:4]), int(period[-2:]))[1]
    branch_days = len(branch_dates) if other_branch_days is None else srv.amount(
        {'otherBranchDays': other_branch_days}, 'otherBranchDays', len(branch_dates), max_days-local_days)
    srv.check(local_days + branch_days > 0, 'Include at least one work entry or other branch day.')
    return dict(rows=data, days=local_days + branch_days, mealDays=len(meal_dates), otherBranchDays=branch_days,
                hours=regular/100, overtime=extra/100)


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
        rows, total = _import(body) if imported else (body.get('rows'), body.get('otherBranchDays'))
        data = _rows(db, employee, period, rows, imported, other_branch_days=total)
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
