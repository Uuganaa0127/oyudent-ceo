"""Bounded, aggregate-only device reviews. Pairing and transport live elsewhere."""
import datetime as dt
import re

import agents


_DEVICES = ("mac", "home", "work")
_JOB = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}")
_REQUEST = {"id", "source", "target", "created", "agent", "lang", "date", "facts"}
_RESPONSE = {"id", "source", "target", "created", "agent", "text", "model", "ok"}
_STEPS = ("Steps complete", "Гүйцэтгэсэн алхам")
_PROGRESS = (_STEPS, ("Open tasks", "Нээлттэй ажил"), ("Overdue tasks", "Хоцорсон ажил"))
# This list deliberately does not follow additions to agents._report automatically.
# New labels, bank totals, free text, links and source records stay on the sender.
_COUNTS = {
    "ceo": (
        ("Open this month", "Энэ сард нээлттэй"),
        ("Overdue across months", "Нийт хоцорсон"),
        ("Pending decisions", "Шийдвэр хүлээж буй"),
    ),
    "hr": (
        ("Active employees", "Идэвхтэй ажилтан"),
        ("Leave requests", "Чөлөөний хүсэлт"),
        ("Timesheets to review", "Хянах цагийн бүртгэл"),
    ),
    "finance": (
        ("Open budgets", "Нээлттэй төсөв"),
        ("Over budget", "Хэтэрсэн төсөв"),
        ("Payroll drafts this month", "Энэ сарын цалингийн ноорог"),
        ("Open salary advances", "Олгоогүй урьдчилгаа цалин"),
        ("Recurring bills this month", "Энэ сарын тогтмол зардал"),
        ("Bills with a balance", "Үлдэгдэлтэй төлбөр"),
        ("Pending budgets", "Хүлээгдэж буй төсөв"),
    ),
    "projects": (("Active projects", "Идэвхтэй төсөл"), *_PROGRESS),
    "courses": (("Active courses", "Идэвхтэй сургалт"), *_PROGRESS),
    "events": (("Active events", "Идэвхтэй арга хэмжээ"), *_PROGRESS),
    "social": (
        ("In review", "Хянаж буй"),
        ("Scheduled", "Товлосон"),
        ("Past due", "Хоцорсон"),
    ),
}


def _require(condition):
    if not condition:
        raise ValueError("Invalid or expired agent packet.")


def _check_header(packet, fields, source, target, now):
    _require(type(packet) is dict and packet.keys() == fields)
    _require(type(packet["id"]) is str and _JOB.fullmatch(packet["id"]))
    _require(type(source) is str and type(target) is str and source != target)
    _require(source in _DEVICES and target in _DEVICES)
    _require(packet["source"] == source and packet["target"] == target)
    _require(type(packet["agent"]) is str and packet["agent"] in _COUNTS)
    created = packet["created"]
    _require(type(now) is int and type(created) is int and created >= 0 and 0 <= now-created < 86400)


def _labels(report):
    _require(type(report) is dict and type(report.get("agent")) is str and report["agent"] in _COUNTS)
    _require(report.get("lang") in ("en", "mn") and type(report.get("facts")) is list)
    lang = 1 if report["lang"] == "mn" else 0
    return {names[lang] for names in _COUNTS[report["agent"]]}


def validate_request(packet, source, target, now):
    """Check the authenticated request and the expected routing supplied by the caller."""
    fields = _REQUEST | {"question"} if isinstance(packet, dict) and "question" in packet else _REQUEST
    _check_header(packet, fields, source, target, now)
    if "question" in packet:
        _require(_plain(packet["question"], 1200))
    day = packet["date"]
    _require(type(day) is str and len(day) == 10 and dt.date.fromisoformat(day).isoformat() == day)
    labels = _labels(packet)
    _require(0 < len(packet["facts"]) <= len(labels))
    for fact in packet["facts"]:
        _require(type(fact) is dict and fact.keys() == {"label", "value"})
        label, value = fact["label"], fact["value"]
        _require(type(label) is str and label in labels)
        labels.remove(label)
        if label in _STEPS:
            _require(type(value) is str and re.fullmatch(r"(0|[1-9][0-9]{0,8}) / [1-9][0-9]{0,8}", value))
            done, total = map(int, value.split(" / "))
            _require(done <= total)
        else:
            _require(type(value) is int and 0 <= value <= 999_999_999)
    return packet


def make_request(report, job_id, source, target, now, question=""):
    """Copy just the reviewed count fields, even if the upstream report changes."""
    labels = _labels(report)
    facts = []
    for fact in report["facts"]:
        _require(type(fact) is dict and type(fact.get("label")) is str)
        if fact["label"] in labels:
            facts.append({"label": fact["label"], "value": fact.get("value")})
    packet = dict(id=job_id, source=source, target=target, created=now, agent=report["agent"],
                  lang=report["lang"], date=report.get("date"), facts=facts)
    if question:
        packet["question"] = question
    return validate_request(packet, source, target, now)


def _plain(value, limit):
    return (type(value) is str and 0 < len(value) <= limit and bool(value.strip())
            and all(c.isprintable() or c in "\n\r\t" for c in value))


def _check_model(model):
    _require(type(model) is str and (not model or (_plain(model, 240) and model.isprintable())))


def validate_response(packet, source, target, now):
    """The source here is the processor. The caller must also match a pending job."""
    _check_header(packet, _RESPONSE, source, target, now)
    _check_model(packet["model"])
    _require(type(packet["ok"]) is bool and _plain(packet["text"], 6000))
    return packet


def make_response(request, model, now):
    """Use the processor's local model choice, or produce a deterministic count summary."""
    _require(type(request) is dict)
    validate_request(request, request.get("source"), request.get("target"), now)
    _check_model(model)
    agent, lang = request["agent"], request["lang"]
    title = agents.TITLES[agent][1 if lang == "mn" else 0]
    ok = True
    if not model and request.get("question"):
        ok = False
        text = ("Асуултад хариулахын тулд тухайн компьютер дээр дотоод загвар сонгоно уу." if lang == "mn"
                else "Select a local model on the receiving computer and resend your question.")
    elif not model:
        lines = [title + " · " + request["date"]]
        lines.extend(f"{r['label']} · {r['value']}" for r in request["facts"])
        text = "\n".join(lines)
    else:
        # The social generator normally creates a caption. Device reviews only analyze counts.
        report = dict(agent="ceo" if agent == "social" else agent, title=title, lang=lang,
                      model=model, date=request["date"], prompt=request.get("question", ""), facts=request["facts"])
        try:
            answer = agents.generate({"report": report})["report"]["answer"]
            _require(type(answer) is str)
            text = answer.strip()[:6000]
            _require(_plain(text, 6000))
        except Exception:
            # Provider exceptions may include local paths, prompts or configuration.
            ok = False
            text = ("Дотоод AI тайланг боловсруулж чадсангүй." if lang == "mn"
                    else "The local model could not complete this review.")
    packet = dict(id=request["id"], source=request["target"], target=request["source"],
                  created=now, agent=agent, text=text, model=model, ok=ok)
    return validate_response(packet, packet["source"], packet["target"], now)
