"""Tests for shared strategy, role boundaries, reporting lines and weekly history."""
import datetime as dt
import sqlite3
import unittest
from unittest.mock import patch
import uuid

import server as srv
import strategy


def key():
    return str(uuid.uuid4())


class StrategyTests(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(":memory:")
        self.addCleanup(self.db.close)
        self.db.row_factory = sqlite3.Row
        self.db.executescript("PRAGMA foreign_keys=ON;" + srv.SCHEMA + strategy.SCHEMA)
        self.people = []
        self.budgets = []
        for i, dept in enumerate(["Leadership", "Education", "Outreach", "Education"]):
            p = dict(id=key(), name="Person " + str(i), dept=dept, admin=i == 0)
            self.db.execute("""INSERT INTO accounts(id,name,dept,admin,email,salt,verifier,rounds)
                             VALUES(:id,:name,:dept,:admin,:id,X'00',X'01',1)""", p)
            self.people.append(p)
            b = dict(id=key())
            self.db.execute("INSERT INTO budgets VALUES(?,?,1,?,?)",
                            (b["id"], dept, srv.dump(b), srv.now()))
            self.budgets.append(b)
        self.ceo, self.educator, self.outreach, self.trainee = self.people

    def save(self, who, action, **fields):
        return strategy.operate(self.db, who, dict(action="strategy." + action, **fields))["id"]

    def state(self, who=None):
        return strategy.state(self.db, who or self.ceo)

    def goal(self):
        return self.save(self.ceo, "goal", title="Reduce waiting time", unit="days",
                         baseline=10, target=5, current=7.5, due="2027-01-31",
                         budgets=[b["id"] for b in self.budgets], owner=self.educator["id"])

    def test_vision_owner_only_and_stale_revision(self):
        with self.assertRaises(srv.Problem):
            self.save(self.educator, "vision", vision="Cannot publish")
        self.save(self.ceo, "vision", vision="Алсын хараа")
        self.assertEqual(self.state(self.outreach)["vision"], "Алсын хараа")
        with self.assertRaises(srv.Problem):
            self.save(self.ceo, "vision", vision="Stale")
        self.save(self.ceo, "vision", vision="Revised", updated=self.state()["updated"])

    def test_goals_decreasing_targets_budget_access_and_revision(self):
        g = self.goal()
        employee_view = self.state(self.outreach)["goals"][0]
        self.assertEqual(employee_view["progress"], 50)
        self.assertLess(strategy._progress(dict(employee_view, current=5.001)), 100)
        self.assertEqual(employee_view["budgets"], [self.budgets[2]["id"]])
        with self.assertRaises(srv.Problem):
            self.save(self.outreach, "progress", id=g, rev=1, current=5)
        self.save(self.educator, "progress", id=g, rev=1, current=4.95, budgets=[])
        self.assertEqual(self.state()["goals"][0]["progress"], 100)
        self.assertEqual(len(self.state()["goals"][0]["budgets"]), 4)
        with self.assertRaises(srv.Problem):
            self.save(self.ceo, "progress", id=g, rev=1, current=8)
        self.assertEqual(self.state()["goals"][0]["current"], 4.95)
        for bad in (float("inf"), float("nan"), 0.00001, True):
            with self.assertRaises(srv.Problem):
                self.save(self.ceo, "progress", id=g, rev=2, current=bad)

    def test_hierarchy_permission_cycles_and_inactive_manager(self):
        boss, person = self.educator["id"], self.trainee["id"]
        self.save(self.ceo, "profile", id=person, manager=boss, skills="Facilitation")
        with self.assertRaises(srv.Problem):
            self.save(self.ceo, "profile", id=boss, manager=person)
        with self.assertRaises(srv.Problem):
            self.save(self.trainee, "profile", id=person, rev=1, manager=self.ceo["id"])
        with self.assertRaises(srv.Problem):
            self.save(self.trainee, "profile", id=boss, title="New title")
        self.save(self.trainee, "profile", id=person, rev=1, bio="Training")
        self.db.execute("UPDATE accounts SET active=0 WHERE id=?", (boss,))
        profiles = {p["id"]: p for p in self.state()["profiles"]}
        self.assertNotIn(boss, profiles)
        self.assertEqual(profiles[person]["manager"], self.ceo["id"])
        self.assertEqual(profiles[person]["bio"], "Training")

    def test_priorities_own_or_direct_reports(self):
        data = dict(title="Book venue", owner=self.trainee["id"], goal=self.goal(), due="2027-01-14")
        with self.assertRaises(srv.Problem):
            self.save(self.educator, "priority", **data)
        self.save(self.ceo, "profile", id=self.trainee["id"], manager=self.educator["id"])
        item = self.save(self.educator, "priority", **data)
        with self.assertRaises(srv.Problem):
            self.save(self.outreach, "priority", **dict(data, id=item, rev=1, owner=self.outreach["id"]))
        self.save(self.trainee, "priority", **data, id=item, rev=1, done=True)
        self.assertTrue(self.state(self.outreach)["priorities"][0]["done"])

    def test_forecasts_week_scope_visibility_revisions_and_snapshot(self):
        goal = self.goal()
        entry = dict(week="2026-12-28", goal=goal, focus="Shorten queue", blocker="Needs staff",
                     confidence=70, forecast=6)
        with patch.object(strategy, "_today", return_value=dt.date(2027, 1, 3)):
            self.assertEqual(self.state()["week"], "2026-12-28")
            with self.assertRaises(srv.Problem):
                self.save(self.ceo, "checkin", owner=self.outreach["id"], **entry)
            item = self.save(self.educator, "checkin", **entry)
            entry["confidence"] = 80
            self.assertEqual(self.save(self.educator, "checkin", rev=1, **entry), item)
            self.assertEqual(self.state(self.outreach)["checkins"], [])
            self.assertEqual(len(self.state()["checkins"]), 1)
            self.assertEqual(self.state()["checkins"][0]["confidence"], 80)
            self.save(self.educator, "progress", id=goal, current=6, rev=1)
            snap = self.state()["checkins"][0]["snapshot"]
            self.assertEqual(snap["current"], 7.5)
            self.assertNotIn("budgets", snap)
        with patch.object(strategy, "_today", return_value=dt.date(2027, 1, 4)):
            with self.assertRaises(srv.Problem):
                self.save(self.educator, "checkin", rev=2, **entry)
            self.save(self.educator, "checkin", week="2027-01-04", focus="Coach staff", confidence=90)
            self.assertEqual(len(self.state()["checkins"]), 2)

    def test_demo_roster(self):
        strategy.seed(self.db, self.people, self.budgets)
        self.assertEqual(len(self.state()["goals"]), 2)
        self.assertEqual(len(self.state(self.educator)["checkins"]), 2)
        self.assertEqual(len({r["week"] for r in self.state()["checkins"]}), 2)


if __name__ == "__main__":
    unittest.main()
