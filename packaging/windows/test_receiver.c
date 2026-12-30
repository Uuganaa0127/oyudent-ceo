// Native tests for platform-independent code and an in-memory WinHTTP fixture.
// No Windows calls, external clients or network connections are used.
#include <assert.h>
#include <stdio.h>
#include <string.h>
#include <wchar.h>
#include "common.h"
typedef const wchar_t *String;
typedef void *HANDLE;
typedef intptr_t LP;
typedef unsigned int DWORD;

#include "credential_types.h"
static int remember, stored;
static wchar_t prefs[20], storedTarget[192];
static unsigned char storedBytes[235];
static int CredWriteW(Credential *record,int flags) {
    assert(!flags && record->persist==2 && record->type==1 && record->length<=235);
    memcpy(storedBytes,record->blob,record->length);
    wcscpy(storedTarget,record->target);
    stored=record->length;
    return 1;
}
static int CredReadW(String target,int type,int flags,Credential **item) {
    static Credential entry;
    static unsigned char copy[235];
    assert(!flags && type==1);
    if (!stored || wcscmp(target,storedTarget)) return 0;
    memcpy(copy,storedBytes,stored);
    entry.blob=copy;
    entry.length=stored;
    *item=&entry;
    return 1;
}
static int CredDeleteW(String target,int type,int flags) {
    assert(!flags && type==1);
    if (!stored || wcscmp(target,storedTarget)) return 0;
    stored=0;
    return 1;
}
static void CredFree(Credential *item) {
    assert(!*item->blob);
}
static int WritePrivateProfileStringW(String section,String key,String value,String file) {
    assert(!wcscmp(section,L"Link") && !wcscmp(key,L"Host") && !wcscmp(value,L"mac.one.ts.net") && file==prefs);
    return 1;
}
static uint64_t clockSeconds=1800000000;
static int aborting, runKind, sent, checked, shows, polls, failures, waits;
static String currentPath;
static HANDLE window, cancel;
static wchar_t aiHost[]=L"mac.one.ts.net";
static char pairing[8], model[181], sentJSON[70000], response[70000];
static size_t offset;
#define NOTE 10
#define STOPPED 11
#define CODE "OYU1.home.1234567890123456789012345678901234567890123"
#define TASK "{\"id\":\"2add85e8-a844-4170-a3c5-78f1fa34c914\",\"lang\":\"en\"," \
             "\"source\":\"mac\",\"target\":\"home\",\"agent\":\"projects\",\"created\":1799999998," \
             "\"date\":\"2026-11-30\",\"facts\":[{\"label\":\"Steps complete\",\"value\":\"4 / 6\"}]"
static void clear(void *data,size_t n) { memset(data,0,n); }
static void PostMessageW(HANDLE hwnd,int msg,int unused,LP s) {
    (void)hwnd; (void)unused; assert(s && (msg==NOTE || msg==STOPPED));
}
static void GetSystemTimeAsFileTime(uint64_t *v) { *v=(clockSeconds+11644473600ULL)*10000000; }
static int WaitForSingleObject(HANDLE h,DWORD ms) {
    (void)h;
    if (ms==8000) aborting=1;
    if (ms>=15000) {
        assert(ms==(waits==0 ? 15000 : waits==1 ? 30000 : 60000));
        waits++;
    }
    return aborting ? 0 : 258;
}
static int dummy[3];
static HANDLE WinHttpOpen(String a,int direct,void *b,void *c,int d) {
    assert(a && direct==1 && !b && !c && !d); return dummy;
}
static int WinHttpSetTimeouts(HANDLE h,int a,int b,int c,int d) {
    return h==dummy && a>0 && b>0 && c>0 && d>0;
}
static HANDLE WinHttpConnect(HANDLE h,String host,int port,int flags) {
    assert(h==dummy && !flags);
    assert((!wcscmp(host,aiHost) && port==443) || (!wcscmp(host,L"127.0.0.1") && port==11434));
    return dummy+1;
}
static HANDLE WinHttpOpenRequest(HANDLE h,String method,String path,void *proto,void *ref,void *accept,int flags) {
    assert(h==dummy+1 && !proto && !ref && !accept);
    assert(!wcscmp(method,!wcscmp(path,L"/api/tags") ? L"GET" : L"POST"));
    assert(flags==(!wcscmp(path,L"/link-agent") ? 0x00800000 : 0));
    currentPath=path; checked=0;
    return dummy+2;
}
static int WinHttpSetOption(HANDLE req,int opt,DWORD *flags,DWORD size) {
    checked=req==dummy+2 && opt==63 && *flags==7 && size==4;
    return checked;
}
static int WinHttpSendRequest(HANDLE req,String content,DWORD n,char *body,DWORD len,DWORD total,int flags) {
    assert(req==dummy+2 && checked && len==total && !flags && content && n==0xffffffff);
    assert(body ? strlen(body)==len : !len);
    offset=0;
    if (!wcscmp(currentPath,L"/api/tags")) {
        strcpy(response,"{\"models\":[{\"name\":\"tiny:1\",\"size\":100}]}");
    } else if (!wcscmp(currentPath,L"/api/show")) {
        shows++;
        assert(same(body,"{\"model\":\"tiny:1\"}"));
        strcpy(response,runKind==2 && shows==2 ?
            "{\"model_info\":{\"size\":100},\"remote_host\":\"example.com\"}" :
            "{\"model_info\":{\"size\":100}}");
    } else if (!wcscmp(currentPath,L"/api/generate")) {
        assert(runKind==1 && shows==2 && strstr(body,"4 / 6") && strstr(body,"my question"));
        assert(!strstr(body,"OYU1.") && !strstr(body,"2add85e8"));
        strcpy(response,"{\"response\":\"Review\\n\\u041e\\u043a \\ud83d\\udc69\"}");
    } else {
        assert(!wcscmp(currentPath,L"/link-agent"));
        if (strstr(body,"\"action\":\"pair\"")) {
            assert(runKind!=5);
            assert(same(body,"{\"action\":\"pair\",\"code\":\"012348\"}"));
            strcpy(response,"{\"ok\":true,\"code\":\"" CODE "\"}");
        } else if (strstr(body,"\"action\":\"poll\"")) {
            assert(strstr(body,CODE));
            if (polls++) strcpy(response,"{\"ok\":true,\"task\":null}");
            else if (!runKind) strcpy(response,"{\"ok\":true,\"task\":" TASK "}}");
            else strcpy(response,"{\"ok\":true,\"task\":" TASK ",\"question\":\"my question\"}}");
        } else {
            assert(strstr(body,"\"action\":\"reply\"") && strstr(body,CODE));
            if (!runKind && !failures++) return 0; // First reply fails. Retry the same result.
            if (runKind==6) {
                if (!failures) strcpy(sentJSON,body);
                assert(same(sentJSON,body)); // No duplicate model call or regenerated reply.
                failures++;
                if (failures<=4) {
                    strcpy(response,"{}");
                    return 1;
                }
            }
            strcpy(sentJSON,body); sent++;
            strcpy(response,"{\"ok\":true}");
        }
    }
    return 1;
}
static int WinHttpReceiveResponse(HANDLE req,void *unused) { return req==dummy+2 && !unused; }
static int WinHttpQueryHeaders(HANDLE h,int flags,void *name,DWORD *code,DWORD *size,void *idx) {
    assert(h==dummy+2 && flags==(0x20000000|19) && !name && *size==4 && !idx);
    *code=runKind==3 ? 302 : runKind==7 ? 403 : runKind==6 && failures>=1 && failures<=4 ?
        (failures==1 ? 503 : failures==2 ? 408 : 429) : 200;
    return 1;
}
static int WinHttpReadData(HANDLE h,char *out,size_t capacity,DWORD *got) {
    size_t n=strlen(response)-offset;
    assert(h==dummy+2);
    if (n>33) n=33;
    assert(n<capacity);
    memcpy(out,response+offset,n); offset+=n; *got=(DWORD)n;
    return 1;
}
static void WinHttpCloseHandle(HANDLE h) { assert(h); }
#include "receiver.h"

static void basic(void) {
    char buf[512];
    wchar_t host[160];
    assert(hostname(" HTTPS://Mac.Owner.ts.net/ ",host) && !wcscmp(host,L"mac.owner.ts.net"));
    assert(narrow(host,buf,sizeof(buf)) && same(buf,"mac.owner.ts.net"));
    const char *bad[]={"","a","http://x.y.ts.net","https://mail.com","x.y.ts.net.evil",
        "x.y.ts.net:443","x.y.ts.net/#","x.y.ts.net/%0a","a@b.c.ts.net","a:b@c.d.ts.net",
        ".y.ts.net","a-.b.ts.net","x..ts.net","-x.y.ts.net","x.y.ts.net\\disallowed"};
    for (size_t i=0; i<COUNT(bad); i++) assert(!hostname(bad[i],host));
    assert(validPin("005211") && !validPin("00000") && !validPin("12ab12"));
    assert(validModel("test:latest") && !validModel("model:CLOUD") && !validModel("z x"));
    assert(device(CODE) && !device("OYU1.home.1234") && !device(NULL));
    assert(day("2024-02-29") && !day("2026-02-29") && !day("2026-04-31"));
    assert(fraction("0 / 1") && !fraction("2 / 1") && !fraction("0 / 0") && !fraction("03 / 5"));
    Node nodes[120];
    char status[]="{\"Self\":{\"UserID\":12},\"Peer\":{"
        "\"stranger\":{\"UserID\":13,\"Online\":true,\"OS\":\"macOS\",\"DNSName\":\"x.b.ts.net.\"},"
        "\"own\":{\"UserID\":12,\"Online\":true,\"OS\":\"macOS\",\"DNSName\":\"a.b.ts.net.\"}}}";
    Node *v=parse(status,nodes,COUNT(nodes));
    assert(suggestMac(v,host) && !wcscmp(host,L"a.b.ts.net"));
    get(get(get(v,"Peer"),"stranger"),"UserID")->number=12;
    assert(!suggestMac(v,host));
    char duplicate[]="{\"k\":1,\"k\":2}",badString[]="{\"x\":\"\\u0000\"}",badEscape[]="{\"k\":\"\\uD800\"}";
    assert(!parse(duplicate,nodes,COUNT(nodes)) && !parse(badString,nodes,COUNT(nodes)) &&
           !parse(badEscape,nodes,COUNT(nodes)));
    char packet[]=TASK "}";
    v=parse(packet,nodes,COUNT(nodes));
    Buffer sum=BUF(buf);
    assert(validate(v,"home",clockSeconds,&sum));
    assert(!validate(v,"work",clockSeconds,&sum));
    assert(!validate(v,"home",clockSeconds+86400,&sum));
    get(get(v,"facts")->child,"label")->string="Account number";
    assert(!validate(v,"home",clockSeconds,&sum));
}

int main(void) {
    basic();
    for (runKind=0; runKind<=7; runKind++) {
        aborting=sent=shows=polls=failures=waits=0;
        strcpy(pairing,"012348");
        strcpy(model,runKind==1 || runKind==2 ? "tiny:1" : "");
        remember=runKind==4 || runKind==5;
        if (runKind==5) {
            assert(stored && !recall(L"elsewhere.one.ts.net",session.token,model));
            assert(recall(aiHost,session.token,model));
            assert(same(session.token,CODE) && !*model);
            pairing[0]=0;
        } else assert(!stored);
        receiveTasks(NULL);
        assert(!pairing[0] && !session.token[0] && !session.in[0]);
        if (runKind==3 || runKind==7) { assert(!sent && !polls && !waits); continue; }
        assert(sent==1 && polls==2);
        if (!runKind) assert(failures==2 && waits==1);
        if (runKind==6) { assert(waits==4 && failures==5); continue; }
        if (runKind==5) {
            assert(stored && forget(aiHost) && !recall(aiHost,session.token,model));
        } else puts(sentJSON);
    }
}
