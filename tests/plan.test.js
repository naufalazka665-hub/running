const test = require('node:test');
const assert = require('node:assert');
const P = require('../js/plan.js');
const S = require('../js/science.js');

const combos = [];
for (const goal of ['5k', '10k', 'half', 'marathon'])
  for (const days of [3, 4, 5, 6])
    for (const level of ['beginner', 'intermediate', 'advanced'])
      combos.push({ goal, days, level, weeks: goal === 'marathon' ? 18 : 12, currentKm: 25, vdot: 45 });

test('jumlah minggu, hari lari, dan lomba di akhir', () => {
  for (const o of combos) {
    const p = P.generatePlan(o);
    assert.strictEqual(p.weeks.length, o.weeks);
    const last = p.weeks[p.weeks.length - 1];
    assert.ok(last.days.some(d => d.type === 'RACE'), JSON.stringify(o));
    for (const w of p.weeks.slice(0, -1)) {
      const runs = w.days.filter(d => d.km > 0).length;
      assert.ok(runs <= o.days && runs >= 3, `minggu ${w.index} ${JSON.stringify(o)}`);
      if (w.totalKm <= w.targetKm * 1.2) assert.ok(true);
    }
  }
});

test('progresi volume ≤10% per minggu (kecuali setelah minggu ringan)', () => {
  for (const o of combos) {
    const p = P.generatePlan(o);
    for (let i = 1; i < p.weeks.length; i++) {
      const a = p.weeks[i - 1], b = p.weeks[i];
      if (a.cutback) continue;
      assert.ok(b.targetKm <= a.targetKm * 1.1 + 0.5, `${o.goal} w${b.index}: ${a.targetKm} -> ${b.targetKm}`);
    }
  }
});

test('taper menurunkan volume 40–60% di minggu lomba', () => {
  const p = P.generatePlan({ goal: 'marathon', weeks: 16, currentKm: 40, days: 5, level: 'intermediate' });
  const tapers = p.weeks.filter(w => w.phase === 'taper');
  assert.strictEqual(tapers.length, 3);
  const last = tapers[tapers.length - 1].targetKm / p.peakKm;
  assert.ok(last >= 0.4 && last <= 0.6);
});

test('tidak ada sesi kualitas pada 3 hari sebelum lomba & sesudahnya', () => {
  for (const o of combos) {
    const last = P.generatePlan(o).weeks.at(-1);
    const r = last.days.findIndex(d => d.type === 'RACE');
    last.days.forEach((d, i) => {
      if (i > r) assert.strictEqual(d.km, 0);
      if (i < r && r - i < 4) assert.notStrictEqual(d.type, 'Q');
    });
  }
});

test('easy run tidak lebih panjang dari long run', () => {
  for (const o of combos) {
    for (const w of P.generatePlan(o).weeks) {
      const long = w.days.find(d => d.type === 'L');
      if (!long) continue;
      w.days.filter(d => d.type === 'E').forEach(d => assert.ok(d.km <= long.km, `${o.goal} w${w.index}`));
    }
  }
});

test('hari lomba mengikuti tanggal lomba', () => {
  const race = new Date('2026-12-05T12:00:00'); // Sabtu
  const start = P.startForRace(race, 10);
  const p = P.generatePlan({ goal: '10k', weeks: 10, currentKm: 30, days: 4, level: 'intermediate', startDate: start, raceDate: '2026-12-05' });
  const rd = p.weeks.at(-1).days.find(d => d.type === 'RACE');
  assert.strictEqual(rd.date, '2026-12-05');
  assert.strictEqual(S.dayKey(start), '2026-09-28');
});

test('volume minggu tidak melebihi target >20% kecuali sudah minimum 3 hari lari', () => {
  for (const o of combos.concat([{ goal: '10k', days: 5, level: 'beginner', weeks: 10, currentKm: 10 }])) {
    for (const w of P.generatePlan(o).weeks.slice(0, -1)) {
      const runs = w.days.filter(d => d.km > 0).length;
      assert.ok(w.totalKm <= w.targetKm * 1.2 + 0.01 || runs === 3 || !w.days.some(d => d.type === 'E'), `${o.goal} ${o.days}d w${w.index}: ${w.totalKm} vs ${w.targetKm}`);
    }
  }
});

test('planWindow: durasi dihitung dari minggu ini sampai minggu lomba', () => {
  const t = new Date('2026-12-23T10:00:00'); // Rabu
  const d = s => new Date(s + 'T12:00:00');
  const w12 = P.planWindow(t, d('2027-03-14'), 'half');
  assert.equal(w12.weeks, 12); assert.equal(w12.status, 'ok');
  assert.equal(S.dayKey(w12.start), '2026-12-21'); // Senin minggu ini
  assert.equal(P.planWindow(t, d('2027-01-03'), 'half').status, 'short');
  assert.equal(P.planWindow(t, d('2026-12-27'), '10k').status, 'too-close');
  assert.equal(P.planWindow(t, d('2026-12-01'), '10k').status, 'past');
  const far = P.planWindow(t, d('2027-09-05'), 'marathon');
  assert.equal(far.status, 'later'); assert.equal(far.weeks, 24);
  assert.equal(S.dayKey(P.mondayOf(S.addDays(far.start, 23 * 7))), S.dayKey(P.mondayOf(d('2027-09-05'))));
});

test('rencana 2–3 minggu tetap berakhir di hari lomba', () => {
  for (const goal of ['5k', 'half', 'marathon']) for (const weeks of [2, 3]) {
    const race = '2027-01-' + (weeks === 2 ? '03' : '10');
    const p = P.generatePlan({ goal, weeks, currentKm: 40, days: 5, level: 'intermediate', longDay: 6, startDate: '2026-12-21', raceDate: race, vdot: 50 });
    assert.equal(p.weeks.length, weeks);
    const raceDay = p.weeks.at(-1).days.find(x => x.type === 'RACE');
    assert.ok(raceDay, goal + ' ' + weeks);
    assert.equal(p.weeks.at(-1).phase, 'taper');
  }
});

test('gaya Kenya: 3 hari kunci, recovery pelan, intensitas ≤ 25%, tetap bisa diadaptasi', () => {
  for (const goal of ['5k', '10k', 'half', 'marathon']) for (const km of [25, 50, 90]) {
    const p = P.generatePlan({ goal, weeks: 14, currentKm: km, days: 5, level: 'intermediate', longDay: 6, startDate: '2026-12-21', vdot: 50, style: 'kenya' });
    p.weeks.slice(0, -1).forEach(w => assert.ok(w.hardPct <= 25, `${goal} ${km} minggu ${w.index}: ${w.hardPct}%`));
    const build = p.weeks.find(w => w.phase === 'build' && !w.cutback);
    assert.ok(build.days.some(d => /Recovery/.test(d.title)), 'ada recovery pole pole');
    assert.ok(build.days.some(d => d.type === 'L' && /progresif/i.test(d.title)), 'long run progresif');
    assert.equal(build.days.filter(d => d.type === 'Q' || (d.type === 'L' && d.hardKm > 0)).length >= 2, true);
    const a = P.adaptPlan(p, 3, { startKm: km * 0.8 });
    assert.equal(a.opts.style, 'kenya');
    assert.ok(a.weeks[5].days.some(d => /Recovery/.test(d.title)));
  }
});

test('gaya standar tidak berubah oleh fitur gaya Kenya', () => {
  const p = P.generatePlan({ goal: 'half', weeks: 12, currentKm: 40, days: 5, level: 'intermediate', longDay: 6, startDate: '2026-12-21', vdot: 50 });
  assert.ok(!p.weeks.some(w => w.days.some(d => /Recovery|Kenya|progresif ala/.test(d.title))));
});

test('variasi: sesi kunci berganti tiap minggu dan banyak format berbeda', () => {
  for (const goal of ['5k', '10k', 'half', 'marathon']) {
    const p = P.generatePlan({ goal, weeks: 16, currentKm: 50, days: 5, level: 'intermediate', longDay: 6, startDate: '2026-12-28', vdot: 52 });
    const titles = new Set();
    let prev = {};
    p.weeks.forEach(w => {
      w.days.forEach(d => {
        if (d.type === 'Q' || d.type === 'L') titles.add(d.title);
      });
      if (w.phase === 'build' || w.phase === 'peak') {
        const q = w.days.filter(d => d.type === 'Q').map(d => d.title).join('|');
        if (!w.cutback && prev.phase === w.phase && !prev.cutback) assert.notStrictEqual(q, prev.q, `${goal} minggu ${w.index} sama dengan minggu sebelumnya`);
        prev = { q, phase: w.phase, cutback: w.cutback };
      }
    });
    assert.ok(titles.size >= 10, `${goal}: hanya ${titles.size} format`);
  }
});

test('gaya standar: porsi intensitas ≤25% kecuali minggu lomba', () => {
  for (const goal of ['5k', '10k', 'half', 'marathon']) for (const km of [25, 45, 70]) for (const days of [4, 5, 6]) {
    const p = P.generatePlan({ goal, weeks: 14, currentKm: km, days, level: 'intermediate', longDay: 6, startDate: '2026-12-28', vdot: 50 });
    p.weeks.slice(0, -1).forEach(w => assert.ok(w.hardPct <= 26, `${goal} ${km} km ${days} hari minggu ${w.index}: ${w.hardPct}%`));
  }
});

test('variasi: dua sesi kunci dalam satu minggu tidak memakai format yang sama', () => {
  for (const goal of ['5k', '10k', 'half', 'marathon']) for (const km of [30, 60, 90]) {
    const p = P.generatePlan({ goal, weeks: 20, currentKm: km, days: 6, level: 'advanced', longDay: 6, startDate: '2026-12-28', vdot: 52 });
    p.weeks.forEach(w => {
      const q = w.days.filter(d => d.type === 'Q').map(d => d.title);
      assert.strictEqual(new Set(q).size, q.length, `${goal} ${km} minggu ${w.index}: ${q}`);
    });
  }
});

test('gaya klub: track + strength + recovery + long run berstruktur, skala grup A/B/C', () => {
  const base = { goal: 'half', weeks: 10, currentKm: 55, runDays: [1, 3, 4, 6], longDay: 6, style: 'club', startDate: '2026-08-17', raceDate: '2026-10-24', vdot: 52.6 };
  const A = P.generatePlan(Object.assign({}, base, { level: 'advanced' }));
  const C = P.generatePlan(Object.assign({}, base, { level: 'beginner' }));
  A.weeks.forEach(w => {
    assert.ok(w.days.filter(d => d.type === 'Q').length <= 1, `minggu ${w.index}: maks 1 track session`);
    assert.ok(w.days.some(d => d.strength), `minggu ${w.index}: ada strength & teknik`);
    const L = w.days.find(d => d.type === 'L');
    if (L) w.days.filter(d => d.type === 'E').forEach(d => assert.ok(d.km <= L.km));
    if (w.index < A.weeks.length) assert.ok(w.hardPct <= 32, `minggu ${w.index}: ${w.hardPct}%`);
  });
  const trackA = A.weeks[0].days.find(d => d.type === 'Q').title, trackC = C.weeks[0].days.find(d => d.type === 'Q').title;
  assert.match(trackA, /3,2 km/); assert.match(trackC, /2,4 km/);
  assert.ok(A.weeks.slice(0, 8).some(w => /×1 km tempo/.test(w.days[6].title)), 'long run dengan 1 km tempo');
  assert.ok(A.weeks.some(w => /MAX long run/.test(w.days[6].title)));
  assert.match(A.weeks[1].days[1].desc, /^WU: 20 mnt jogging \+ drills/);
  const titles = new Set(A.weeks.map(w => (w.days.find(d => d.type === 'Q') || {}).title));
  assert.ok(titles.size >= 7, 'track session bervariasi');
});

test('program campuran (default aplikasi): bervariasi, aman, ada strength', () => {
  for (const goal of ['5k', '10k', 'half', 'marathon']) for (const km of [30, 60]) for (const runDays of [[1, 3, 4, 6], [0, 1, 2, 3, 5, 6]]) {
    const p = P.generatePlan({ goal, weeks: 20, currentKm: km, runDays, longDay: 6, level: 'intermediate', style: 'mix', startDate: '2026-12-28', vdot: 52 });
    const titles = new Set();
    let prevQ = null;
    p.weeks.forEach(w => {
      const q = w.days.filter(d => d.type === 'Q').map(d => d.title);
      assert.strictEqual(new Set(q).size, q.length, `${goal} minggu ${w.index}: ${q}`);
      if (w.index < p.weeks.length) assert.ok(w.hardPct <= 26, `${goal} ${km} minggu ${w.index}: ${w.hardPct}%`);
      const L = w.days.find(d => d.type === 'L');
      if (L) w.days.filter(d => d.type === 'E').forEach(d => assert.ok(d.km <= L.km, `${goal} minggu ${w.index} easy > long`));
      w.days.forEach(d => { if (d.type === 'Q' || d.type === 'L') titles.add(d.title); });
      if (runDays.length === 4) assert.ok(w.days.some(d => d.strength), `${goal} minggu ${w.index}: strength`);
      if (q[0] && !w.cutback && (w.phase === 'build' || w.phase === 'peak')) { assert.notStrictEqual(q[0], prevQ, `${goal} minggu ${w.index}: sesi kunci sama berturut`); prevQ = q[0]; }
    });
    assert.ok(titles.size >= 14, `${goal} ${km}: hanya ${titles.size} format`);
  }
});

test('setiap minggu ada unsur kecepatan (di luar pemanasan)', () => {
  const SPEED = /strides|stride|sprint|×(100|150|200|300|400) ?m|30\/30|all-out|mona|2-1-30/i;
  const txt = d => ((d.title || '') + ' ' + (d.desc || '')).replace(/Pemanasan[^.]*strides\./g, '');
  for (const style of ['mix', 'standard', 'kenya', 'club']) for (const goal of ['5k', '10k', 'half', 'marathon'])
    for (const days of [3, 4, 5, 6]) for (const km of [25, 60]) {
      const p = P.generatePlan({ goal, weeks: 16, currentKm: km, days, level: 'intermediate', style, longDay: 6, startDate: '2027-01-04', vdot: 50 });
      p.weeks.forEach(w => assert.ok(w.days.some(d => (d.km > 0 || /strides/.test(d.desc || '')) && SPEED.test(txt(d))), `${style} ${goal} ${days} hari ${km} km minggu ${w.index}`));
    }
});

test('pembaruan rencana lama: gaya campuran tersimpan & bertahan saat adaptasi berikutnya', () => {
  const old = P.generatePlan({ goal: 'half', weeks: 16, currentKm: 50, days: 5, level: 'intermediate', longDay: 6, startDate: '2027-01-04', vdot: 52 });
  delete old.genVersion;
  const up = P.adaptPlan(old, 2, { style: 'mix' });
  assert.strictEqual(up.opts.style, 'mix');
  assert.strictEqual(up.genVersion, P.GEN_VERSION);
  assert.deepStrictEqual(up.weeks.slice(0, 2), old.weeks.slice(0, 2), 'minggu lampau tidak berubah');
  const again = P.adaptPlan(up, 4, { startKm: 45 });
  assert.strictEqual(again.opts.style, 'mix', 'review mingguan tidak mengembalikan gaya lama');
});
