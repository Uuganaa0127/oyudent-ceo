// Layout of Windows CREDENTIALW on x64.
typedef struct {
    DWORD flags,type;
    String target,comment;
    DWORD written[2],length;
    unsigned char *blob;
    DWORD persist,attributesCount;
    void *attributes;
    String alias,user;
} Credential;
_Static_assert(sizeof(Credential)==80 && offsetof(Credential,blob)==40,"CREDENTIALW x64");
