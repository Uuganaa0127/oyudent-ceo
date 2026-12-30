/* Run with node test_attlog.js. All records are synthetic. */
'use strict';
const assert = require('node:assert/strict');
globalThis.window = {CEO:{}, document:{documentElement:{lang:'en'}}};
require('./public/attlog.js');
const {decode,parse,summarize} = window.CEO.attlog;
const raw = [
  '   001\t2026-12-02 17:04:58\t1\t0\t1\t0\t',
  '1\t2026-12-02 08:55:01\t1\t0\t1\t0',
  '   001\t2026-12-02 08:55:01\t1\t0\t1\t0',
  '',
  '001 2026-12-02 08:55:01 8 9 0 4',
  '001 2026-12-03 09:00',
  '001 2027/01/01 10:03',
  '001 2026-02-29 10:03',
  '001 2026-02-28 24:00',
  '001 2026-02-28 00:61',
  '001 2026-02-28 00:59:60',
  'Missing data',
  '001 2026-12-03 16:40.00',
  '001 2026-12-03 09:00 17:00',
  '001 2026-12-03',
  '111 2026-00-30 09:00',
  '111 2026-13-30 09:00',
  '<script> 2026-12-03 09:00'
].join('\r\n')+'\r\n';
const parsed = parse(raw);
assert.deepEqual(parsed.invalid.map(v=>v.line),[8,9,10,11,12,13,14,15,16,17,18]);
assert.equal(parsed.duplicates,1);
assert.deepEqual(parsed.punches,[
  {code:'001',date:'2026-12-02',time:'08:55:01',line:3},
  {code:'001',date:'2026-12-02',time:'17:04:58',line:1},
  {code:'001',date:'2026-12-03',time:'09:00:00',line:6},
  {code:'001',date:'2027-01-01',time:'10:03:00',line:7},
  {code:'1',date:'2026-12-02',time:'08:55:01',line:2}
]);
const utf16 = Buffer.from(raw,'utf16le');
for(const bytes of [Buffer.from(raw),Buffer.from('\ufeff'+raw),utf16,
  Buffer.from(utf16).swap16(),Buffer.from('\ufeff'+raw,'utf16le'),
  Buffer.from('\ufeff'+raw,'utf16le').swap16()]) {
  assert.deepEqual(parse(decode(bytes)), parsed);
  assert.deepEqual(parse(decode(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength))),parsed);
}
assert.equal(parse('АБ-09 2024-02-29 11:00').punches[0].code,'АБ-09');
assert.deepEqual(parse(raw.replaceAll('\r\n','\r')),parsed);
const oneMonth = parsed.punches.slice(0,3).reverse();
assert.deepEqual(summarize(oneMonth,60),[
  {date:'2026-12-02',times:['08:55:01','17:04:58'],distinct:['08:55:01','17:04:58'],repeats:0,
    clockIn:'08:55',clockOut:'17:04',breakMinutes:60,issue:''},
  {date:'2026-12-03',times:['09:00:00'],distinct:['09:00:00'],repeats:0,
    clockIn:'09:00',clockOut:'',breakMinutes:60,issue:'single'}
]);
const day = (times,pause=0) => summarize(parse(times.map(time=>'OD-02 2026-11-20 '+time).join('\n')).punches,pause)[0];
assert.equal(day(['08:00','12:00','13:00','17:00']).issue,'multiple');
assert.equal(day(['08:00','08:00','17:00']).issue,'');
const near = day(['09:16:52','09:16:54']);
assert.equal(near.issue,'single');
assert.equal(near.clockOut,'');
assert.equal(near.repeats,1);
assert.deepEqual(near.times,['09:16:52','09:16:54']);
assert.deepEqual(near.distinct,['09:16:52']);
const full = day(['09:36:49','09:37:02','17:53:57']);
assert.equal(full.issue,'');
assert.equal(full.repeats,1);
assert.equal(full.clockIn,'09:36');
assert.equal(full.clockOut,'17:53');
assert.deepEqual(full.distinct,['09:36:49','17:53:57']);
assert.equal(day(['09:36:49','09:40:36','17:53:57']).issue,'multiple');
assert.equal(day(['08:00','08:01']).issue,'single');
assert.equal(day(['08:00','08:01:01']).issue,'short');
assert.deepEqual(day(['08:00','08:00:55','08:01:10','08:01:35','17:00','17:00:05']).distinct,
  ['08:00:00','08:01:10','17:00:00']);
assert.equal(day(['08:00:01','09:00']).issue,'short');
assert.equal(day(['08:00','09:00']).issue,'');
assert.equal(day(['08:00','22:00']).issue,'');
assert.equal(day(['08:00','22:00:01']).issue,'long');
assert.equal(day(['08:00','09:00'],60).issue,'break');
assert.throws(()=>summarize(parsed.punches));
assert.throws(()=>summarize([parsed.punches[0],parsed.punches[4]]));
for (const pause of [-1,1.2,'60',1440,NaN]) assert.throws(()=>summarize(oneMonth,pause));
for (const invalid of ['', '  \n', '1 2026-02-29 08:00:00', '1 2026-12-01','\u0000'+raw]) {
  assert.throws(()=>parse(invalid));
}
for (const bytes of [Buffer.alloc(0),Buffer.from([0x00,0x01]),Buffer.from([0xff,0xfe,0x01]),
  Buffer.from([0x80]),Buffer.alloc(8*1024*1024+1)]) assert.throws(()=>decode(bytes));
assert.throws(()=>parse('1 2026-12-01 09:30:21\n'.repeat(100001)), /100,000/);
window.document.documentElement.lang='mn';
assert.throws(()=>parse('unknown'),/ирцийн/);
console.log('Attendance parsing, encoding, duplicate handling, month isolation and time checks passed.');
