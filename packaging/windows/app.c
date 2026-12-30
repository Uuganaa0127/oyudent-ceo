// Oyudent Link for Windows x64. Same image is both the installer and the launcher.
#include "win.h"
#include "common.h"

void *memset(void *dst, int c, size_t n) {
    unsigned char *d=dst;
    while (n--) *d++=(unsigned char)c;
    return dst;
}
void *memcpy(void *dst, const void *src, size_t n) {
    char *d=dst; const char *s=src;
    while (n--) *d++=*s++;
    return dst;
}
static void clear(void *data, size_t size) {
    volatile unsigned char *v=data;
    while (size--) *v++=0;
}
static int append(W *buf, size_t length, String s) {
    size_t n=0;
    while (n<length && buf[n]) n++;
    while (*s && n+1<length) buf[n++]=*s++;
    if (n>=length || *s) return 0;
    buf[n]=0;
    return 1;
}
#define APPEND(buf,s) append(buf,COUNT(buf),s)
#define TITLE L"Oyudent Link"
static W folder[260], installed[260], prefs[260], desk[260], module[32768];
static int shortcut(void) {
    static const Guid cls={0x21401,0,0,{192,0,0,0,0,0,0,70}};
    static const Guid linkID={0x214f9,0,0,{192,0,0,0,0,0,0,70}};
    static const Guid fileID={0x10b,0,0,{192,0,0,0,0,0,0,70}};
    Com *link=NULL,*file=NULL;
    if (SHGetFolderPathW(NULL,16|0x8000,NULL,0,desk) || !APPEND(desk,L"\\Oyudent Link.lnk") ||
        CoCreateInstance(&cls,NULL,1,&linkID,&link)<0) return 0;
    typedef int (*SetString)(Com *,String);
    typedef int (*Query)(Com *,const Guid *,Com **);
    typedef int (*Save)(Com *,String,BOOL);
    typedef DWORD (*Release)(Com *);
    int ok=((SetString)link->v[20])(link,installed)>=0 &&
           ((SetString)link->v[9])(link,folder)>=0 &&
           ((Query)link->v[0])(link,&fileID,&file)>=0 &&
           ((Save)file->v[6])(file,desk,1)>=0;
    if (file) ((Release)file->v[2])(file);
    ((Release)link->v[2])(link);
    return ok;
}
static String install(void) {
    DWORD len=GetModuleFileNameW(NULL,module,COUNT(module));
    if (!len || len>=COUNT(module) || SHGetFolderPathW(NULL,28|0x8000,NULL,0,folder) ||
        !APPEND(folder,L"\\Programs")) return L"Cannot locate your Windows user folder.";
    CreateDirectoryW(folder,NULL);
    if (!APPEND(folder,L"\\Oyudent Link") || !APPEND(installed,folder) ||
        !APPEND(installed,L"\\Oyudent Link.exe") || !APPEND(prefs,folder) ||
        !APPEND(prefs,L"\\Link.ini")) return L"Your Windows user folder path is too long.";
    CreateDirectoryW(folder,NULL);
    if (!lstrcmpiW(module,installed)) return NULL;
    if (!CopyFileW(module,installed,0))
        return L"Cannot install Oyudent Link. Close any open copy and try again.";
    if (!shortcut()) MessageBoxW(NULL,L"Installed, but no desktop shortcut was created. Open Oyudent Link.exe in %LocalAppData%\\Programs\\Oyudent Link.",TITLE,48);
    return NULL;
}

enum { OPEN=101, RECEIVER=102, START=103, HOST=104, CODE=105, MODEL=106, REMEMBER=107, FORGET=108, FIND=109,
       DISCOVERED=0x8001, NOTE=0x8002, STOPPED=0x8003 };
static HANDLE instance, bg, accent, secondary, down, normal, bold, heading;
static HWND window, address, intro, status, connectButton, aiButton, aiCode, aiModel, aiStart;
static HWND aiRemember, aiForget, findButton;
static int remember, expanded, finding;
static HANDLE cancel;
static int dpi=96, active=0;
static W suggestion[160], aiHost[160];
static char pairing[8], model[181];

static DWORD found(String message) {
    PostMessageW(window,DISCOVERED,0,(LP)message);
    return 0;
}

// A fixed, absolute CLI path and read-only command. No shell or search path lookup.
// Read for at most a few seconds and never block the UI if Tailscale is unavailable.
static DWORD discover(void *unused) {
    (void)unused;
    static W path[260], line[300];
    static char data[1024*1024];
    static Node nodes[20000];
    path[0]=line[0]=suggestion[0]=0;
    String unavailable=L"Check that Tailscale is open on this PC, then select Find Mac again.";
    if (SHGetFolderPathW(NULL,38,NULL,0,path) || !APPEND(path,L"\\Tailscale\\tailscale.exe") ||
        GetFileAttributesW(path)==0xffffffff || !APPEND(line,L"\"") || !APPEND(line,path) ||
        !APPEND(line,L"\" status --json"))
        return found(L"Install Tailscale and sign in on both computers, or enter the private Mac address manually.");
    HANDLE rd=NULL,wr=NULL;
    Security sa={sizeof(sa),NULL,1};
    if (!CreatePipe(&rd,&wr,&sa,0)) return found(unavailable);
    Startup startup={.size=sizeof(startup),.flags=0x100,.out=wr,.err=wr};
    Process process={0};
    int ok=SetHandleInformation(rd,1,0) &&
        CreateProcessW(path,line,NULL,NULL,1,0x08000000,NULL,NULL,&startup,&process);
    CloseHandle(wr);
    if (ok) {
        CloseHandle(process.thread);
        DWORD used=0;
        for (int i=0; i<400; i++) {
            DWORD bytes=0,received=0;
            if (!PeekNamedPipe(rd,NULL,0,NULL,&bytes,NULL)) break;
            if (bytes) {
                if (bytes>=sizeof(data)-used || !ReadFile(rd,data+used,bytes,&received,NULL)) break;
                used+=received;
            } else if (WaitForSingleObject(process.process,15)==0) {
                if (!PeekNamedPipe(rd,NULL,0,NULL,&bytes,NULL) || !bytes) break;
            }
        }
        CloseHandle(process.process);
        Node *statusJSON=parse(data,nodes,COUNT(nodes));
        if (same(field(statusJSON,"BackendState"),"Running")) {
            if (suggestMac(statusJSON,suggestion)) unavailable=NULL;
            else unavailable=L"Could not pick one online Mac. Copy its private address from Computers and paste it here.";
        } else if (statusJSON) unavailable=L"Open Tailscale and sign in with the same account as the Mac. Then select Find Mac.";
        clear(data,sizeof(data));
    }
    CloseHandle(rd);
    return found(unavailable);
}
static void findMac(void) {
    if (finding || active) return;
    finding=1;
    EnableWindow(findButton,0);
    SetWindowTextW(status,L"Looking for an online Mac on this Tailscale account…");
    HANDLE thread=CreateThread(NULL,0,discover,NULL,0,NULL);
    if (thread) CloseHandle(thread);
    else {
        finding=0;
        EnableWindow(findButton,1);
        SetWindowTextW(status,L"Copy the private address from Computers on the Mac and paste it here.");
    }
}
#include "receiver.h"

static int scale(int n) { return (n*dpi+48)/96; }
static HANDLE font(int size,int weight) {
    return CreateFontW(-scale(size),0,0,0,weight,0,0,0,1,0,0,5,0,L"Segoe UI");
}
static HWND control(String kind,String text,int x,int y,int w,int h,DWORD style,int id,HANDLE face) {
    HWND item=CreateWindowExW(0,kind,text,0x50000000|style,scale(x),scale(y),scale(w),scale(h),
                             window,(HANDLE)(LP)id,instance,NULL);
    SendMessageW(item,0x30,(WP)face,1);
    return item;
}
static HWND label(String text,int x,int y,int w,int h,HANDLE face) {
    return control(L"STATIC",text,x,y,w,h,0,0,face);
}
static HWND button(String text,int x,int y,int w,int id) {
    return control(L"BUTTON",text,x,y,w,40,0x1000b,id,bold);
}
static HWND input(int id,int x,int y,int w,int max,DWORD extra) {
    HWND box=control(L"EDIT",L"",x,y,w,32,0x810080|extra,id,normal);
    SendMessageW(box,0xc5,max,0);
    SendMessageW(box,0xd3,3,scale(7)*65537);
    return box;
}
static void sizeWindow(int showAI) {
    Rect r={0,0,scale(480),scale(showAI ? 535 : 325)};
    DWORD style=0x00ca0000; // Caption, system menu and minimize.
    AdjustWindowRect(&r,style,0);
    int w=r.right-r.left,h=r.bottom-r.top;
    int x=(GetSystemMetrics(0)-w)/2, y=(GetSystemMetrics(1)-h)/2;
    if (y<0) y=0;
    if (!window)
        window=CreateWindowExW(0,TITLE,TITLE,style,x,y,w,h,NULL,NULL,instance,NULL);
    else SetWindowPos(window,NULL,x,y,w,h,4);
    if (!aiCode) return;
    EnableWindow(aiRemember,showAI && !active);
    EnableWindow(aiForget,showAI && !active);
    EnableWindow(aiCode,showAI && !active);
    EnableWindow(aiModel,showAI && !active);
    EnableWindow(aiStart,showAI);
}
static int getAddress(W *out) {
    W buf[240]; char value[240];
    GetWindowTextW(address,buf,COUNT(buf));
    if (narrow(buf,value,COUNT(value)) && hostname(value,out)) return 1;
    SetWindowTextW(status,L"Enter the Mac address ending in .ts.net, without a path or port.");
    SetFocus(address);
    return 0;
}
static void openWorkspace(void) {
    W host[160], url[180]=L"https://";
    if (!getAddress(host)) return;
    APPEND(url,host); APPEND(url,L"/");
    if (ShellExecuteW(window,L"open",url,NULL,NULL,1)<=32) {
        SetWindowTextW(status,L"Could not open your browser. Check your default browser."); return;
    }
    SetWindowTextW(address,host);
    int saved=WritePrivateProfileStringW(L"Link",L"Host",host,prefs);
    SetWindowTextW(status,saved ? L"Opened in your browser. Use the Mac’s workspace code there if prompted." :
                                  L"Opened in your browser. This PC could not save the address.");
}
static void running(int on) {
    active=on;
    EnableWindow(address,!on);
    EnableWindow(findButton,!on && !finding);
    EnableWindow(aiCode,!on);
    EnableWindow(aiModel,!on);
    EnableWindow(aiRemember,!on);
    EnableWindow(aiForget,!on);
    EnableWindow(aiButton,!on);
    EnableWindow(aiStart,1);
    SetWindowTextW(aiStart,on ? L"Stop" : L"Start");
}
static void startReceiver(int automatic) {
    if (active) {
        SetEvent(cancel);
        EnableWindow(aiStart,0);
        SetWindowTextW(status,L"Stopping the receiver…");
        return;
    }
    if (!getAddress(aiHost)) return;
    W pin[8],name[182];
    GetWindowTextW(aiCode,pin,COUNT(pin));
    remember=automatic || SendMessageW(aiRemember,0xf0,0,0)==1;
    int resume=!pin[0] && remember && recall(aiHost,session.token,model);
    if (automatic) {
        if (!resume) return;
        expanded=1;
        sizeWindow(1);
        SetWindowTextW(aiButton,L"Close options");
        SendMessageW(aiRemember,0xf1,1,0);
        widen(model,name);
        SetWindowTextW(aiModel,name);
    }
    int ok=resume || (narrow(pin,pairing,sizeof(pairing)) && validPin(pairing));
    clear(pin,sizeof(pin));
    if (!ok) {
        clear(pairing,sizeof(pairing));
        SetWindowTextW(status,L"Enter the six-digit AI code from Computers on the Mac.");
        SetFocus(aiCode); return;
    }
    GetWindowTextW(aiModel,name,COUNT(name));
    if (!narrow(name,model,sizeof(model)) || !validModel(model)) {
        clear(pairing,sizeof(pairing));
        clear(session.token,sizeof(session.token));
        SetWindowTextW(status,L"Use an installed local model name, or leave it blank for summaries.");
        SetFocus(aiModel); return;
    }
    SetWindowTextW(aiCode,L"");
    SetWindowTextW(address,aiHost);
    running(1);
    SetWindowTextW(status,L"Connecting to the Mac…");
    ResetEvent(cancel);
    HANDLE thread=CreateThread(NULL,0,receiveTasks,NULL,0,NULL);
    if (thread) CloseHandle(thread);
    else {
        running(0); clear(pairing,sizeof(pairing)); clear(session.token,sizeof(session.token));
        SetWindowTextW(status,L"Could not start the receiver. Reopen Oyudent Link.");
    }
}
static void action(int id) {
    if (id==FIND) findMac();
    if (id==FORGET && expanded && !active) {
        W host[160];
        if (!getAddress(host)) return;
        if (forget(host)) {
            SendMessageW(aiRemember,0xf1,0,0);
            SetWindowTextW(aiModel,L"");
            SetWindowTextW(status,L"Removed the saved AI pairing on this PC. Unpair it on the Mac to revoke access.");
        } else SetWindowTextW(status,L"No saved AI pairing found, or Windows could not remove it.");
    }
    if (id==OPEN) openWorkspace();
    if (id==RECEIVER && !active) {
        expanded=!expanded;
        sizeWindow(expanded);
        SetWindowTextW(aiButton,expanded ? L"Close options" : L"AI receiver");
        SetFocus(expanded ? aiCode : address);
    }
    if (id==START && expanded) startReceiver(0);
}
static LP wndProc(HWND hwnd,DWORD msg,WP wp,LP lp) {
    if (msg==2) { if (cancel) SetEvent(cancel); PostQuitMessage(0); return 0; }
    if (msg==0x111) { if (!(wp>>16)) action((int)(wp&65535)); return 0; }
    if (msg==0x138 || msg==0x135) { // WM_CTLCOLORSTATIC
        SetBkMode((HANDLE)wp,1);
        SetTextColor((HANDLE)wp,(HWND)lp==intro ? 0xc5ed65 : 0xf7e8dd);
        return (LP)bg;
    }
    if (msg==0x2b) { // Owner-drawn buttons with a keyboard focus indicator.
        DrawItem *d=(DrawItem *)lp;
        int main=d->id==OPEN || d->id==START, disabled=d->state&4;
        HANDLE brush=(d->state&1) ? down : (main && !disabled) ? accent : secondary;
        FillRect(d->dc,&d->area,brush);
        HANDLE old=SelectObject(d->dc,bold);
        SetBkMode(d->dc,1);
        SetTextColor(d->dc,disabled ? 0x968578 : main ? 0x28190e : 0xfff9f6);
        W text[60]; GetWindowTextW(d->hwnd,text,COUNT(text));
        DrawTextW(d->dc,text,-1,&d->area,1|4|32);
        if (d->state&16) DrawFocusRect(d->dc,&d->area);
        SelectObject(d->dc,old);
        return 1;
    }
    if (msg==DISCOVERED) {
        finding=0;
        EnableWindow(findButton,!active);
        if (active) return 0;
        if (lp) SetWindowTextW(status,(String)lp);
        else {
            W value[240],host[160]; char ascii[240];
            int original=GetWindowTextW(address,value,COUNT(value));
            if (!original || (narrow(value,ascii,sizeof(ascii)) && hostname(ascii,host) && !lstrcmpiW(host,suggestion))) {
                if (!original) SetWindowTextW(address,suggestion);
                SetWindowTextW(status,L"Found one online Mac. Confirm its address on the Mac before connecting.");
            } else SetWindowTextW(status,L"Found a different Mac. Your address was kept. Clear it and select Find Mac to use the suggestion.");
        }
        return 0;
    }
    if (msg==NOTE || msg==STOPPED) {
        if (msg==STOPPED) running(0);
        SetWindowTextW(status,(String)lp); return 0;
    }
    return DefWindowProcW(hwnd,msg,wp,lp);
}
static int ui(void) {
    instance=GetModuleHandleW(NULL);
    HANDLE dc=GetDC(NULL);
    dpi=GetDeviceCaps(dc,88); ReleaseDC(NULL,dc);
    bg=CreateSolidBrush(0x29190e); accent=CreateSolidBrush(0xc5ed65);
    secondary=CreateSolidBrush(0x573a29); down=CreateSolidBrush(0xafa55e);
    normal=font(15,400); bold=font(15,600); heading=font(29,650);
    WindowClass wc={.proc=wndProc,.instance=instance,.background=bg,.name=TITLE,
                    .cursor=LoadCursorW(NULL,(String)32512),.icon=LoadIconW(instance,(String)1)};
    cancel=CreateEventW(NULL,1,0,NULL);
    if (!cancel || !RegisterClassW(&wc)) return 1;
    sizeWindow(0);
    if (!window) return 1;
    intro=label(L"OYUDENT   /   LINK     3.0",28,22,424,21,bold);
    label(L"Open your workspace",28,49,424,43,heading);
    label(L"Use the private address shown on your Mac in Computers. Both devices need Tailscale.",28,99,424,48,normal);
    address=input(HOST,28,155,298,220,0);
    findButton=button(L"Find Mac",338,151,114,FIND);
    connectButton=button(L"Open workspace",28,204,259,OPEN);
    aiButton=button(L"AI receiver",299,204,153,RECEIVER);
    status=label(L"Pair in your browser with a code from the Mac. Changes sync automatically while connected.",28,260,424,60,normal);
    label(L"Receive AI tasks on this PC",28,329,424,24,bold);
    label(L"Verify the Mac address before entering a separate AI code. Leave the model blank for summaries.",28,359,424,48,normal);
    label(L"AI code",28,416,110,22,bold);
    label(L"Local Ollama model  (optional)",150,416,302,22,bold);
    aiCode=input(CODE,28,443,110,6,0x2020);
    aiModel=input(MODEL,150,443,189,180,0);
    aiStart=button(L"Start",350,439,102,START);
    aiRemember=control(L"BUTTON",L"Save pairing and reconnect on launch",28,488,312,32,0x10003,REMEMBER,normal);
    aiForget=button(L"Forget",350,484,102,FORGET);
    sizeWindow(0);
    W remembered[240],host[160]; char value[240];
    GetPrivateProfileStringW(L"Link",L"Host",L"",remembered,COUNT(remembered),prefs);
    int rememberedOK=narrow(remembered,value,sizeof(value)) && hostname(value,host);
    if (rememberedOK) SetWindowTextW(address,host);
    else findMac();
    if (rememberedOK) startReceiver(1);
    ShowWindow(window,1);
    SetFocus(active ? aiStart : rememberedOK ? connectButton : address);
    Msg m;
    while (GetMessageW(&m,NULL,0,0)>0) {
        if (m.msg==0x100 && m.wp==13) {
            HWND f=GetFocus();
            action(f==aiButton ? RECEIVER : f==findButton ? FIND : f==aiForget ? FORGET :
                   f==aiCode || f==aiModel || f==aiStart ? START : OPEN);
            continue;
        }
        if (!IsDialogMessageW(window,&m)) { TranslateMessage(&m); DispatchMessageW(&m); }
    }
    return 0;
}
void run(void) {
    if (CoInitializeEx(NULL,2)<0) ExitProcess(1);
    String error=install();
    if (error || ui()) MessageBoxW(NULL,error ? error : L"Cannot start Oyudent Link.",TITLE,16);
    ExitProcess(error ? 1 : 0);
}
