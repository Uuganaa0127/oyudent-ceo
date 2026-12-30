/* Attendance terminal logs stay on this device. Treat device flags as opaque. */
(() => {
  'use strict';
  const limit = 8 * 1024 * 1024;
  const t = (en,mn) => window.document?.documentElement.lang === 'mn' ? mn : en;
  const sizeError = () => Error(t('Choose a nonempty attendance file up to 8 MB.',
    '8 МБ хүртэлх хоосон бус ирцийн файл сонгоно уу.'));
  const formatError = () => Error(t('Use a text attendance log with an employee ID, date and time on each line.',
    'Мөр бүрд ажилтны дугаар, огноо, цаг бүхий ирцийн текст файл сонгоно уу.'));

  function checkText(text) {
    if (typeof text !== 'string' || !text.length || text.length > limit) throw sizeError();
    if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/.test(text)) throw formatError();
    return text;
  }

  function decode(buffer) {
    if (!buffer?.byteLength || buffer.byteLength > limit) throw sizeError();
    const bytes = ArrayBuffer.isView(buffer)
      ? new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength) : new Uint8Array(buffer);
    let encoding = 'utf-8';
    if (bytes[0] === 0xff && bytes[1] === 0xfe) encoding = 'utf-16le';
    else if (bytes[0] === 0xfe && bytes[1] === 0xff) encoding = 'utf-16be';
    else {
      // Some clocks emit UTF-16 without a BOM. Digits and tabs have a zero high byte.
      const pairs = Math.min(128, Math.floor(bytes.length / 2));
      let odd = 0, even = 0;
      for (let i=0; i<pairs; i++) {
        if (!bytes[2*i]) even++;
        if (!bytes[2*i+1]) odd++;
      }
      if (odd > pairs * 0.7 && !even) encoding = 'utf-16le';
      if (even > pairs * 0.7 && !odd) encoding = 'utf-16be';
    }
    let text;
    try { text = new TextDecoder(encoding, {fatal:true}).decode(bytes); }
    catch { throw formatError(); }
    return checkText(text);
  }

  // Keep codes as text, including any leading zeroes. No local timezone conversion.
  const record = /^([\p{L}\p{N}][\p{L}\p{N}_.-]{0,39})[ \t]+([1-9]\d{3})([-/])(\d\d)\3(\d\d)(?:[ \t]+|T)([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?(?:[ \t]+[^ \t:]+)*$/u;
  const compare = (a,b) => a < b ? -1 : a > b ? 1 : 0;
  function parse(text) {
    checkText(text);
    const punches = [], invalid = [], seen = new Set();
    let duplicates = 0, line = 0, count = 0;
    // Iterate instead of allocating an array for every delimiter in a large file.
    for (const match of text.matchAll(/([^\r\n]*)(?:\r\n?|\n|$)/g)) {
      line++;
      const value = match[1].trim();
      if (!value) continue;
      if (++count > 100000) throw Error(t('Choose up to 100,000 attendance rows at a time.',
        'Нэг удаа 100,000 хүртэлх ирцийн мөр оруулна уу.'));
      const fields = value.length <= 1024 && record.exec(value);
      if (!fields) { invalid.push({line}); continue; }
      const [,code,year,,month,day,hour,minute,second='00'] = fields;
      const date = year+'-'+month+'-'+day;
      if (new Date(Date.UTC(+year,+month-1,+day)).toISOString().slice(0,10) !== date) {
        invalid.push({line}); continue;
      }
      const time = hour+':'+minute+':'+second;
      const key = code+' '+date+' '+time;
      if (seen.has(key)) { duplicates++; continue; }
      seen.add(key);
      punches.push({code,date,time,line});
    }
    if (!punches.length) throw formatError();
    punches.sort((a,b)=>compare(a.code,b.code)||compare(a.date,b.date)||compare(a.time,b.time));
    return {punches, invalid, duplicates};
  }

  const seconds = v => +v.slice(0,2)*3600 + +v.slice(3,5)*60 + +v.slice(6);
  function summarize(punches, breakMinutes=0) {
    if (!Number.isInteger(breakMinutes) || breakMinutes < 0 || breakMinutes >= 1440)
      throw Error(t('Enter the break in whole minutes, from 0 to 1,439.',
        'Завсарлагааны хугацааг 0-ээс 1439 хүртэлх бүхэл минутаар оруулна уу.'));
    const days = new Map();
    for (const {code,date,time} of punches) {
      if (code !== punches[0].code || date.slice(0,7) !== punches[0].date.slice(0,7))
        throw Error(t('Choose one employee and month.', 'Нэг ажилтан, нэг сар сонгоно уу.'));
      if (!days.has(date)) days.set(date,new Set());
      days.get(date).add(time);
    }
    return [...days.keys()].sort().map(date => {
      const times = [...days.get(date)].sort();
      // Compare to the first scan in each group so a chain of near scans
      // cannot silently hide a longer interval. Keep all timestamps for review.
      const distinct = [];
      let anchor = -Infinity;
      for (const time of times) {
        const stamp = seconds(time);
        if (stamp - anchor <= 60) continue;
        distinct.push(time);
        anchor = stamp;
      }
      const repeats = times.length - distinct.length;
      const first = distinct[0], last = distinct[distinct.length-1];
      const clockIn = first.slice(0,5);
      const clockOut = distinct.length === 1 ? '' : last.slice(0,5);
      const duration = seconds(last) - seconds(first);
      // Timesheet fields have minute precision. Preserve the original seconds for review.
      const minutes = Math.floor(seconds(last)/60) - Math.floor(seconds(first)/60);
      const issue = distinct.length === 1 ? 'single' : distinct.length > 2 ? 'multiple' :
        duration < 3600 ? 'short' : duration > 14*3600 ? 'long' :
        breakMinutes >= minutes ? 'break' : '';
      return {date,times,distinct,repeats,clockIn,clockOut,breakMinutes,issue};
    });
  }

  window.CEO.attlog = {decode,parse,summarize};
})();
