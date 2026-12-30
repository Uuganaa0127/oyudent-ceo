"""Fictional, ephemeral data for the local demo only."""
import datetime as dt
import secrets
import time
import uuid
import server as srv
import strategy, payroll, feedback, executive, workflow, forms


def populate(db):
    srv.check(not srv.has_owner(db), "Demo requires an empty database.")
    day = dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).date()
    people, budgets = [], []
    for i, (name, dept) in enumerate([
        ("Ariun Bold","Management"),("Saruul Enkh","Training"),("Temuulen Dorj","Sales"),
        ("Nomin Gan","Marketing"),("Anu Bat","Service"),("Erdene Ulzii","Warehouse"),
        ("Zaya Orgil","Training")]):
        item = dict(id=str(uuid.uuid4()),name=name,dept=dept,admin=i == 0)
        people.append(item)
        db.execute("INSERT INTO accounts VALUES(?,?,?,?,?,1,?,?,?)",
                   (item["id"],f"demo{i}@example.test",name,dept,int(i==0),
                    secrets.token_bytes(16),secrets.token_bytes(32),srv.KDF_ROUNDS))
    def stamp(date):
        return date.isoformat()+"T04:00:00.000Z"
    entries = [
        ("Digital dentistry masterclass",1,"course",14,"pending",24,350000,0,True),
        ("Partner clinic open day",2,"event",20,"pending",0,0,0,False),
        ("Showroom product photography",3,"general",10,"pending",0,0,0,False),
        ("Implant planning workshop",1,"course",3,"approved",18,280000,.54,False),
        ("Scanner maintenance kits",4,"general",2,"approved",0,0,.72,False),
        ("Crown design essentials",1,"course",-9,"closed",19,260000,.86,False),
        ("Clinic outreach program",2,"event",-27,"closed",0,0,.94,False),
        ("Chairside scanning course",1,"course",-40,"closed",30,275000,.96,True),
        ("Warehouse shelving",5,"general",-64,"closed",0,0,.95,False),
        ("Open lab evening",2,"event",-77,"closed",0,0,.90,False),
        ("Ceramic finishing workshop",1,"course",-99,"closed",21,235000,1.04,False),
        ("Teaching model set",1,"general",-127,"closed",0,0,.85,False),
        ("Introduction to CAD",1,"course",-142,"closed",18,250000,.84,False)]
    for idx,(title,who,kind,delta,status,paid,fee,ratio,travel) in enumerate(entries):
        owner=people[who]
        lines=[]
        def line(cat,label,qty,factor,unit):
            lines.append(dict(category=cat,name=label,qty=qty,factor=factor,price=unit,currency="MNT",fx=1))
        if kind=="course":
            line("teacher","Course instructor",1,2,670000)
            line("staff","Coordinator",8,2,25000)
            line("staff","Assistant",6,2,19000)
            line("food","Lunch for attendees and team",paid+3,2,16500)
            line("materials","Training kits",paid,1,23000)
            if travel:
                line("flight","Visiting instructor return flight",1,1,1250000)
                line("hotel","Room nights",1,3,230000)
        elif kind=="event":
            line("venue","Demonstration room",1,1,620000)
            line("food","Guest catering",30,1,21000)
            line("staff","Demonstrator",6,1,30000)
        else:
            line("materials",title,1,1,(1250000,860000,970000,825000)[idx%4])
            line("transport","Local delivery",1,1,80000)
        event=day+dt.timedelta(days=delta)
        created=day+dt.timedelta(days=min(-1-idx,delta-12))
        plan,total=srv.validate_plan(dict(dept=owner["dept"],title=title,kind=kind,date=event.isoformat(),
            purpose=["Hands-on training with supervised practice.", "Meet clinic managers and arrange demonstrations.",
                     "Equip the team for its next project."][["course","event","general"].index(kind)],
            location="Ulaanbaatar",goal={"course":"both","event":"connections","general":"operations"}[kind],
            benefit="Book follow-up meetings with new clinics." if kind!="general" else "Support daily operations.",
            targets=8 if kind!="general" else 0,paid=paid,free=30 if kind=="event" else 0,fee=fee,
            days=2 if kind=="course" else 1,overseas=travel,lines=lines))
        bid=str(uuid.uuid4())
        budget=dict(id=bid,plan=plan,created=stamp(created),by=owner["name"],status=status,
                    approved=total if ratio else 0,decision="",reviewed=stamp(created+dt.timedelta(days=1)) if ratio else "",
                    expenses=[],result=None)
        if ratio:
            for n,row in enumerate(lines):
                eid=str(uuid.uuid4())
                budget["expenses"].append(dict(id=eid,line=n,amount=round(row["qty"]*row["price"]*row["factor"]*ratio),
                   date=min(day,event).isoformat(),detail=row["name"],payee="Demo supplier",by=owner["name"],void="",receipt=False))
        if status=="closed":
            budget["result"]=dict(paid=max(0,paid-1),free=plan["free"],revenue=max(0,paid-1)*fee,
                                  contacts=9 if kind!="general" else 0,notes="Completed. Follow-up scheduled.")
        db.execute("INSERT INTO budgets VALUES (?,?,?,?,?)",(bid,owner["dept"],total,srv.dump(budget),budget["created"]))
        for e in budget["expenses"]:
            db.execute("INSERT INTO expenses VALUES (?,?,NULL,NULL)",(e["id"],bid))
        budgets.append(budget)
    import versions, hr, timesheets, staffwork, monthly
    versions.track(db,people[0],"demo")
    versions.baseline(db)
    for module in (strategy, hr, payroll, feedback, executive, workflow, forms, timesheets, staffwork, monthly):
        module.seed(db,people,budgets)
    # Give each app its own example. These rows exist only in the disposable demo.
    import agents, coursebudget, social
    ceo, trainer, sales, editor = people[:4]
    project = workflow.operate(db, ceo, dict(action="workflow.start", title="Showroom refresh",
        owner=sales["id"], dept=sales["dept"], due=str(day+dt.timedelta(days=10))))
    task = workflow.operate(db, ceo, dict(action="workflow.task", project=project["id"],
        owner=sales["id"], title="Set up the scanner station", due=str(day+dt.timedelta(days=4)),
        checklist=["Choose a desk", "Prepare display models", "Test the demo laptop"]))
    workflow.operate(db, ceo, dict(action="workflow.toggle", step=0, **task))
    course = workflow.operate(db, ceo, dict(action="workflow.start", title="Digital impressions workshop",
        kind="course", starter="en", dept=trainer["dept"], owner=trainer["id"], due=str(day)))
    tasks = [t for t in workflow.state(db,ceo)["tasks"] if t["project"] == course["id"]]
    for task,checked in zip(tasks,(3,2,1,0)):
        saved = workflow.operate(db, ceo, dict(action="workflow.task", id=task["id"], rev=task["rev"],
            title=task["title"], owner=trainer["id"]))
        for step in range(checked):
            saved = workflow.operate(db, ceo, dict(action="workflow.toggle", step=step, **saved))
    coursebudget.operate(db, ceo, dict(action="coursebudget.save", id=course["id"], rev=0,
        income=3600000, received=2900000, lines=[
            dict(title="Instructor",cost=1200000,paid=800000),dict(title="Materials",cost=600000,paid=600000),
            dict(title="Meals",cost=300000,paid=0)]))
    post = social.operate(db, ceo, dict(action="social.save", title="Workshop highlights", rev=0,
        brand="Oyudent LLC", format="Carousel", channel="Facebook", date=str(day), time="17:30",
        owner=editor["id"], project=course["id"], caption="What would you like to practice at our next workshop?"))
    social.operate(db, ceo, dict(action="social.transition", id=post["id"], rev=post["rev"], status="review"))
    # Fictional agreements, a local event and a completed report for the inbox.
    import travel, recap
    for role, name in (("teacher", "Demo instructor"), ("staff", "Demo coordinator")):
        travel.operate(db,ceo,dict(action="travel.save", rev=0, course=course["id"],
            role=role, name=name, company="Oyudent LLC", host="Example training centre",
            location="Seoul, Korea", start=str(day-dt.timedelta(days=1)), end=str(day+dt.timedelta(days=1)),
            recipient="Training director", reportDue=str(day+dt.timedelta(days=6)),
            fee=1200000 if role=="teacher" else 0, airfare="company", lodging="host", allowance="company"))
    event = workflow.operate(db,ceo,dict(action="workflow.start",kind="event",title="Scanner open day",
        due=str(day-dt.timedelta(days=1)), venue="Ulaanbaatar showroom", eventType="Open day",
        capacity=30, dept=sales["dept"],owner=sales["id"],starter="en"))
    coursebudget.operate(db,ceo,dict(action="coursebudget.save",id=event["id"],rev=0,income=0,
        received=0,lines=[dict(title="Refreshments",cost=250000,paid=210000),dict(title="Displays",cost=90000,paid=90000)]))
    recap.operate(db,ceo,dict(action="recap.save",plan=event["id"],rev=0,status="ready",recipient="Sales manager",
        date=str(day-dt.timedelta(days=1)),location="Ulaanbaatar showroom",attendance=26,
        outcomes="Six clinics requested a hands-on demonstration.",lessons="Allow extra time for individual scans.",
        followup="Schedule the six demonstrations.",owner=sales["name"],deadline=str(day+dt.timedelta(days=5))))
    # Only Demo shows fictional confirmed bank transactions.
    import bank
    last = day.replace(day=1) - dt.timedelta(days=1)
    bank.operate(db,ceo,dict(action="bank.confirm",confirmed=True,rows=[
        dict(kind="manual",direction="out",category=category,amount=amount,date=str(date),
             payee=payee,detail=detail,company="Oyudent LLC",reference="DEMO-"+str(n))
        for n,(date,payee,detail,category,amount) in enumerate([
            (day,"Example Space","Showroom rent","rent",750000),
            (day,"Example Dental","Demo supplies","supplies",380000),
            (day,"Example Dental","Practice models","supplies",125000),
            (day,"Example Catering","Training lunch","meals",185000),
            (day,"Example Express","Courier","transport",45000),
            (last,"Example Space","Showroom rent","rent",720000),
            (last,"Example Dental","Training supplies","supplies",480000),
            (last,"Example Utility","Electricity","utilities",120000)])]))
    # A complete example is available on first opening Connect & report in Demo.
    job = agents.operate(db, ceo, dict(action="agents.connect", first="courses",
                                      second="finance", lang="en"))["connection"]
    for _ in range(3):
        job = agents.operate(db, ceo, dict(action="agents.advance", id=job["id"],
                                          rev=job["rev"]))["connection"]
    token=secrets.token_urlsafe(32)
    db.execute("INSERT INTO sessions VALUES(?,?,?)",(srv.digest(token),people[0]["id"],int(time.time())+srv.SESSION_SECONDS))
    return token
