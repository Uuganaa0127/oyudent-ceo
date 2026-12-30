"""Local-only agent operations against isolated databases and an offline Ollama stub."""
import datetime as dt
import json
import unittest
from unittest.mock import patch

import agents
import server
import test_server as fixtures


class AgentTests(unittest.TestCase):
    def setUp(self):
        self.app = fixtures.AppTests()
        self.addCleanup(self.app.doCleanups)
        self.app.setUp()
        self.owner = self.app.owner()
        self.act = self.app.act

    def reports(self):
        return self.app.state(self.owner)["agents"]["runs"]

    def post(self):
        return self.act(self.owner,"social.save",title="Winter workshop",caption="Original words",
                        brand="Centech LLC",channel="Instagram",format="Reel",date="2026-01-02",
                        time="13:00",note="Internal memo",rev=0).body["id"]

    def test_team_review_and_history(self):
        self.act(self.owner,"monthly.save",title="Private month task",period="2020-01",
                 priority="high",rev=0)
        self.act(self.owner,"submit",id=fixtures.key(),plan=fixtures.sample())
        with patch("agents.local_ollama.call",side_effect=AssertionError("Unexpected local model call")):
            runs=self.act(self.owner,"agents.all",lang="en").body["ids"]
        self.assertEqual(set(runs),set(agents.TITLES))
        self.app.srv.db_file=server.initialize(self.app.srv.db_file.parent)
        saved={r["agent"]:r for r in self.reports()}
        self.assertEqual({k:r["id"] for k,r in saved.items()},runs)
        self.assertEqual([f["value"] for f in saved["ceo"]["facts"]],[0,1,1])
        self.assertEqual(saved["finance"]["steps"][0]["route"],"budget")
        self.assertNotIn("Private month task",json.dumps(saved))

    def test_course_and_project_checklists(self):
        plan=self.act(self.owner,"workflow.start",title="Private workshop",kind="course",
                      due="2020-04-02",starter="en").body["id"]
        self.act(self.owner,"workflow.start",title="Other work")
        self.act(self.owner,"agents.run",agent="courses")
        self.act(self.owner,"agents.run",agent="projects")
        projects,courses=self.reports()
        self.assertEqual(courses["facts"][0]["value"],1)
        self.assertEqual(projects["facts"][0]["value"],1)
        self.assertTrue(courses["facts"][1]["value"].startswith("0 / "))
        self.assertTrue(courses["facts"][2]["value"]>0)
        self.assertEqual(courses["steps"][0]["id"],plan)
        self.assertNotIn("Private workshop",json.dumps(courses))

    def test_permissions_and_payloads(self):
        other=self.app.staff(self.owner)
        for operation in ("agents.run","agents.all","agents.generate"):
            self.act(other,operation,403,agent="hr")
            self.act("",operation,401,agent="ceo")
        self.assertFalse(self.app.state(other)["agents"])
        for invalid in (dict(agent="other"),dict(agent="hr",model="cloud"),dict(agent="ceo",post=fixtures.key()),
                        dict(agent="ceo",lang="x"),dict(agent="social",prompt="a"*1201)):
            self.act(self.owner,"agents.run",400,**invalid)
        self.act(self.owner,"agents.run",404,agent="social",post=fixtures.key())
        self.assertFalse(self.reports())

    def test_social_drafts_never_publish(self):
        post=self.post()
        self.act(self.owner,"agents.run",agent="social",post=post,lang="mn")
        report=self.reports()[0]
        self.assertIn("Winter workshop",report["caption"])
        self.assertEqual(report["source"]["brand"],"Centech LLC")
        self.assertNotIn("Internal memo",json.dumps(report))
        self.assertEqual(self.app.state(self.owner)["social"]["posts"][0]["status"],"draft")

    def test_social_due_by_ubt_minute(self):
        def planned(time, day="2026-12-30"):
            return self.act(self.owner,"social.save",title="Workshop",caption="Draft",
                            brand="Oyudent LLC",channel="Facebook",format="Post",date=day,
                            time=time,rev=0).body
        posted=planned("23:59","2026-12-29")
        for status in ("review","approved","scheduled","posted"):
            posted=self.act(self.owner,"social.transition",id=posted["id"],rev=posted["rev"],
                            status=status,confirmed=status=="posted").body
        late=planned("00:00")
        planned("00:01")
        planned("00:02")
        planned("00:00","2026-12-31")
        now=dt.datetime.fromisoformat("2026-12-30T00:01:59+08:00")
        with patch("agents._now",return_value=now):
            self.act(self.owner,"agents.run",agent="social")
        report=self.reports()[0]
        self.assertEqual(report["facts"][-1]["value"],1)
        self.assertEqual(report["steps"][0]["id"],late["id"])

    def test_social_review_checks_revision_before_and_during_generation(self):
        post=self.post()
        params=dict(agent="social",post=post,postRev=1)

        def model(endpoint, body):
            if endpoint=="show":
                return {"model_info":{"arch":"test"}}
            self.act(self.owner,"social.transition",id=post,rev=1,status="review")
            return {"response":"Outdated caption"}

        with patch("agents.local_ollama.models",return_value=["installed"]), patch("agents.local_ollama.call",side_effect=model) as call:
            self.act(self.owner,"agents.generate",409,model="installed",**params)
            self.act(self.owner,"agents.generate",409,model="installed",**params)
            self.assertEqual(call.call_count,2)
        self.act(self.owner,"agents.run",409,**params)
        self.assertFalse(self.reports())
        self.act(self.owner,"agents.run",agent="social",post=post,postRev=2)
        self.assertEqual(self.reports()[0]["source"]["rev"],2)
        saved=self.app.state(self.owner)["social"]["posts"][0]
        self.assertEqual((saved["caption"],saved["status"]),("Original words","review"))

    def test_no_remote_or_unknown_models(self):
        with patch("agents.local_ollama.models",return_value=["installed"]), patch("agents.local_ollama.call",return_value={"remote_model":"elsewhere"}) as call:
            self.act(self.owner,"agents.generate",422,agent="hr",model="unknown")
            call.assert_not_called()
            self.act(self.owner,"agents.generate",422,agent="hr",model="installed")
            call.assert_called_once_with("show",{"model":"installed"})
        self.assertFalse(self.reports())

    def test_ollama_has_only_redacted_input(self):
        self.app.staff(self.owner,email="private@example.test")
        post=self.post()
        with patch("agents.local_ollama.models",return_value=["installed"]), patch("agents.local_ollama.call",side_effect=[{"model_info":{"arch":"test"}},{"response":"Newsletter"}]) as call:
            self.act(self.owner,"agents.generate",agent="social",model="installed",post=post)
            payload=call.call_args.args[1]["prompt"]
            self.assertIn("Winter workshop",payload)
            for private in ("private@example.test","Internal memo","Original words",post):
                self.assertNotIn(private,payload)
        run=self.reports()[0]
        self.assertEqual(run["caption"],"Newsletter")
        self.assertEqual(run["model"],"installed")

    def test_native_model_probe_and_summary(self):
        other=self.app.staff(self.owner)
        self.act(other,"agents.models",403)
        self.act("","agents.models",401)
        with patch("ondevice.supported",return_value=True), \
             patch("ondevice.ask",side_effect=["Ready","Review open leave requests."]) as apple, \
             patch("agents.local_ollama.models",side_effect=ValueError("Not running")):
            result=self.act(self.owner,"agents.models").body
            self.assertEqual(result["models"],[agents.ondevice.NAME])
            self.act(self.owner,"agents.generate",model=agents.ondevice.NAME,agent="hr")
            self.assertNotIn("example.test",str(apple.call_args))
            self.assertEqual(self.reports()[0]["answer"],"Review open leave requests.")
        with patch("ondevice.supported",return_value=True), \
             patch("ondevice.ask",side_effect=ValueError("Unavailable")), \
             patch("agents.local_ollama.models",return_value=[]):
            self.assertEqual(self.act(self.owner,"agents.models").body["models"],[])

    def connect(self,first="courses",second="finance",lang="en"):
        return self.act(self.owner,"agents.connect",first=first,second=second,lang=lang).body["connection"]

    def advance(self,job):
        return self.act(self.owner,"agents.advance",id=job["id"],rev=job["rev"]).body["connection"]

    def test_connection_uses_saved_sources_and_distinct_ledgers(self):
        course=self.act(self.owner,"workflow.start",kind="course",title="Private course",due="2029-12-01").body["id"]
        self.act(self.owner,"coursebudget.save",id=course,rev=0,income=250,received=190,
                 lines=[dict(title="Private vendor",cost=100,paid=120)])
        plan,bid=fixtures.sample(),fixtures.key()
        self.act(self.owner,"submit",id=bid,plan=plan)
        self.act(self.owner,"workflow.start",kind="course",title=plan["title"],dept=plan["dept"],due=plan["date"],budget=bid)
        month=agents._now().strftime("%Y-%m")
        self.act(self.owner,"monthly.save",title="Private task",period=month,priority="high",cost=70,paid=60,rev=0)
        before=self.app.state(self.owner)
        with patch("agents.local_ollama.call",side_effect=AssertionError("Unexpected model lookup")), \
             patch("ondevice.ask",side_effect=AssertionError("Unexpected model lookup")):
            start=self.connect()
            one=self.advance(start)
            self.assertEqual(one["index"],1)
            self.app.srv.db_file=server.initialize(self.app.srv.db_file.parent)
            self.assertEqual(self.app.state(self.owner)["agents"]["connections"][0],one)
            two=self.advance(one)
            self.assertEqual(two["nodes"][1]["inputs"],[one["nodes"][0]["id"]])
            self.act(self.owner,"agents.advance",409,id=one["id"],rev=one["rev"])
            self.act(self.owner,"coursebudget.save",id=course,rev=1,income=250,received=190,lines=[])
            final=self.advance(two)
        self.assertEqual(final["status"],"complete")
        report=final["report"]
        a,b=report["sources"]
        self.assertEqual(final["nodes"][2]["inputs"],[a["id"],b["id"]])
        self.assertTrue(all(n["started"] and n["completed"] for n in final["nodes"]))
        self.assertEqual(self.reports()[0]["handoff"]["id"],a["id"])
        amounts={f["label"]:f["value"] for f in a["facts"]+b["facts"]}
        self.assertEqual(amounts["Using approval budgets"],1)
        self.assertEqual(amounts["Course costs paid"],"₮120")
        self.assertEqual(amounts["Course cash balance"],"₮70")
        self.assertEqual(amounts["Task payments · "+month],"₮60")
        self.assertEqual([s["id"] for s in report["steps"] if s["route"]=="coursebudget"],[course])
        self.assertNotIn("Private",json.dumps(final))
        self.act(self.owner,"agents.advance",409,id=final["id"],rev=final["rev"])
        after=self.app.state(self.owner)
        self.assertEqual(after["agents"]["reportCount"],1)
        for name in ("requests","monthly","social"):
            self.assertEqual(after[name],before[name])

    def test_report_retry_permissions_and_source_validation(self):
        staff=self.app.staff(self.owner)
        for action in ("agents.connect","agents.advance","agents.connections","agents.connection"):
            self.act(staff,action,403)
            self.act("",action,401)
        for other in ("ceo","report",0,"unknown"):
            self.act(self.owner,"agents.connect",400,first="ceo",second=other)
        j=self.connect("hr","finance","mn")
        self.act(self.owner,"agents.generate",409,agent="report",id=j["id"],rev=j["rev"],model="x")
        self.act(self.owner,"agents.advance",400,id=j["id"],rev=j["rev"],inputs=[])
        first=self.advance(j)
        with patch("agents._linked_review",side_effect=ValueError("private error")):
            failed=self.advance(first)
        self.assertEqual((failed["status"],failed["index"]),("failed",1))
        self.assertNotIn("private error",str(failed))
        self.assertEqual(len(self.reports()),1)
        recovered=self.advance(failed)
        self.assertEqual(recovered["nodes"][1]["attempts"],2)
        final=self.advance(recovered)
        self.assertEqual(final["lang"],"mn")
        self.assertEqual(len(self.reports()),2)
        self.assertEqual(self.app.state(staff)["agents"],{})
        with patch("agents.local_ollama.models",return_value=["local"]), \
             patch("agents.local_ollama.call",side_effect=[{"model_info":{"arch":"test"}},{"response":"Summary"}]) as call:
            body=dict(agent="report",id=final["id"],rev=final["rev"],model="local")
            result=self.act(self.owner,"agents.generate",**body).body["connection"]
            self.assertEqual(result["report"]["answer"],"Summary")
            sent=call.call_args.args[1]["prompt"]
            self.assertEqual(len(json.loads(sent)["reviews"]),2)
            for source in result["report"]["sources"]:
                self.assertNotIn(source["id"],sent)
            self.act(self.owner,"agents.generate",409,**body)
            self.act(self.owner,"agents.generate",409,**dict(body,rev=result["rev"]))

    def test_every_agent_pair_and_history_page(self):
        import itertools
        for first,second in itertools.permutations(agents.TITLES,2):
            job=self.connect(first,second)
            for _ in range(3):
                job=self.advance(job)
            self.assertEqual(job["status"],"complete",(first,second))
            self.assertEqual([r["agent"] for r in job["report"]["sources"]],[first,second])
            self.assertTrue(job["report"]["insight"] and job["report"]["steps"])
        history=self.app.state(self.owner)["agents"]
        self.assertEqual(history["reportCount"],42)
        self.assertEqual(history["connectionCount"],42)
        rows=history["connections"]
        while len(rows)<history["reportCount"]:
            page=self.act(self.owner,"agents.connections",before=rows[-1]["id"]).body
            self.assertTrue(page["connections"])
            rows.extend(page["connections"])
            self.assertEqual(page["more"],len(rows)<42)
        self.assertEqual(len(set(j["id"] for j in rows)),42)
        oldest=self.act(self.owner,"agents.connection",id=rows[-1]["id"]).body["connection"]
        self.assertEqual(oldest,rows[-1])
        self.assertEqual(oldest["delivery"],dict(destination="reportinbox",scope="local_ceo",external="not_sent"))
        self.act(self.owner,"agents.connection",404,id=fixtures.key())
        self.act(self.owner,"agents.connect",400,first="ceo",second="hr",delivery="external")
        self.act(self.owner,"agents.send",400,id=oldest["id"])

    def test_events_are_separate_from_courses_and_projects(self):
        self.act(self.owner,"agents.run",agent="events")
        self.assertEqual(self.reports()[0]["steps"][0]["route"],"events")
        course=self.act(self.owner,"workflow.start",kind="course",title="Class",due="2028-05-07").body["id"]
        event=self.act(self.owner,"workflow.start",kind="event",title="Event",due="2028-05-07").body["id"]
        self.act(self.owner,"workflow.start",title="Project")
        for key,paid in ((course,50),(event,250)):
            self.act(self.owner,"coursebudget.save",id=key,rev=0,income=500,received=300,
                     lines=[dict(title="Venue",cost=100,paid=paid)])
        self.act(self.owner,"agents.all")
        runs={r["agent"]:r for r in reversed(self.reports())}
        for key in ("projects","courses","events"):
            self.assertEqual(runs[key]["facts"][0]["value"],1)
        self.assertEqual(runs["events"]["steps"][0]["route"],"eventwork")
        self.assertEqual(runs["events"]["steps"][0]["id"],event)
        self.assertEqual(runs["courses"]["steps"][0]["id"],course)
        job=self.connect("events","courses")
        for _ in range(3):
            job=self.advance(job)
        summary=job["report"]
        amounts={f["label"]:f["value"] for source in summary["sources"] for f in source["facts"]}
        self.assertEqual(amounts["Event costs paid"],"₮250")
        self.assertEqual(amounts["Course costs paid"],"₮50")
        self.assertEqual([s["id"] for s in summary["steps"] if s["route"]=="eventbudget"],[event])
        self.assertFalse([s for s in summary["steps"] if s["route"]=="coursebudget"])
        self.assertEqual(job["delivery"]["external"],"not_sent")
