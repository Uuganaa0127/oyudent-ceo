"""CEO reviews, private decisions, and a deliberately narrow export."""
import datetime as dt
import json
import uuid
import server as srv

SCHEMA = """
CREATE TABLE IF NOT EXISTS executive_items(id TEXT PRIMARY KEY, data TEXT NOT NULL);
"""
AREAS = ("strategy", "operations", "customers", "finance", "people")
def state(db,user):
    if not user or not user["admin"]:
        return {}
    return {"items":[json.loads(r[0]) for r in db.execute("SELECT data FROM executive_items ORDER BY rowid DESC")]}


def operate(db,user,body):
    srv.require_owner(user)
    action = body["action"]
    if action == "executive.export":
        return {"report":report(srv.viewer_state(db,user,False,""))}
    if action == "executive.close":
        key = srv.uid(body)
        row = db.execute("SELECT data FROM executive_items WHERE id=?",(key,)).fetchone()
        srv.check(row,"Item not found.",404)
        item = json.loads(row[0])
        srv.check(not item["closed"],"Already completed.",409)
        item.update(closed=srv.now(),outcome=srv.field(body,"outcome",limit=1000))
        db.execute("UPDATE executive_items SET data=? WHERE id=?",(srv.dump(item),key))
        return {"id":key}
    srv.check(action=="executive.create","Unknown action.")
    kind = srv.field(body,"kind")
    srv.check(kind in ("review","decision","risk"),"Choose a valid entry type.")
    area = srv.field(body,"area")
    srv.check(area in AREAS,"Choose a review area.")
    person = srv.uid(body,"owner")
    owner = db.execute("SELECT name FROM accounts WHERE id=? AND active=1",(person,)).fetchone()
    srv.check(owner,"Select a current employee.")
    key = str(uuid.uuid4())
    item = dict(id=key,kind=kind,area=area,title=srv.field(body,"title"),owner=person,name=owner[0],
                next=srv.field(body,"next",limit=1000),due=srv.date_field(body),created=srv.now(),
                rating=srv.amount(body,"rating",1,5) if kind=="review" else None,closed="",outcome="")
    db.execute("INSERT INTO executive_items VALUES (?,?)",(key,srv.dump(item)))
    return {"id":key}


def report(s):
    # Only numeric aggregates and fixed labels may cross this boundary.
    req = s["requests"]
    strategy = s["strategy"]
    closed = [b for b in req if b["status"]=="closed" and b["plan"]["kind"]!="general"]
    def cost(b):
        return sum(e["amount"] for e in b["expenses"] if not e["void"])
    pending = [b for b in req if b["status"]=="pending"]
    responses = s["feedback"]["responses"]
    def votes(lo,hi):
        return sum(lo<=r["score"]<=hi for r in responses)
    promoters, detractors = votes(9,10), votes(0,6)
    goals = strategy["goals"]
    weekly = [c for c in strategy["checkins"] if c["week"]==strategy["week"] and
              any(p["id"]==c["owner"] for p in s["people"])]
    rev = sum(b["result"]["revenue"] for b in closed)
    spent = sum(cost(b) for b in closed)
    actions = [r for r in s["executive"]["items"] if not r["closed"]]
    day = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date().isoformat()
    return {
      "schema":"oyudent-ceo/1","as_of":day,"currency":"MNT","scope":"all_time_except_current_week",
      "budgets":{"requests":len(req),"pending":len(pending),
                 "requested_pending":sum(srv.validate_plan(b["plan"])[1] for b in pending),
                 "approved_including_closed":sum(b["approved"] for b in req),
                 "recorded_spending":sum(cost(b) for b in req),
                 "over_budget":sum(cost(b)>b["approved"] for b in req)},
      "closed_courses_and_events":{"count":len(closed),"revenue":rev,"recorded_costs":spent,
          "profit":rev-spent,"margin_percent":round(100*(rev-spent)/rev,2) if rev else None,
          "attendees":sum(b["result"]["paid"]+b["result"]["free"] for b in closed),
          "contacts":sum(b["result"]["contacts"] for b in closed)},
      "goals":{"total":len(goals),"met":sum(g["progress"]==100 for g in goals),
          "overdue_unfinished":sum(g["progress"]<100 and g["due"]<day for g in goals),
          "mean_progress_percent":round(sum(g["progress"] for g in goals)/len(goals),1) if goals else None},
      "current_week":{"monday":strategy["week"],"people":len(s["people"]),"submitted":len(weekly),
          "blockers":sum(bool(c["blocker"]) for c in weekly),
          "mean_confidence":round(sum(c["confidence"] for c in weekly)/len(weekly),1) if weekly else None},
      "customer_feedback":{"responses":len(responses),"promoters":promoters,"passives":votes(7,8),
          "detractors":detractors,"unresolved":sum(r["status"]!="resolved" for r in responses),
          "nps":((promoters-detractors)*200+len(responses))//(2*len(responses)) if responses else None,
          "topic_counts":{k:sum(r["topic"]==k for r in responses) for k in ("course","service","product","value","other")}},
      "follow_up":{"open":len(actions),"open_risks":sum(r["kind"]=="risk" for r in actions),
          "overdue":sum(r["due"]<day for r in actions)}
    }


def seed(db,people,budgets):
    day=dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date()
    for n,(kind,area,title,step) in enumerate([
        ("risk","operations","Delivery times are slipping","Check carrier performance with the service team."),
        ("review","customers","After-course follow-up","Send learners a practice checklist after each course."),
        ("decision","strategy","Expand the clinic network","Schedule visits to five partner clinics.")]):
        operate(db,people[0],dict(action="executive.create",kind=kind,area=area,title=title,next=step,rating=3,
            owner=people[n+1]["id"],date=(day+dt.timedelta(days=(n+1)*3)).isoformat()))
