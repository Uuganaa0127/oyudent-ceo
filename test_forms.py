"""Owner authoring and public submission through the in-memory HTTP harness."""
import json
import unittest

import forms
import server
import test_server as base


class FormTests(unittest.TestCase):
    def setUp(self):
        self.app = base.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.ceo = self.app.owner()
        self.staff = self.app.staff(self.ceo)
        self.budget = base.key()
        self.app.act(self.staff, "submit", id=self.budget, plan=base.sample())
        self.spec = dict(
            title="Сургалт", intro="Саналаа өгнө үү", topic="course", language="mn", sync=True,
            budgetId=self.budget,
            questions=[
                dict(type="nps", prompt="Хэр санал болгох вэ?",required=True),
                dict(type="rating", prompt="Rating",required=True),
                dict(type="single", prompt="Pick one",required=True,options=["A","B"]),
                dict(type="multiple", prompt="Pick all",required=False,options=["One","Two"]),
                dict(type="text", prompt="Comment",required=False)])
        self.answers = [0, 5, 0, [0, 1], "Баярлалаа."]
        self.form_id = self.app.act(self.ceo, "forms.save", **self.spec).body["id"]

    def record(self):
        return next(f for f in self.app.state(self.ceo)["forms"]["surveys"] if f["id"] == self.form_id)

    def action(self, action, revision, expected=200, **data):
        return self.app.act(self.ceo, "forms."+action, expected, id=self.form_id, revision=revision, **data).body

    def publish(self):
        self.action("publish",1)
        return self.record()["token"]

    def test_ceo_permissions_and_public_minimum(self):
        token = self.publish()
        for action in ("save","publish","rotate","results","close"):
            self.app.act("", "forms."+action, 401, id=self.form_id)
            self.app.act(self.staff, "forms."+action, 403, id=self.form_id)
        self.assertEqual(self.app.state(self.staff)["forms"], {})
        self.assertNotIn(token,json.dumps(self.app.state(self.staff)))
        for path in ("/respond.html", "/respond.js", "/forms.css"):
            self.assertEqual(self.app.send(path=path,remote=True).status,200)
        public = self.app.send(dict(action="respond.info",token=token),remote=True)
        self.assertEqual(set(public.body), {"title","intro","language","questions","ok"})
        self.assertFalse(public.cookie)
        self.assertNotIn(self.budget, json.dumps(public.body))
        self.app.act("", "respond.info", 404, token=self.form_id)
        self.app.act("", "respond.submit", 404, token=base.key())

    def test_idempotent_response_and_customer_score(self):
        token = self.publish()
        payload = dict(token=token, action="respond.submit", nonce=base.key(), answers=self.answers,
                       name="not recorded", created="1984-01-01")
        for _ in range(2):
            out = self.app.send(payload,remote=True)
            self.assertEqual(out.body, {"ok":True})
            self.assertFalse(out.cookie)
        self.assertEqual(self.record()["count"],1)
        rows = self.action("results",2)["responses"]
        self.assertEqual(len(rows),1)
        self.assertEqual(rows[0]["answers"],self.answers)
        self.assertNotIn("not recorded", json.dumps(rows))
        state = self.app.state(self.ceo)["feedback"]
        self.assertEqual(len(state["responses"]),1)
        self.assertEqual(state["responses"][0]["score"],0)
        self.assertEqual(state["responses"][0]["comment"],self.answers[-1])
        self.assertEqual(state["campaigns"][0]["budget_id"],self.budget)
        self.assertIsNone(state["campaigns"][0]["token"])
        self.assertEqual(self.record()["feedbackId"],state["campaigns"][0]["id"])
        self.action("close",2)
        self.action("save",3,409,**self.spec)
        with server.database(self.app.srv.db_file) as db:
            logs = [dict(r) for r in db.execute("SELECT * FROM audit")]
        self.assertNotIn(token,json.dumps(logs))
        self.assertNotIn(self.answers[-1],str(logs))

    def test_invalid_survey_definitions(self):
        q = self.spec["questions"]
        for patch in (dict(topic="???"),dict(language="EN"),dict(questions=[]),dict(questions=q*6),
                      dict(questions=q+[q[0]]),dict(questions=q+[dict(q[2],options=["A","a"])]),
                      dict(questions=q+[dict(q[3],options=["A"])]),dict(questions=q+[dict(q[1],type="bogus")]),
                      dict(topic="team"),dict(sync="yes"),dict(questions=q[1:])):
            self.action("save",1,400,**{**self.spec, **patch})
        self.action("save",1,404,**{**self.spec, "budgetId":base.key()})
        self.assertEqual(self.record()["revision"],1)

    def test_revoke_rotate_and_revise(self):
        old = self.publish()
        self.action("save",2,409,**self.spec)
        self.action("close",1,409)
        self.action("rotate",2)
        self.app.act("", "respond.info", 404, token=old)
        rotated = self.record()["token"]
        self.app.act("", "respond.info", token=rotated)
        self.action("close",3)
        self.app.act("", "respond.info", 404, token=rotated)
        self.action("save",4,**{**self.spec,"title":"Updated"})
        self.assertEqual(self.record()["status"],"draft")
        self.action("publish",5)
        self.assertNotEqual(rotated,self.record()["token"])

    def test_validate_untrusted_answers(self):
        token=self.publish()
        for index, value in ((0,True),(0,11),(1,0),(1,None),(2,2),(2,1.0),(3,[1,1]),(3,[1,[]]),(4,[]),(4,"a"*1201)):
            answers=self.answers.copy()
            answers[index]=value
            self.app.act("", "respond.submit",400, token=token,nonce=base.key(),answers=answers)
        self.app.act("", "respond.submit",400, token=token,nonce=base.key(),answers=[])
        self.assertEqual(self.record()["count"],0)
        self.assertFalse(self.app.state(self.ceo)["feedback"]["responses"])

    def test_internal_answers_pagination_and_no_feedback_sync(self):
        self.action("save",1,**{**self.spec,"topic":"team","sync":False})
        self.action("publish",2)
        token=self.record()["token"]
        for i in range(101):
            self.app.act("", "respond.submit",token=token,nonce=base.key(),answers=[1,5,1,None,str(i)])
        page=self.action("results",3)
        self.assertEqual(len(page["responses"]),100)
        self.app.act("", "respond.submit",token=token,nonce=base.key(),answers=self.answers)
        later=self.action("results",3,before=page["before"])
        self.assertEqual(len(later["responses"]),1)
        self.assertEqual(later["responses"][0]["answers"][-1],"0")
        self.assertIsNone(later["before"])
        self.assertFalse(self.app.state(self.ceo)["feedback"]["responses"])

