"""The owner enters each month's contracted days once, shared by payroll and attendance."""
import calendar
import json
import re

import server as srv

SCHEMA = """
CREATE TABLE IF NOT EXISTS payroll_schedule (
    period TEXT PRIMARY KEY, data TEXT NOT NULL
);
"""


def state(db):
    return {row[0]: json.loads(row[1]) for row in db.execute("SELECT period,data FROM payroll_schedule")}


def _read(db, body):
    period = srv.field(body, "period")
    srv.check(re.fullmatch(r"[1-9][0-9]{3}-(0[1-9]|1[0-2])", period), "Use YYYY-MM for the pay month.")
    last = calendar.monthrange(int(period[:4]), int(period[-2:]))[1]
    days = srv.amount(body, "workdays", 1, last)
    daily = srv.number(body, "hoursPerDay", 2)
    srv.check(daily <= 24, "Hours per day cannot exceed 24.")
    row = db.execute("SELECT data FROM payroll_schedule WHERE period=?", (period,)).fetchone()
    return period, days, daily, json.loads(row[0]) if row else {}


def save(db, body):
    period, days, daily, saved = _read(db, body)
    rev = srv.amount(body, "rev")
    srv.check(rev == saved.get("rev", 0), "Schedule changed. Refresh before editing.", 409)
    plan = dict(period=period, workdays=days, hoursPerDay=daily, rev=rev+1)
    db.execute("""INSERT INTO payroll_schedule(period,data) VALUES(?,?)
                  ON CONFLICT(period) DO UPDATE SET data=excluded.data""", (period, srv.dump(plan)))
    return plan


def require_schedule(db, body):
    period, days, daily, saved = _read(db, body)
    srv.check(saved, f"Enter the work schedule for {period} first.", 409)
    srv.check((days, daily) == (saved["workdays"], saved["hoursPerDay"]),
              "The work schedule changed. Refresh and review the amounts.", 409)
    return saved
