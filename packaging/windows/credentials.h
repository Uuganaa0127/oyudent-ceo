// A generic credential belongs to the signed-in Windows user on this PC.
// Target names use the exact, canonical, user-confirmed private Mac hostname.
// Store the model name alongside the token so reopening never changes the provider.
static void targetName(wchar_t *target,const wchar_t *host) {
    const wchar_t *prefix=L"Oyudent Link/AI/";
    while (*prefix) *target++=*prefix++;
    while ((*target++=*host++)) {}
}
static int forget(const wchar_t *host) {
    wchar_t target[192]; targetName(target,host);
    return CredDeleteW(target,1,0);
}
static int save(const wchar_t *host,const char *token,const char *name) {
    wchar_t target[192]; targetName(target,host);
    unsigned char secret[235];
    if (!device(token) || !validModel(name)) return 0;
    memcpy(secret,token,54); memcpy(secret+54,name,sizeOf(name)+1);
    Credential record={.type=1,.target=target,.length=(DWORD)(55+sizeOf(name)),
        .blob=secret,.persist=2,.user=L"Oyudent Link"};
    int ok=CredWriteW(&record,0);
    clear(secret,sizeof(secret));
    return ok;
}
static int recall(const wchar_t *host,char token[54],char name[181]) {
    wchar_t target[192]; targetName(target,host);
    Credential *item=NULL;
    if (!CredReadW(target,1,0,&item)) return 0;
    const char *s=(const char *)item->blob;
    DWORD n=item->length;
    int ok=s && n>=55 && n<=235 && !s[53] && !s[n-1] && device(s) &&
           sizeOf(s+54)==n-55 && validModel(s+54);
    if (ok) {
        memcpy(token,s,54); memcpy(name,s+54,n-54);
    }
    if (item->blob) clear(item->blob,n);
    CredFree(item);
    return ok;
}
