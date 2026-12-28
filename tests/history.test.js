const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../js/science.js');
const H = require('../js/history.js');

const L = (date, km, min, type = 'E', extra = {}) => Object.assign({ id: date + km, date, km, minutes: min, type, rpe: type === 'Q' ? 7 : 3 }, extra);
const logs = [
  L('2026-11-30', 10, 55), L('2026-12-02', 8, 34, 'Q'), L('2026-12-06', 18, 100, 'L'),
  L('2026-12-07', 10, 54, 'E', { hr: 140 }), L('2026-12-09', 10.1, 41, 'Q', { hr: 170 }), L('2026-12-13', 21.3, 88, 'RACE', { hr: 175, notes: 'Half' }),
  L('2026-12-14', 6, 35), L('2026-12-14', 5, 99, 'X'), L('2026-12-16', 5.05, 20.5, 'Q', { seconds: 1230 })
];

test('periodStats: total, pace tertimbang, terpanjang, cross-training diabaikan', () => {
  const s = H.periodStats(logs, '2026-12-07', '2026-12-20');
  assert.equal(s.runs, 5);
  assert.equal(s.km, 52.5);
  const sec = (54 + 41 + 88 + 35) * 60 + 1230;
  assert.equal(s.sec, sec);
  assert.ok(Math.abs(s.pace - sec / 52.45) < 1);
  assert.equal(s.longest.km, 21.3);
  assert.equal(s.hard, 3);
  assert.equal(s.perWeek, 26.2); // 52,45 km / 14 hari × 7
  assert.ok(s.hr >= 140 && s.hr <= 175);
});

test('weekly: minggu Senin–Minggu, terbaru terakhir, blok harian', () => {
  const w = H.weekly(logs, '2026-12-17', 3);
  assert.deepEqual(w.map(x => x.start), ['2026-11-30', '2026-12-07', '2026-12-14']);
  assert.equal(w[0].km, 36);
  assert.equal(w[1].runs, 3);
  assert.equal(w[1].days[6].type, 'RACE');
  assert.equal(w[2].days[0].km, 6); // X tidak dihitung
  assert.equal(w[2].logs[0].date, '2026-12-16'); // terbaru dulu
  assert.equal(H.weekly(logs, '2026-12-17').length, 3); // semua: sejak minggu lari pertama
});

test('bestEfforts: pakai pace rata-rata lari dengan jarak mendekati', () => {
  const b = H.bestEfforts(logs);
  const k5 = b.find(x => x.label === '5K');
  assert.equal(k5.date, '2026-12-16');
  assert.equal(k5.sec, Math.round(1230 / 5.05 * 5));
  const k10 = b.find(x => x.label === '10K');
  assert.equal(k10.date, '2026-12-09');
  assert.equal(b.find(x => x.label === 'Half').race, true);
  assert.equal(b.find(x => x.label === 'Marathon').sec, null);
});

test('fitnessTrend: VDOT tertinggi per bulan, bulan kosong null', () => {
  const t = H.fitnessTrend(logs, '2026-12-28', 3);
  assert.deepEqual(t.map(x => x.month), ['2026-10', '2026-11', '2026-12']);
  assert.equal(t[0].vdot, null);
  const hm = S.vdot(21300, 88 * 60);
  assert.ok(Math.abs(t[2].vdot - hm) < 0.11, t[2].vdot + ' vs ' + hm);
  assert.ok(t[1].vdot > 0);
});

test('recap: bandingkan dengan lari sejenis 28 hari terakhir', () => {
  const last = logs.find(l => l.date === '2026-12-14' && l.type === 'E');
  const r = H.recap(last, logs);
  assert.equal(r.compared, 3); // E/L sebelumnya: 30 Nov, 6 Des, 7 Des
  assert.ok(r.paceDiff > 0, 'lebih pelan dari rata-rata easy');
  assert.equal(r.baseHr, 140);
  assert.equal(H.recap({ type: 'X', km: 5, minutes: 30 }, logs), null);
  assert.equal(H.change(110, 100), 10);
  assert.equal(H.change(5, 0), null);
});
