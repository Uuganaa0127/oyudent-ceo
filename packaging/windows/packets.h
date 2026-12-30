// Validate the same restricted aggregate packet as agent_packets.py on the Mac.
static int validPin(const char *s) {
    if (sizeOf(s)!=6) return 0;
    for (; *s; s++) if (!digit(*s)) return 0;
    return 1;
}
static int validModel(const char *s) {
    if (sizeOf(s)>180) return 0;
    for (; *s; s++) {
        if (starts(s,"cloud")) return 0;
        if (!(alnum(*s) || *s=='.' || *s==':' || *s=='_' || *s=='-' || *s=='/')) return 0;
    }
    return 1;
}
static const char *device(const char *token) {
    if (!token || sizeOf(token)!=53) return NULL;
    const char *peer=NULL;
    if (starts(token,"oyu1.home.")) peer="home";
    if (starts(token,"oyu1.work.")) peer="work";
    if (!peer || token[0]!='O' || token[1]!='Y' || token[2]!='U') return NULL;
    for (int i=5; i<9; i++) if (token[i]!=peer[i-5]) return NULL;
    for (int i=10;i<53;i++)
        if (!alnum(token[i]) && token[i]!='_' && token[i]!='-') return NULL;
    return peer;
}
static void number(Buffer *b,uint64_t n) {
    if (n>=10) number(b,n/10);
    put(b,'0'+n%10);
}
static int plain(const char *s,size_t limit) {
    if (!s) return 0;
    int nonempty=0;
    while (*s) {
        unsigned c=(unsigned char)*s++;
        if (!limit-- || (c<32 && !space(c)) || c==127) return 0;
        if (!space(c)) nonempty=1;
        if (c<128) continue;
        if (c<194 || c>244) return 0;
        unsigned second=(unsigned char)*s;
        if ((c==224 && second<160) || (c==237 && second>=160) ||
            (c==240 && second<144) || (c==244 && second>=144)) return 0;
        int len=c<224 ? 1 : c<240 ? 2 : 3;
        while (len--) if ((*s++&192)!=128) return 0;
    }
    return nonempty;
}
static int uuid(const char *s) {
    if (!s || sizeOf(s)!=36 || s[14]!='4' ||
        !(s[19]=='8' || s[19]=='9' || s[19]=='a' || s[19]=='b')) return 0;
    for (int i=0; i<36; i++) {
        if (i==8 || i==13 || i==18 || i==23) { if (s[i]!='-') return 0; }
        else if (!digit(s[i]) && !(s[i]>='a' && s[i]<='f')) return 0;
    }
    return 1;
}
static int day(const char *s) {
    if (!s || sizeOf(s)!=10 || s[4]!='-' || s[7]!='-') return 0;
    for (int i=0;i<10;i++) if (i!=4 && i!=7 && !digit(s[i])) return 0;
    int y=(s[0]-48)*1000+(s[1]-48)*100+(s[2]-48)*10+s[3]-48;
    int m=(s[5]-48)*10+s[6]-48, d=(s[8]-48)*10+s[9]-48;
    static const int days[]={0,31,28,31,30,31,30,31,31,30,31,30,31};
    int leap=y%4==0 && (y%100!=0 || y%400==0);
    return y>0 && m>0 && m<13 && d>0 && d<=days[m]+(m==2 && leap);
}
static int fraction(const char *s) {
    int n[2]={0};
    for (int i=0;i<2;i++) {
        if (!digit(*s) || (*s=='0' && digit(s[1]))) return 0;
        int len=0;
        while (digit(*s)) {
            if (++len>9) return 0;
            n[i]=n[i]*10+*s++-'0';
        }
        if (!i && (*s++!=' ' || *s++!='/' || *s++!=' ')) return 0;
    }
    return !*s && n[1]>0 && n[0]<=n[1];
}
typedef struct { const char *agent, *lang, *title, *labels[8]; int steps; } Schema;
static const Schema catalog[]={
#include "schema.inc"
};
static int countFields(Node *v) {
    int len=0;
    for (Node *f=v->child;f;f=f->next) len++;
    return len;
}
static const Schema *validate(Node *task,const char *peer,uint64_t now,Buffer *summary) {
    const char *date=field(task,"date"),*question=field(task,"question");
    Node *when=get(task,"created"),*facts=get(task,"facts");
    if (!is(task,'{') || !same(field(task,"source"),"mac") || !same(field(task,"target"),peer) ||
        !uuid(field(task,"id")) || !is(when,'i') || when->number>now || now-when->number>=86400 ||
        !day(date) || (get(task,"question") && !plain(question,1200)) ||
        countFields(task)!=(question ? 9 : 8) || !is(facts,'[') || !facts->child) return NULL;
    const Schema *schema=NULL;
    for (size_t i=0;i<COUNT(catalog);i++)
        if (same(field(task,"agent"),catalog[i].agent) && same(field(task,"lang"),catalog[i].lang))
            schema=&catalog[i];
    if (!schema) return NULL;
    add(summary,schema->title); add(summary," · "); add(summary,date);
    int seen=0;
    for (Node *f=facts->child;f;f=f->next) {
        int idx=0;
        const char *label=field(f,"label");
        while (idx<8 && !same(schema->labels[idx],label)) idx++;
        if (idx>=8 || (seen&(1<<idx)) || countFields(f)!=2) return NULL;
        seen|=1<<idx;
        put(summary,'\n'); add(summary,label); add(summary," · ");
        Node *value=get(f,"value");
        if (idx==schema->steps) {
            if (!is(value,'"') || !fraction(value->string)) return NULL;
            add(summary,value->string);
        } else {
            if (!is(value,'i') || value->number>999999999) return NULL;
            number(summary,value->number);
        }
    }
    return summary->bad ? NULL : schema;
}
static void reply(Buffer *b,const char *token,const char *peer,const char *job,const Schema *schema,
                  uint64_t now,const char *text,const char *modelName,int ok) {
    add(b,"{\"action\":\"reply\",\"code\":"); quote(b,token);
    add(b,",\"packet\":{\"source\":"); quote(b,peer);
    add(b,",\"target\":\"mac\",\"id\":"); quote(b,job);
    add(b,",\"agent\":"); quote(b,schema->agent);
    add(b,",\"created\":"); number(b,now);
    add(b,",\"text\":"); quote(b,text);
    add(b,",\"model\":"); quote(b,modelName);
    add(b,ok ? ",\"ok\":true}}" : ",\"ok\":false}}");
}
