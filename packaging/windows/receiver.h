#include "packets.h"
#include "credentials.h"

// Single, opt-in foreground session. The UI owns aiHost and model and disables
// editing them until the worker has wiped its memory and posted STOPPED.
typedef struct {
    char token[54], out[60000], summary[4000], prompt[9600], in[100001], ollama[2000001];
    Node macPool[256], localPool[24000];
} Session;
static Session session;
static String stopped=L"Stopped. Unpair on the Mac before creating a new AI code.";
static String badPair=L"Pairing failed. Verify the Mac address and use a new AI code from Computers.";
static String failed=L"Unexpected reply. Verify the address, check the Mac and pair again.";
static void note(String s) { PostMessageW(window,NOTE,0,(LP)s); }
static int canceled(void) { return WaitForSingleObject(cancel,0)==0; }
static uint64_t now(void) {
    uint64_t ticks; GetSystemTimeAsFileTime(&ticks);
    return ticks/10000000-11644473600ULL;
}

// Direct connections with the system certificate verifier. Disable redirects,
// cookies and automatic authentication on both local and private requests.
static DWORD request(String localPath,char *body,char *output,DWORD cap) {
    if (canceled()) return 0;
    HANDLE http=WinHttpOpen(L"Oyudent-Link/3.0",1,NULL,NULL,0), server=NULL, req=NULL;
    DWORD result=0,code=0,size=sizeof(code), disabled=1|2|4,used=0;
    if (!http || !WinHttpSetTimeouts(http,8000,8000,15000,localPath?180000:20000)) goto finish;
    server=WinHttpConnect(http,localPath?L"127.0.0.1":aiHost,localPath?11434:443,0);
    if (!server) goto finish;
    req=WinHttpOpenRequest(server,body ? L"POST" : L"GET",localPath?localPath:L"/link-agent",
                           NULL,NULL,NULL,localPath ? 0 : 0x00800000);
    DWORD bytes=body?(DWORD)sizeOf(body):0;
    if (!req || !WinHttpSetOption(req,63,&disabled,sizeof(disabled)) || canceled() ||
        !WinHttpSendRequest(req,L"Content-Type: application/json\r\n",0xffffffff,body,bytes,bytes,0) ||
        !WinHttpReceiveResponse(req,NULL) ||
        !WinHttpQueryHeaders(req,0x20000000|19,NULL,&code,&size,NULL)) goto finish;
    if (code!=200) { result=code; goto finish; }
    while (!canceled()) {
        DWORD got=0;
        if (!WinHttpReadData(req,output+used,cap-used,&got)) goto finish;
        if (got>=cap-used) { result=413; goto finish; }
        if (!got) { output[used]=0; result=200; break; }
        for (DWORD i=0;i<got;i++) if (!output[used+i]) { result=400; goto finish; }
        used+=got;
    }
finish:
    if (req) WinHttpCloseHandle(req);
    if (server) WinHttpCloseHandle(server);
    if (http) WinHttpCloseHandle(http);
    return result;
}
static Node *local(String path,Buffer *body) {
    if (body && body->bad) return NULL;
    if (request(path,body?body->data:NULL,session.ollama,sizeof(session.ollama))!=200) return NULL;
    return parse(session.ollama,session.localPool,COUNT(session.localPool));
}
static int localModel(void) {
    Node *names=get(local(L"/api/tags",NULL),"models");
    if (!is(names,'[')) return 0;
    int found=0;
    for (Node *row=names->child;row;row=row->next) {
        if (!same(field(row,"name"),model)) continue;
        Node *size=get(row,"size");
        if (get(row,"remote_host") || get(row,"remote_model") || !is(size,'i') || !size->number) return 0;
        found=1;
    }
    if (!found) return 0;
    Buffer b=BUF(session.out);
    add(&b,"{\"model\":"); quote(&b,model); put(&b,'}');
    Node *desc=local(L"/api/show",&b), *info=get(desc,"model_info");
    return !get(desc,"remote_host") && !get(desc,"remote_model") && is(info,'{') && info->child;
}
static const char *generate(int mn,const char *question) {
    if (!localModel()) return NULL;
    Buffer prompt=BUF(session.prompt);
    add(&prompt,session.summary); put(&prompt,'\n');
    add(&prompt,question ? question : "What are the top priorities and the supporting counts?");
    if (prompt.bad) return NULL;
    Buffer b=BUF(session.out);
    add(&b,"{\"model\":"); quote(&b,model);
    add(&b,",\"stream\":false,\"options\":{\"temperature\":0.15,\"num_predict\":1400},"
        "\"system\":\"Use only the supplied aggregate counts. Never infer payroll, tax or identities. "
        "Return a concise text review, no actions. Write in ");
    add(&b,mn?"Mongolian":"English"); add(&b,".\",\"prompt\":");
    quote(&b,prompt.data); put(&b,'}');
    const char *answer=field(local(L"/api/generate",&b),"response");
    return plain(answer,6000) ? answer : NULL;
}
static int handleTask(Node *task,const char *peer,Buffer *body) {
    Buffer summary=BUF(session.summary);
    const Schema *schema=validate(task,peer,now(),&summary);
    if (!schema) return 0;
    int mn=same(schema->lang,"mn"), ok=1;
    const char *question=field(task,"question"),*answer=summary.data;
    if (*model) {
        note(L"Reviewing counts with your local model…");
        answer=generate(mn,question);
        if (!answer) {
            answer=mn ? "Дотоод AI тайланг боловсруулж чадсангүй." :
                        "The local model could not complete this review.";
            ok=0;
        }
    } else if (question) {
        answer=mn ? "Асуултад хариулахын тулд тухайн компьютер дээр дотоод загвар сонгоно уу." :
                    "Select a local model on the receiving computer and resend your question.";
        ok=0;
    }
    *body=BUF(session.out);
    reply(body,session.token,peer,field(task,"id"),schema,now(),answer,model,ok);
    return !body->bad;
}
static Node *result(void) {
    Node *v=parse(session.in,session.macPool,COUNT(session.macPool));
    return is(get(v,"ok"),'t') ? v : NULL;
}
static String runSession(void) {
    if (*model && !localModel())
        return L"Use the exact name of an installed local Ollama model, including its tag, or leave it blank.";
    Buffer body=BUF(session.out);
    DWORD statusCode;
    const char *peer=device(session.token);
    if (!peer) {
        add(&body,"{\"action\":\"pair\",\"code\":"); quote(&body,pairing); put(&body,'}');
        statusCode=request(NULL,body.data,session.in,sizeof(session.in));
        clear(pairing,sizeof(pairing));
        if (statusCode!=200) return badPair;
        const char *token=field(result(),"code");
        peer=device(token);
        if (!peer) return badPair;
        memcpy(session.token,token,sizeof(session.token));
    }
    String connected=same(peer,"home") ? L"Home PC connected. Waiting for reviews from the Mac." :
                                           L"Work PC connected. Waiting for reviews from the Mac.";
    String finish=stopped;
    int rememberPending=remember;
    int sending=0, misses=0;
    while (!canceled()) {
        if (!sending) {
            body=BUF(session.out);
            add(&body,"{\"action\":\"poll\",\"code\":"); quote(&body,session.token);
            add(&body,",\"model\":"); quote(&body,model); put(&body,'}');
        }
        if (body.bad) return failed;
        statusCode=request(NULL,body.data,session.in,sizeof(session.in));
        if (!statusCode || statusCode>=500 || statusCode==408 || statusCode==429) {
            if (misses<3) misses++;
            note(misses==1 ? L"Mac unavailable. Retrying in 15 seconds…" :
                misses==2 ? L"Check Tailscale on both computers. Retrying in 30 seconds…" :
                L"Keep the Mac awake and sharing turned on. Retrying each minute. Select Stop to cancel.");
            WaitForSingleObject(cancel,misses==1 ? 15000 : misses==2 ? 30000 : 60000);
            continue;
        }
        misses=0;
        if (statusCode==401 || statusCode==403) return L"AI access ended. Pair again on the Mac.";
        if (statusCode==409 && sending) { sending=0; continue; }
        if (statusCode!=200) return failed;
        Node *data=result();
        if (!data) return failed;
        if (rememberPending) {
            rememberPending=0;
            if (save(aiHost,session.token,model)) {
                finish=L"Stopped. Start with a blank code to reconnect, or choose Forget to remove this saved pairing.";
                if (!WritePrivateProfileStringW(L"Link",L"Host",aiHost,prefs))
                    connected=L"AI paired. This PC could not remember the Mac address for automatic reconnection.";
            } else connected=L"Connected for this session. Windows could not save these pairing details.";
        }
        if (sending) {
            sending=0;
            note(L"Review returned to the Mac. Waiting for another task.");
            WaitForSingleObject(cancel,2000);
        } else {
            Node *task=get(data,"task");
            if (is(task,'n')) {
                note(connected);
                WaitForSingleObject(cancel,8000);
            } else if (!handleTask(task,peer,&body)) {
                return L"Invalid or expired task. Check the clock on both computers and pair again.";
            } else sending=1;
        }
    }
    return finish;
}
static DWORD receiveTasks(void *unused) {
    (void)unused;
    String message=runSession();
    clear(pairing,sizeof(pairing)); clear(&session,sizeof(session));
    PostMessageW(window,STOPPED,0,(LP)message);
    return 0;
}
