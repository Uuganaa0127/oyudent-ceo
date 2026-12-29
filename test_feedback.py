"""Exercise customer and owner workflows against a throwaway office database."""
import json
import unittest

import feedback
import server
import test_server as tests


class FeedbackTests(unittest.TestCase):
    def setUp(self):
        self.app = tests.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.owner = self.app.owner()
        self.staff = self.app.staff(self.owner)
        self.budget = tests.key()
        self.app.act(self.staff, "submit", id=self.budget, plan=tests.sample())
        self.campaign = self.app.act(self.owner, "feedback.create", title="Сургалт ✓",
                                     budget_id=self.budget).body["id"]
        self.token = self.state()["campaigns"][0]["token"]
        self.answer = dict(token=self.token, nonce=tests.key(), score=0, topic="course",
                           comment="Урт байна.\nPlease shorten this.", name="Not requested",
                           status="resolved", date="2001-02-03", note="Untrusted", email="a@test.invalid")

    def state(self):
        return self.app.state(self.owner)["feedback"]

    def test_minimal_public_info_and_owner_only(self):
        self.assertEqual(self.app.send(path="/survey.html", remote=True).status, 200)
        public = self.app.send(dict(action="survey.info", token=self.token), remote=True)
        self.assertEqual(public.body, {"ok": True, "title": "Сургалт ✓"})
        self.assertFalse(public.cookie)
        self.assertEqual(self.state()["campaigns"][0]["budget_id"], self.budget)
        self.app.act(self.owner, "feedback.create", 404, budget_id=tests.key(), title="Missing")
        self.app.act("", "survey.info", 404, token="wrong")
        self.app.act("", "survey.submit", 404, **{**self.answer, "token":self.campaign})
        self.assertEqual(self.app.send(dict(action="survey.submit", **self.answer),
                                       origin="https://outside.invalid", remote=True).status, 403)
        self.assertEqual(self.state()["responses"], [])
        self.app.act("", "survey.submit", **self.answer)
        self.assertNotIn("feedback", self.app.state())
        state = self.app.state(self.staff)
        self.assertEqual(state["feedback"], {})
        self.assertNotIn(self.token, json.dumps(state))
        for action in ("create","record","link","update","import"):
            self.app.act(self.staff, "feedback." + action, 403, id=self.campaign)
            self.app.act("", "feedback." + action, 401, id=self.campaign)
        with server.database(self.app.srv.db_file) as db:
            logs = [dict(r) for r in db.execute("SELECT * FROM audit WHERE action LIKE 'feedback.%'")]
        self.assertEqual(len(logs), 1)
        self.assertNotIn(self.token, json.dumps(logs))
        self.assertNotIn("Please shorten", json.dumps(logs))

    def test_link_retries_and_revocation(self):
        self.assertGreaterEqual(len(self.token), 43)
        for _ in range(2):
            result = self.app.send(dict(action="survey.submit", **self.answer), remote=True)
            self.assertEqual(result.body, {"ok": True})
            self.assertFalse(result.cookie)
        responses = self.state()["responses"]
        self.assertEqual(len(responses), 1)
        row = responses[0]
        self.assertEqual((row["status"],row["score"],row["source"],row["date"],row["note"]),
                         ("new",0,"link",feedback._today(),""))
        self.assertNotIn("name", row)
        self.assertNotIn("email", row)
        self.assertNotIn("nonce", row)
        self.app.act(self.owner, "feedback.link", id=self.campaign, active=False)
        self.assertIsNone(self.state()["campaigns"][0]["token"])
        self.app.act("", "survey.info", 404, token=self.token)
        self.app.act(self.owner, "feedback.link", id=self.campaign, active=True)
        token = self.state()["campaigns"][0]["token"]
        self.assertNotEqual(self.token, token)
        self.app.act("", "survey.submit", 404, **self.answer)
        self.app.act("", "survey.submit", **{**self.answer, "token":token, "nonce":tests.key(), "score":10})
        self.assertEqual(len(self.state()["responses"]), 2)

    def test_review_and_validation(self):
        for invalid in (dict(score=True),dict(score=3.5),dict(score=11),dict(score=-1),dict(topic="other!"),
                        dict(comment="x"*1201),dict(nonce="invalid")):
            self.app.act("", "survey.submit", 400, **{**self.answer, **invalid})
        self.assertEqual(self.state()["responses"], [])
        self.app.act(self.owner, "feedback.record", id=self.campaign, score=8, topic="product", date="2024-07-04")
        row = self.state()["responses"][0]
        self.assertEqual((row["source"], row["comment"]), ("manual",""))
        self.app.act(self.owner, "feedback.update", 400, id=row["id"], status="hidden")
        for status in ("reviewing", "resolved"):
            self.app.act(self.owner, "feedback.update", id=row["id"], status=status,
                         note="Internal only", score=0, comment="tampered")
            item = self.state()["responses"][0]
            self.assertEqual((item["status"],item["note"],item["score"],item["comment"]),
                             (status,"Internal only",8,""))

    def test_atomic_csv_import_and_safe_retries(self):
        header = "\ufeffdate,score,topic,comment\r\n"
        record = '2024-06-01,10,service,"Тийм ээ,\nбаярлалаа!"\r\n'
        for bad in ("2024-06-01,11,service,test", "9999-12-31,10,service,future",
                    "2024-02-30,10,other,invalid", "2024-06-01,9,invalid,topic", 'invalid,"quote'):
            self.app.act(self.owner, "feedback.import", 400, id=self.campaign, csv=header + record + bad)
        self.app.act(self.owner, "feedback.import", 400, id=self.campaign, csv=header + record*501)
        self.app.act(self.owner, "feedback.import", 400, id=self.campaign, csv="name,score,email\nJane,3,test")
        self.assertEqual(self.state()["responses"], [])
        for inserted in (2,0):
            result = self.app.act(self.owner, "feedback.import", id=self.campaign, csv=header + record*2).body
            self.assertEqual((result["inserted"],result["skipped"]), (inserted,2-inserted))
        rows = self.state()["responses"]
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0]["comment"], "Тийм ээ,\nбаярлалаа!")
        self.assertEqual(rows[0]["source"], "csv")

    def test_demo_fixture(self):
        state = self.app.state(self.owner)
        with server.database(self.app.srv.db_file, write=True) as db:
            db.execute("DELETE FROM feedback_campaigns")
            feedback.seed(db, [state["user"]], state["requests"])
            feedback.seed(db, [state["user"]], state["requests"])
        self.assertEqual(len(self.state()["campaigns"]), 2)
        self.assertEqual(len(self.state()["responses"]), 12)


if __name__ == "__main__":
    unittest.main()
