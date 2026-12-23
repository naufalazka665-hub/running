const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/science.js');
const P = require('../js/plan.js');
const SC = require('../js/schedule.js');

const paces = S.trainingPaces(45);

test('estimateMinutes: istirahat 0, easy memakai pace E tengah', () => {
  assert.equal(SC.estimateMinutes({ type: 'R', km: 0 }, paces), 0);
  const e = (paces.E.slow + paces.E.fast) / 2;
  const min = SC.estimateMinutes({ type: 'E', km: 8, hardKm: 0 }, paces);
  assert.ok(Math.abs(min - (8 * e) / 60) <= 2.5, `easy ${min}`);
  assert.equal(min % 5, 0);
});

test('estimateMinutes: sesi kualitas lebih cepat per km daripada easy berjarak sama', () => {
  const q = SC.estimateMinutes({ type: 'Q', km: 10, hardKm: 5 }, paces);
  const e = SC.estimateMinutes({ type: 'E', km: 10, hardKm: 0 }, paces);
  assert.ok(q < e);
});

test('estimateMinutes: lomba memakai prediksi VDOT, fallback tanpa VDOT', () => {
  const hm = SC.estimateMinutes({ type: 'RACE', km: 21.1, hardKm: 21.1 }, paces);
  const pred = S.predictTime(45, 21097.5) / 60;
  assert.ok(Math.abs(hm - pred) <= 3, `${hm} vs ${pred}`);
  assert.equal(SC.estimateMinutes({ type: 'E', km: 10 }, null), 65); // 6:30/km
});

test('fmtDuration', () => {
  assert.equal(SC.fmtDuration(45), '45 mnt');
  assert.equal(SC.fmtDuration(60), '1 j');
  assert.equal(SC.fmtDuration(95), '1 j 35 mnt');
  assert.equal(SC.fmtDuration(0), '');
});

test('summarize menghitung sesi, kualitas, long run dan mengabaikan sesi yang dipindah', () => {
  const plan = P.generatePlan({ goal: 'half', weeks: 12, currentKm: 30, level: 'intermediate', days: 5, longDay: 6, startDate: '2026-01-05', vdot: 45 });
  const w = plan.weeks[4];
  const s = SC.summarize(w, paces);
  assert.equal(s.runs, w.days.filter(d => d.type !== 'R' && d.km > 0).length);
  assert.ok(s.longKm > 0 && s.minutes > 0);
  const moved = Object.assign({}, w, { days: w.days.map(d => d.type === 'E' ? Object.assign({}, d, { status: 'rescheduled' }) : d) });
  assert.ok(SC.summarize(moved, paces).runs < s.runs);
});

test('buildICS: struktur VCALENDAR valid, CRLF, escape, lipat baris', () => {
  const ics = SC.buildICS([
    { date: '2026-03-02', minutes: 50, title: 'Threshold, 3×10 mnt; T pace', desc: 'Baris 1\nBaris 2 ' + 'x'.repeat(200) }
  ], { time: '05:30', now: new Date(Date.UTC(2026, 0, 1, 1, 2, 3)) });
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.ok(!/[^\r]\n/.test(ics), 'semua baris diakhiri CRLF');
  assert.match(ics, /DTSTART:20260302T053000\r\n/);
  assert.match(ics, /DTEND:20260302T062000\r\n/);
  assert.match(ics, /DTSTAMP:20260101T010203Z/);
  assert.match(ics, /SUMMARY:Threshold\\, 3×10 mnt\\; T pace/);
  assert.match(ics, /UID:2026-03-02-lari@lintasan/);
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line) <= 75, 'baris ≤ 75 oktet: ' + line);
  const unfolded = ics.replace(/\r\n /g, '');
  assert.match(unfolded, /DESCRIPTION:Baris 1\\nBaris 2 x{200}/);
});

test('buildICS: sesi lewat tengah malam & jam tidak valid jatuh ke 05:30', () => {
  const ics = SC.buildICS([{ date: '2026-03-02', minutes: 90, title: 'Long' }], { time: '23:30' });
  assert.match(ics, /DTEND:20260303T010000/);
  assert.match(SC.buildICS([{ date: '2026-03-02', minutes: 30, title: 'x' }], { time: 'pagi' }), /DTSTART:20260302T053000/);
});

test('fold tidak memotong karakter multibyte (emoji)', () => {
  const line = 'SUMMARY:' + '🏃'.repeat(40);
  const folded = SC.fold(line);
  assert.equal(folded.replace(/\r\n /g, ''), line);
  for (const l of folded.split('\r\n')) assert.ok(Buffer.byteLength(l) <= 75);
});

test('toEvents melewati istirahat, sesi lampau, dan sesi yang sudah selesai/dipindah', () => {
  const week = { index: 3, days: [
    { dow: 0, date: '2026-03-02', type: 'E', km: 6, title: 'Easy run', desc: 'd' },
    { dow: 1, date: '2026-03-03', type: 'R', km: 0, title: 'Istirahat' },
    { dow: 2, date: '2026-03-04', type: 'Q', km: 9, hardKm: 4, title: 'Threshold', zone: 'Z4', rpe: '6–7', desc: 'q' },
    { dow: 3, date: '2026-03-05', type: 'E', km: 6, title: 'Easy', status: 'done' },
    { dow: 4, date: '2026-03-06', type: 'E', km: 6, title: 'Easy', status: 'rescheduled' },
    { dow: 5, date: '2026-03-07', type: 'L', km: 14, title: 'Long run', status: 'pending', movedFrom: '2026-03-08' },
    { dow: 6, date: '2026-03-08', type: 'R', km: 0, title: 'Istirahat' }
  ] };
  const ev = SC.toEvents([week], paces, '2026-03-03');
  assert.deepEqual(ev.map(e => e.date), ['2026-03-04', '2026-03-07']);
  assert.match(ev[0].title, /Threshold · 9 km/);
  assert.match(ev[0].desc, /Z4 · RPE 6–7/);
});
