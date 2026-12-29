"""Read an Oyudent CEO JSON export with a locally installed Ollama model. No database access."""
import argparse
import datetime as dt
import http.client
import json
import math
from pathlib import Path

DEFAULT = ("Prepare a short CEO briefing with three priorities, the evidence for each and one question "
           "for the next leadership meeting. Distinguish forecasts from results.")
FIELDS = {
    "budgets":"requests pending requested_pending approved_including_closed recorded_spending over_budget",
    "closed_courses_and_events":"count revenue recorded_costs profit margin_percent attendees contacts",
    "goals":"total met overdue_unfinished mean_progress_percent",
    "current_week":"people submitted blockers mean_confidence",
    "customer_feedback":"responses promoters passives detractors unresolved nps",
    "follow_up":"open open_risks overdue"
}


def validate(report):
    def check(condition):
        if not condition:
            raise ValueError("Select an original Oyudent CEO JSON export.")
    check(isinstance(report,dict) and set(report)==set(FIELDS)|{"schema","currency","scope","as_of"})
    check(report["schema"]=="oyudent-ceo/1" and report["currency"]=="MNT"
          and report["scope"]=="all_time_except_current_week")
    def date(d):
        check(type(d)==str and len(d)==10 and dt.date.fromisoformat(d).isoformat()==d)
    def number(v):
        check(v is None or (type(v) in (float,int) and abs(v)<1e30 and math.isfinite(v)))
    date(report["as_of"])
    for section,keys in FIELDS.items():
        d=report[section]
        check(isinstance(d,dict))
        required=set(keys.split())
        if section=="current_week":
            date(d.get("monday"))
            required.add("monday")
        if section=="customer_feedback":
            required.add("topic_counts")
            topics=d.get("topic_counts")
            check(isinstance(topics,dict) and set(topics)=={"course","service","product","value","other"})
            for value in topics.values():
                number(value)
        check(set(d)==required)
        for k in keys.split():
            number(d[k])
    return report


def call(endpoint, data=None):
    connection=http.client.HTTPConnection("127.0.0.1",11434,timeout=180 if data else 5)
    try:
        payload=json.dumps(data,ensure_ascii=False).encode() if data else None
        connection.request("POST" if data else "GET","/api/"+endpoint,payload,{"Content-Type":"application/json"})
        result=connection.getresponse()
        if result.status!=200:
            raise ValueError("Ollama could not answer. Check the local model and available memory.")
        response=json.loads(result.read(2_000_000))
        if not isinstance(response,dict):
            raise ValueError("Unexpected reply from Ollama.")
        return response
    except (OSError,http.client.HTTPException) as exc:
        raise ValueError("Start Ollama on the host computer at 127.0.0.1:11434 and try again.") from exc
    finally:
        connection.close()


def models():
    return [m["name"] for m in call("tags").get("models",[]) if isinstance(m,dict)
            and isinstance(m.get("name"),str) and "cloud" not in m["name"].lower()
            and not m.get("remote_host") and not m.get("remote_model") and m.get("size",0)>0]


def ask(report,model,question=DEFAULT):
    report=validate(report)
    if model not in models():
        raise ValueError("Select an installed local model. Cloud models are excluded.")
    info=call("show",{"model":model})
    if info.get("remote_host") or info.get("remote_model") or not info.get("model_info"):
        raise ValueError("Cannot confirm a local model. Choose a local installation.")
    result=call("generate",{"model":model,"stream":False,
        "system":"Use only the supplied aggregate data. Currency is MNT. Null means unavailable. "
                 "Course profit uses recorded costs only. Never infer individual pay, customer identities or tax. "
                 "Identify missing evidence and show numbers behind recommendations. No actions are executed.",
        "prompt":json.dumps(report,ensure_ascii=False)+"\nQuestion: "+question[:1200],
        "options":{"temperature":0.15,"num_predict":1600}})
    text=result.get("response","").strip()
    if not text:
        raise ValueError("Empty answer. Try another local model or a shorter question.")
    return text


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("file",nargs="?",type=Path)
    parser.add_argument("--list",action="store_true",help="List available local models")
    parser.add_argument("--model",help="Exact installed model name from --list")
    parser.add_argument("--ask",default=DEFAULT)
    args=parser.parse_args()
    if args.list:
        print("\n".join(models()) or "No installed local models found.")
        return
    if not args.file or args.file.stat().st_size>65536:
        parser.error("Provide a CEO export of up to 64 KB.")
    report=validate(json.loads(args.file.read_text(encoding="utf-8-sig")))
    # With no model, this works completely offline and simply previews the file.
    print(ask(report,args.model,args.ask) if args.model else json.dumps(report,ensure_ascii=False,indent=2))


if __name__=="__main__":
    try:
        main()
    except (OSError,ValueError,RecursionError) as exc:
        raise SystemExit(str(exc))
