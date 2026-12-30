import sys, os, json, base64
sys.path.insert(0,os.getcwd())
import test_server,server,sample_data
app=test_server.AppTests()
app.setUp()
cookie=''
try:
    mode=sys.argv[1]
    if mode in ('personal','devices'):
        app.srv.lan=False
        app.srv.lan_url=''
        app.srv.personal=True
        app.srv.db_file=server.initialize(app.srv.db_file.parent/'personal',personal=True)
        if mode=='devices':
            import computers
            app.srv.live=True
            app.srv.computers=computers.Computers(app.srv.db_file)
            import backup_service
            app.srv.backups=backup_service.BackupService(app.srv.db_file)
            # Mac controls with a fake private network. No sockets or installed CLI.
            from types import SimpleNamespace
            from unittest.mock import Mock
            import link_service as link
            import test_link_service as examples
            link.cli_path=lambda: examples.CLI
            controls=app.srv.link_service=link.LinkService(app.srv.computers)
            link.read_cli=lambda cli,*args: (examples.connected() if args==("status",)
                else (examples.mapping() if controls.gateway else {}))
            def activate(cli,host,login):
                controls.process=Mock()
                controls.process.poll.return_value=None
                controls.gateway=SimpleNamespace(link_host=host,link_login=login,
                    access=link.link_host.BrowserAccess(app.srv.db_file,host,login),
                    shutdown=Mock(),server_close=Mock())
            controls._start=activate
    elif mode=='demo':
        app.srv.lan=False
        app.srv.lan_url=''
        with server.database(app.srv.db_file,write=True) as db:
            app.srv.demo_token=sample_data.populate(db)
    elif mode=='staff':
        cookie=app.staff(app.owner())
    elif mode=='manager':
        app.srv.lan=False
        app.srv.lan_url=''
        app.srv.manager=True
        app.srv.db_file=server.initialize(app.srv.db_file.parent/'manager',manager=True)
        cookie=app.owner()
    else:
        cookie=app.owner()
    for line in sys.stdin:
        req=json.loads(line)
        if mode=='devices' and req['path']=='/qa/pair':
            pair=req['data']
            if pair['kind']=='browser':
                controls.gateway.access.sign_in(pair['code'],'100.111.1.3',True,'Home desktop')
            else:
                app.srv.computers.exchange(dict(action="pair",code=pair['code']))
            print(json.dumps(dict(status=200,body={"ok":True})),flush=True)
            continue
        workbook=req['path'].startswith('/api/payroll.xlsx?') and not req.get('data')
        assert workbook or req['path'] in ('/api/state','/api/action','/api/transfer','/api/revision','/api/time-requests')
        assert not (req.get('data') or {}).get('action','').startswith(('ollama.','agents.generate','agents.summarize','agents.models','agents.explain'))
        reply=app.send(cookie=cookie,**req)
        if reply.cookie: cookie=reply.cookie
        if workbook and reply.status==200:
            print(json.dumps(dict(xlsx=base64.b64encode(reply.body).decode('ascii'),
                                  mime=reply.headers['Content-Type'],status=reply.status)),flush=True)
        else:
            print(json.dumps(dict(body=reply.body,status=reply.status,revision=reply.headers.get("X-Oyudent-Revision"))),flush=True)
finally:
    app.doCleanups()
