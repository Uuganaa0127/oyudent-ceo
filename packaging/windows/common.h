// Pure helpers shared with the portable tests. Lengths and capacities count elements.
#include <stddef.h>
#include <stdint.h>
#define COUNT(a) (sizeof(a) / sizeof(*(a)))
static size_t sizeOf(const char *s) { size_t n = 0; while (s[n]) n++; return n; }
static int same(const char *a, const char *b) {
    if (!a || !b) return 0;
    while (*a && *a == *b) a++, b++;
    return *a == *b;
}
static int alnum(int c) {
    return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9');
}
static int lower(int c) { return c >= 'A' && c <= 'Z' ? c + 32 : c; }
static int starts(const char *s, const char *prefix) {
    while (*prefix) if (lower(*s++) != *prefix++) return 0;
    return 1;
}
static int narrow(const wchar_t *s, char *out, size_t cap) {
    while (*s) {
        if ((unsigned)*s > 127 || cap <= 1) return 0;
        *out++ = (char)*s++; cap--;
    }
    *out = 0;
    return 1;
}
static void widen(const char *s, wchar_t *out) { while ((*out++ = *s++)) {} }
static int space(int c) { return c==' ' || c=='\r' || c=='\n' || c=='\t'; }

// Require a complete HTTPS MagicDNS host, no ports, credentials, paths or query.
static int hostname(const char *s, wchar_t out[160]) {
    while (space(*s)) s++;
    if (starts(s, "https://")) s += 8;
    int n = 0;
    for (int i = 0; i < 2; i++) {
        int len = 0;
        if (!alnum(*s)) return 0;
        while (alnum(*s) || *s=='-') {
            if (++len > 63) return 0;
            out[n++] = lower(*s++);
        }
        if (s[-1]=='-' || *s++!='.') return 0;
        out[n++] = '.';
    }
    if (!starts(s, "ts.net")) return 0;
    widen("ts.net", out+n);
    s += 6;
    if (*s == '/') s++;
    while (space(*s)) s++;
    return !*s;
}

typedef struct { char *data; size_t used, capacity; int bad; } Buffer;
#define BUF(a) ((Buffer){a, 0, sizeof(a), 0})
static void put(Buffer *b, char c) {
    if (b->used + 1 >= b->capacity) { b->bad = 1; return; }
    b->data[b->used++] = c;
    b->data[b->used] = 0;
}
static void add(Buffer *b, const char *s) { while (*s) put(b, *s++); }
static void quote(Buffer *b, const char *s) {
    put(b, '"');
    for (; *s; s++) {
        if (*s=='"' || *s=='\\') put(b, '\\');
        if (*s=='\n') add(b, "\\n");
        else if (*s=='\t') add(b, "\\t");
        else if (*s=='\r') add(b, "\\r");
        else if ((unsigned char)*s < 32) b->bad = 1;
        else put(b, *s);
    }
    put(b, '"');
}

// Small bounded JSON reader. Decode strings in the input storage, including escaped
// Unicode from the Mac. The node pool and the input stay owned by the calling thread.
typedef struct Node Node;
struct Node { char type; char *name, *string; uint64_t number; Node *child, *next; };
typedef struct { Node *nodes; size_t left; char *p; } Parser;
static char peek(Parser *p) { while (space(*p->p)) p->p++; return *p->p; }
static int hex4(char **ptr) {
    int value = 0;
    for (int i=0; i<4; i++) {
        int c = lower(**ptr);
        if (c >= '0' && c <= '9') value = value*16 + c - '0';
        else if (c >= 'a' && c <= 'f') value = value*16 + c - 'a' + 10;
        else return -1;
        (*ptr)++;
    }
    return value;
}
static char *decode(Parser *p) {
    if (peek(p) != '"') return NULL;
    char *s = ++p->p, *out = s, *in = s;
    while (*in != '"') {
        if ((unsigned char)*in < 32) return NULL;
        if (*in != '\\') { *out++ = *in++; continue; }
        int c = *++in;
        if (!c) return NULL;
        in++;
        if (c=='n') *out++='\n';
        else if (c=='r') *out++='\r';
        else if (c=='t') *out++='\t';
        else if (c=='b') *out++='\b';
        else if (c=='f') *out++='\f';
        else if (c=='"' || c=='/' || c=='\\') *out++=c;
        else if (c=='u') {
            int v = hex4(&in);
            if (v <= 0) return NULL;
            if (v>=0xd800 && v<0xdc00) {
                if (*in++!='\\' || *in++!='u') return NULL;
                int lo=hex4(&in);
                if (lo<0xdc00 || lo>0xdfff) return NULL;
                v=0x10000 + ((v-0xd800)<<10) + lo-0xdc00;
            } else if (v>=0xdc00 && v<0xe000) return NULL;
            if (v<128) *out++=v;
            else {
                if (v<2048) *out++=192|(v>>6);
                else {
                    if (v<65536) *out++=224|(v>>12);
                    else { *out++=240|(v>>18); *out++=128|((v>>12)&63); }
                    *out++=128|((v>>6)&63);
                }
                *out++=128|(v&63);
            }
        } else return NULL;
    }
    *out=0; p->p=in+1;
    return s;
}
static int digit(int c) { return c >= '0' && c <= '9'; }
static Node *parseValue(Parser *p, int depth) {
    if (depth > 32 || !p->left) return NULL;
    Node *v=p->nodes++; p->left--;
    *v=(Node){.type=peek(p)};
    if (v->type=='{' || v->type=='[') {
        char close=v->type=='{' ? '}' : ']';
        p->p++;
        Node **tail=&v->child;
        if (peek(p) != close) for (;;) {
            char *name=NULL;
            if (v->type=='{') {
                name=decode(p);
                if (!name || peek(p)!=':') return NULL;
                p->p++;
                for (Node *other=v->child; other; other=other->next)
                    if (same(name, other->name)) return NULL;
            }
            Node *item=parseValue(p, depth+1);
            if (!item) return NULL;
            item->name=name; *tail=item; tail=&item->next;
            if (peek(p)==close) break;
            if (*p->p!=',') return NULL;
            p->p++;
        }
        p->p++;
    } else if (v->type=='"') {
        if (!(v->string=decode(p))) return NULL;
    } else if (digit(v->type) || v->type=='-') {
        v->type='i';
        if (*p->p=='-') { p->p++; v->type='d'; }
        if (!digit(*p->p)) return NULL;
        if (*p->p=='0') p->p++;
        else while (digit(*p->p)) {
            if (v->number > (UINT64_MAX-9)/10) v->type='d';
            v->number=v->number*10 + *p->p++-'0';
        }
        if (*p->p=='.') {
            v->type='d'; p->p++;
            if (!digit(*p->p)) return NULL;
            while (digit(*p->p)) p->p++;
        }
        if (lower(*p->p)=='e') {
            v->type='d'; p->p++;
            if (*p->p=='+' || *p->p=='-') p->p++;
            if (!digit(*p->p)) return NULL;
            while (digit(*p->p)) p->p++;
        }
    } else {
        const char *word=v->type=='t' ? "true" : v->type=='f' ? "false" : v->type=='n' ? "null" : NULL;
        if (!word) return NULL;
        while (*word) if (*p->p++ != *word++) return NULL;
    }
    return v;
}
static Node *parse(char *s, Node *pool, size_t count) {
    Parser p={pool,count,s};
    Node *v=parseValue(&p,0);
    return v && !peek(&p) && v->type=='{' ? v : NULL;
}
static Node *get(Node *v, const char *key) {
    if (v && v->type=='{')
        for (Node *n=v->child; n; n=n->next)
            if (same(n->name,key)) return n;
    return NULL;
}
static int is(Node *n,char type) { return n && n->type==type; }
static char *field(Node *v, const char *key) {
    Node *n=get(v,key);
    return is(n,'"') ? n->string : NULL;
}

// Only suggest a unique online Mac listed by the local Tailscale client for this user.
static int suggestMac(Node *status, wchar_t out[160]) {
    Node *uid=get(get(status,"Self"),"UserID"), *peers=get(status,"Peer");
    if (!is(uid,'i') || !uid->number || !is(peers,'{')) return 0;
    int found = 0;
    for (Node *p=peers->child; p; p=p->next) {
        Node *id=get(p,"UserID");
        char *dns=field(p,"DNSName");
        if (!is(id,'i') || uid->number!=id->number || !same(field(p,"OS"),"macOS") ||
            !is(get(p,"Online"),'t') || !dns || !*dns) continue;
        size_t len=sizeOf(dns);
        if (dns[len-1]=='.') dns[len-1]=0;
        if (hostname(dns,out) && ++found > 1) return 0;
    }
    return found==1;
}
