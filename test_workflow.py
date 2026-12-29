"""Full HTTP authorization, concurrency and project lifecycle checks using synthetic departments."""
import base64
import io
import unittest
from xml.etree import ElementTree
import zipfile

import test_server


class WorkflowTests(unittest.TestCase):
    def setUp(self):
        self.app=test_server.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.act=self.app.act
        self.state=self.app.state
        self.ceo=self.app.owner()
        self.a=self.app.staff(self.ceo)
        self.b=self.app.staff(self.ceo,"reviewer@example.test")
        self.c=self.app.staff(self.ceo,"sales@example.test","Sales")
        self.uid=lambda c:self.state(c)["user"]["id"]
        self.payload=dict(title="CAD lab",dept="Сургалт",summary="Teach a workshop.",benefit="New clinic leads",
                          income=3000000,cost=1400000,contacts=4,owner=self.uid(self.a),due="2027-02-01")

    def call(self,who,cmd,expected=200,**data):
        return self.act(who,"workflow."+cmd,expected,**data).body

    def visible(self,key,who=None):
        return self.state(who or self.ceo)["workflow"][key]

    def create(self,who=None,**patch):
        return self.call(who or self.a,"proposal",**{**self.payload,**patch})["id"]

    def project(self):
        return self.call(self.ceo,"decision",id=self.create(),rev=1,decision="approved")["project"]

    def test_review_chain_and_revision_feedback(self):
        self.call(self.a,"reviewer",403,dept="Сургалт",rev=0,reviewer=self.uid(self.b))
        self.call(self.ceo,"reviewer",400,dept="Сургалт",rev=0,reviewer=self.uid(self.c))
        self.call(self.ceo,"reviewer",dept="Сургалт",rev=0,reviewer=self.uid(self.b))
        self.call(self.ceo,"reviewer",409,dept="Сургалт",rev=0,reviewer="")
        p=self.create()
        self.assertEqual(self.visible("proposals",self.a)[0]["status"],"department")
        self.call(self.ceo,"decision",403,id=p,rev=1,decision="approved")
        self.call(self.a,"decision",403,id=p,rev=1,decision="forward")
        self.call(self.c,"decision",404,id=p,rev=1,decision="forward")
        self.call(self.b,"decision",400,id=p,rev=1,decision="approved")
        self.call(self.b,"decision",400,id=p,rev=1,decision="revision")
        self.call(self.b,"decision",id=p,rev=1,decision="revision",note="Confirm dates")
        self.call(self.b,"proposal",403,**self.payload,id=p,rev=2,changes="Mine")
        self.create(id=p,rev=2,changes="Dates confirmed",contacts=9)
        self.call(self.b,"decision",409,id=p,rev=1,decision="forward")
        self.call(self.b,"decision",id=p,rev=3,decision="forward")
        self.call(self.b,"decision",403,id=p,rev=4,decision="approved")
        self.call(self.ceo,"decision",id=p,rev=4,decision="rejected",note="Postpone")
        item=self.visible("proposals")[0]
        self.assertEqual(item["contacts"],9)
        self.assertEqual(item["status"],"rejected")
        self.assertEqual([h["action"] for h in item["history"]],
                         ["submitted","revision","resubmitted","forward","rejected"])
        self.assertFalse(self.visible("projects"))
        self.assertFalse(self.visible("proposals",self.c))

    def test_removed_delegate_reassignment_and_self_review(self):
        self.call(self.ceo,"reviewer",dept="Сургалт",rev=0,reviewer=self.uid(self.b))
        self.create(self.b)
        self.assertEqual(self.visible("proposals")[0]["status"],"ceo")
        p=self.create()
        self.act(self.ceo,"remove",id=self.uid(self.b))
        self.call(self.ceo,"reviewer",dept="Сургалт",rev=1,reviewer="")
        self.assertEqual(self.visible("proposals")[0]["status"],"ceo")
        self.call(self.ceo,"decision",id=p,rev=2,decision="approved")

    def test_proposal_cost_from_linked_plan_never_approves_budget(self):
        plan=test_server.sample()
        b=test_server.key()
        self.act(self.a,"submit",plan=plan,id=b)
        goal=self.act(self.ceo,"strategy.goal",title="Teach",owner=self.uid(self.a),baseline=0,
                      current=1,target=100,unit="students",due="2027-04-01").body["id"]
        self.call(self.c,"proposal",403,**self.payload,budget=b)
        self.call(self.c,"proposal",400,**{**self.payload,"dept":"Sales","owner":self.uid(self.c)},budget=b)
        self.call(self.a,"proposal",400,**self.payload,goal=test_server.key())
        self.call(self.a,"proposal",400,**{**self.payload,"owner":self.uid(self.c)})
        self.call("","proposal",401,**self.payload)
        p=self.create(goal=goal,budget=b,cost=1)
        item=self.visible("proposals")[0]
        self.assertEqual(item["cost"],sum(x["qty"]*x["factor"]*x["price"] for x in plan["lines"]))
        self.assertEqual(item["goal"],goal)
        self.call(self.ceo,"decision",id=p,rev=1,decision="approved")
        self.call(self.ceo,"decision",409,id=p,rev=1,decision="approved")
        self.call(self.ceo,"decision",409,id=p,rev=2,decision="approved")
        self.assertEqual(len(self.visible("projects")),1)
        self.assertEqual(self.state(self.ceo)["requests"][0]["status"],"pending")

    def test_project_tasks_meetings_and_completion(self):
        project=self.project()
        self.call(self.c,"meeting",404,project=project,title="Other",minutes="No",date="2027-02-02")
        m=self.call(self.a,"meeting",project=project,title="Plan",minutes="Topics",date="2027-02-02")["id"]
        self.call(self.b,"meeting",403,id=m,rev=1,title="Overwritten",minutes="No",date="2027-02-02")
        task=dict(project=project,meeting=m,owner=self.uid(self.b),due="2027-02-08",title="Order kits")
        self.call(self.b,"task",403,**task)
        self.call(self.c,"task",404,**task)
        self.call(self.a,"task",400,**{**task,"project":self.project()})
        self.call(self.a,"task",400,**{**task,"owner":self.uid(self.c)})
        tid=self.call(self.a,"task",**task)["id"]
        self.call(self.c,"toggle",404,id=tid,rev=1)
        close=dict(id=project,due="2027-02-08",status="completed",outcome="Done")
        self.call(self.a,"project",409,**close,rev=1)
        self.call(self.b,"toggle",id=tid,rev=1)
        self.call(self.a,"toggle",409,id=tid,rev=1)
        project_view=next(p for p in self.visible("projects") if p["id"]==project)
        self.assertEqual(project_view["progress"],100)
        self.call(self.b,"project",403,**close,rev=1)
        self.call(self.a,"project",**close,rev=1)
        self.call(self.b,"toggle",409,id=tid,rev=2)
        self.call(self.a,"task",409,**task)
        self.call(self.a,"project",403,id=project,due="2027-03-01",status="active",rev=2)
        self.call(self.ceo,"project",id=project,due="2027-03-01",status="active",rev=2)
        self.call(self.b,"toggle",id=tid,rev=2)
        self.assertFalse(self.visible("tasks")[0]["done"])
        for key in ["projects","proposals","meetings","tasks"]:
            self.assertFalse(self.visible(key,self.c))

    def test_standalone_meeting_creates_action(self):
        m=self.call(self.b,"meeting",title="Briefing",dept="Сургалт",date="2027-01-02",minutes="Follow up")["id"]
        self.call(self.b,"task",meeting=m,title="Respond",due="2027-01-12",owner=self.uid(self.a))
        task=self.visible("tasks",self.a)[0]
        self.assertEqual(task["project"],"")
        self.call(self.a,"toggle",id=task["id"],rev=1)

    def test_only_authorized_staff_can_export_real_word_draft(self):
        p=self.project()
        draft=dict(project=p,title="Зочин багш",company="A & B",party="Partner <guest>",
                   scope="Teach\nTwo days",terms="For discussion only",value=500000,due="2027-01-28")
        self.call(self.b,"agreement",403,**draft)
        self.call(self.c,"agreement",404,**draft)
        key=self.call(self.a,"agreement",**draft)["id"]
        self.call(self.ceo,"agreement",**draft,id=key,rev=1)
        self.call(self.ceo,"docx",409,id=key,rev=1)
        self.call(self.c,"docx",404,id=key,rev=2)
        self.assertFalse(self.visible("agreements",self.c))
        data=self.call(self.a,"docx",id=key,rev=2,lang="mn")["document"]
        with zipfile.ZipFile(io.BytesIO(base64.b64decode(data))) as z:
            self.assertIsNone(z.testzip())
            for path in z.namelist():
                ElementTree.fromstring(z.read(path))
            text="".join(ElementTree.fromstring(z.read("word/document.xml")).itertext())
            for token in ("ГАРЫН ҮСЭГ ЗУРААГҮЙ","A & B","Partner <guest>","500,000 MNT","Зочин багш"):
                self.assertIn(token,text)
        self.assertEqual(self.visible("agreements")[0]["status"],"draft")


if __name__=="__main__":
    unittest.main()
