/* Offline Model 2 QR encoder for sharing links. Byte mode, UTF-8 ECI when needed,
   correction level M, versions 1–15. No requests to external QR services.
   For a longer URL (over 412 ASCII bytes), keep the copyable link visible. */
(() => {
  'use strict';

  // Index by version. Data blocks are sorted by length, short blocks first.
  const dataSize = [0,16,28,44,64,86,108,124,154,182,216,254,290,334,365,415];
  const blocks = [0,1,1,1,2,2,4,4,4,5,5,5,8,9,9,10];
  const eccSize = [0,10,16,26,18,24,16,18,22,22,26,30,22,22,24,24];
  const alignment = [[],[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],
    [6,24,42],[6,26,46],[6,28,50],[6,30,54],[6,32,58],[6,34,62],
    [6,26,46,66],[6,26,48,70]];

  // QR Reed–Solomon parity over GF(256) with primitive polynomial 0x11d.
  const power = new Uint8Array(510), log = new Uint8Array(256);
  for (let i=0, a=1; i<255; i++) {
    power[i]=power[i+255]=a;
    log[a]=i;
    a <<= 1;
    if (a & 256) a ^= 0x11d;
  }
  const mul = (a,b) => !a || !b ? 0 : power[log[a]+log[b]];

  function interleave(data, version) {
    const count=blocks[version], parity=eccSize[version];
    const short=Math.floor(data.length/count), extra=data.length%count;
    let divisor=[1];
    for (let i=0; i<parity; i++) {
      const next=[...divisor,0];
      for (let k=0; k<divisor.length; k++) next[k+1] ^= mul(divisor[k],power[i]);
      divisor=next;
    }
    const payload=[], correction=[];
    for (let i=0, pos=0; i<count; i++) {
      const size=short+(i>=count-extra ? 1 : 0);
      const block=data.slice(pos,pos+size);
      payload.push(block);
      pos+=size;
      const words=new Uint8Array(size+parity);
      words.set(block);
      for (let k=0; k<size; k++) {
        const leading=words[k];
        for (let j=1; j<=parity; j++) words[k+j] ^= mul(leading,divisor[j]);
      }
      correction.push(words.slice(size));
    }
    const stream=[];
    for (const group of [payload,correction]) {
      for (let col=0; col<group[count-1].length; col++) {
        for (const block of group) if (col<block.length) stream.push(block[col]);
      }
    }
    return stream;
  }

  function codewords(bytes, version, utf8) {
    const buffer=new Uint8Array(dataSize[version]);
    let bit=0;
    function write(value,width) {
      while (width) {
        buffer[bit>>3] |= ((value >> --width)&1) << (7-(bit&7));
        bit++;
      }
    }
    if (utf8) { write(7,4); write(26,8); }
    write(4,4);
    write(bytes.length,version<10 ? 8 : 16);
    for (const value of bytes) write(value,8);
    const pad=Math.ceil((bit+4)/8);
    for (let i=pad; i<buffer.length; i++) buffer[i]=(i-pad)%2 ? 0x11 : 0xec;
    return interleave(buffer,version);
  }

  function bch(value,degree,poly) {
    let r=value<<degree;
    for (let i=degree+5; i>=degree; i--) if ((r>>i)&1) r ^= poly<<(i-degree);
    return (value<<degree)|r;
  }
  function format(m,mask) {
    const n=m.length, bits=bch(mask,10,0x537)^0x5412;
    for (let i=0; i<15; i++) {
      const b=(bits>>i)&1;
      if (i<=7) m[i+(i>=6?1:0)][8]=b;
      else m[8][i===8?7:14-i]=b;
      if (i<=7) m[8][n-1-i]=b;
      else m[n-15+i][8]=b;
    }
    m[n-8][8]=1;
  }
  function base(version) {
    const n=17+4*version;
    const m=Array.from({length:n},()=>new Int8Array(n).fill(-1));
    for (let p=0; p<n; p++) m[p][6]=m[6][p]=1-(p&1);
    function square(x,y,r) {
      for (let dx=-r; dx<=r; dx++) for (let dy=-r; dy<=r; dy++) {
        if (x+dx<0 || x+dx>=n || y+dy<0 || y+dy>=n) continue;
        const distance=Math.max(Math.abs(dx),Math.abs(dy));
        m[y+dy][x+dx]=r===4 ? +(distance!==2 && distance!==4) : +(distance!==1);
      }
    }
    square(3,3,4); square(3,n-4,4); square(n-4,3,4);
    for (const x of alignment[version]) for (const y of alignment[version]) {
      if (x===6 && (y===6 || y===n-7) || y===6 && x===n-7) continue;
      square(x,y,2);
    }
    if (version>=7) {
      const bits=bch(version,12,0x1f25);
      for (let k=0; k<18; k++) {
        const x=n-11+k%3, y=Math.floor(k/3);
        m[y][x]=m[x][y]=(bits>>k)&1;
      }
    }
    format(m,0);
    return m;
  }
  const masks=[
    (x,y)=>(x+y)%2, (x,y)=>y%2, (x,y)=>x%3, (x,y)=>(x+y)%3,
    (x,y)=>(Math.floor(x/3)+Math.floor(y/2))%2, (x,y)=>x*y%2+x*y%3,
    (x,y)=>(x*y%2+x*y%3)%2, (x,y)=>((x+y)%2+x*y%3)%2
  ];
  function fill(template,words,mask) {
    const m=template.map(row=>row.slice()), n=m.length;
    format(m,mask);
    let cursor=0, up=true;
    for (let edge=n-1; edge>0; edge-=2) {
      if (edge===6) edge--;
      for (let row=0; row<n; row++) {
        const y=up?n-row-1:row;
        for (let x=edge; x>=edge-1; x--) {
          if (m[y][x]!==-1) continue;
          const bit=(words[cursor>>3]>>(7-(cursor&7)))&1;
          m[y][x]=bit ^ +(masks[mask](x,y)===0);
          cursor++;
        }
      }
      up=!up;
    }
    return m;
  }
  // Prefer masks with fewer long runs, solid squares and misleading finder shapes.
  function penalty(m) {
    const n=m.length;
    let value=0, dark=0;
    for (let y=0; y<n; y++) for (let x=0; x<n; x++) {
      const b=m[y][x];
      dark+=b;
      if (x && y && b===m[y][x-1] && b===m[y-1][x] && b===m[y-1][x-1]) value+=3;
    }
    for (let i=0; i<n; i++) for (let column=0; column<=1; column++) {
      let last=-1, length=0, pattern=0;
      for (let j=0; j<n; j++) {
        const b=column?m[j][i]:m[i][j];
        length=last===b ? length+1 : 1;
        last=b;
        if (length>=5) value+=length===5 ? 3 : 1;
        pattern=((pattern<<1)+b)&2047;
        if (j>=10 && (pattern===0x5d0 || pattern===0x05d)) value+=40;
      }
    }
    return value+10*Math.floor(Math.abs(20*dark/(n*n)-10));
  }
  function svg(m) {
    const side=m.length+8;
    let d='';
    for (let y=0; y<m.length; y++) for (let x=0; x<m.length;) {
      if (!m[y][x]) { x++; continue; }
      const start=x;
      while (m[y][x]) x++;
      d+='M'+(start+4)+' '+(y+4)+'h'+(x-start)+'v1h-'+(x-start)+'z';
    }
    const name=globalThis.document?.documentElement?.lang==='mn' ? 'Судалгааны QR код' : 'Survey QR code';
    return '<svg xmlns="http://www.w3.org/2000/svg" class="survey-qr" role="img" aria-label="'+name+
      '" width="'+(side*5)+'" height="'+(side*5)+'" viewBox="0 0 '+side+' '+side+
      '" shape-rendering="crispEdges"><title>'+name+'</title><rect width="'+side+'" height="'+side+
      '" fill="#fff"/><path fill="#000" d="'+d+'"/></svg>';
  }
  window.CEO.qr = url => {
    if (typeof url!=='string' || !url || url.length>412) return '';
    const bytes=new TextEncoder().encode(url), utf8=bytes.some(x=>x>127);
    const version=dataSize.findIndex((capacity,v)=>8*capacity>=8*bytes.length+(v<10?12:20)+(utf8?12:0));
    if (version<1) return '';
    const template=base(version), words=codewords(bytes,version,utf8);
    let best=null, score=Infinity;
    for (let mask=0; mask<8; mask++) {
      const matrix=fill(template,words,mask), cost=penalty(matrix);
      if (cost<score) { score=cost; best=matrix; }
    }
    return svg(best);
  };
})();
