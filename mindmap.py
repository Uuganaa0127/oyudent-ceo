"""Per-account annotations on live module branches. Live business records stay in their own tables."""
import json
import uuid
import server as srv

SCHEMA = """
CREATE TABLE IF NOT EXISTS personal_map (
    owner TEXT PRIMARY KEY REFERENCES accounts(id),
    data TEXT NOT NULL
);
"""
ROOTS = ("strategy","finance","delivery","customers","team","planning","courses","monthly","events")
OWNER_ROOTS = ("salary","agents")


def roots(user):
    allowed = set(ROOTS)
    if user["admin"] and not user.get("manager"):
        allowed.update(OWNER_ROOTS)
    return allowed


def _document(db,user):
    row = db.execute("SELECT data FROM personal_map WHERE owner=?", (user["id"],)).fetchone()
    return json.loads(row[0]) if row else dict(rev=0, notes=[], links=[], layout={})


def _visible(doc,user):
    # Notes are appended after their parents. Preserve hidden branches on disk
    # if an account later loses access to the owner-only tools.
    keys = roots(user)
    for note in doc["notes"]:
        if note["parent"] in keys:
            keys.add(note["id"])
    return keys


def state(db,user):
    doc = _document(db,user)
    keys = _visible(doc,user)
    return dict(rev=doc["rev"],
                notes=[n for n in doc["notes"] if n["id"] in keys],
                links=[edge for edge in doc["links"] if all(k in keys for k in edge)],
                layout={k:v for k,v in doc["layout"].items() if k in keys})


def operate(db,user,body):
    doc = _document(db,user)
    srv.check(srv.amount(body,"rev")==doc["rev"], "Map changed. Refresh before editing.",409)
    action = body["action"]
    keys = _visible(doc,user)
    parent = {n["id"]:n for n in doc["notes"] if n["id"] in keys}
    def node(key):
        value = srv.field(body,key,limit=40)
        srv.check(value in keys,"Choose a map branch.")
        return value
    result = {}
    if action=="mindmap.add":
        srv.check(len(doc["notes"])<250,"Up to 250 personal notes.")
        pid=node("parent")
        ancestor,depth=pid,1
        while ancestor in parent:
            ancestor=parent[ancestor]["parent"]
            depth+=1
        srv.check(depth<=6, "Use up to six levels of subtopics.")
        key=str(uuid.uuid4())
        doc["notes"].append(dict(id=key,parent=pid,title=srv.field(body,"title",limit=96),
            detail=srv.field(body,"detail",False,1200),done=False))
        result["id"]=key
    elif action in ("mindmap.edit","mindmap.toggle","mindmap.remove"):
        key=srv.uid(body)
        srv.check(key in parent,"Note not found.",404)
        item=parent[key]
        if action=="mindmap.edit":
            item.update(title=srv.field(body,"title",limit=96),detail=srv.field(body,"detail",False,1200))
        elif action=="mindmap.toggle":
            item["done"]=not item["done"]
        else:
            srv.check(not any(n["parent"]==key for n in parent.values()), "Remove child topics first.")
            doc["notes"].remove(item)
            doc["layout"].pop(key,None)
            doc["links"]=[edge for edge in doc["links"] if key not in edge]
    elif action=="mindmap.link":
        a,b=node("a"),node("b")
        srv.check(a!=b,"Choose two different branches.")
        pair=sorted([a,b])
        if pair in doc["links"]:
            doc["links"].remove(pair)
        else:
            srv.check(len(doc["links"])<500,"Too many connections.")
            doc["links"].append(pair)
    elif action=="mindmap.move":
        key=node("id")
        doc["layout"][key]=[srv.amount(body,"x",132,868),srv.amount(body,"y",60,390)]
    elif action=="mindmap.reset":
        doc["layout"]={k:v for k,v in doc["layout"].items() if k not in keys}
    else:
        raise srv.Problem("Unknown map action.")
    doc["rev"]+=1
    db.execute("INSERT OR REPLACE INTO personal_map(owner,data) VALUES(?,?)",(user["id"],srv.dump(doc)))
    return {**result,"rev":doc["rev"]}
