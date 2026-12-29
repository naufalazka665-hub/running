/*
 * plan.js — generator rencana latihan berperiodisasi.
 *
 * Prinsip yang diterapkan (lihat knowledge.js untuk referensi lengkap):
 * - Periodisasi blok: Base -> Build -> Peak -> Taper (Issurin 2010; Mujika et al. 2018).
 * - Progresi volume konservatif (maks ~10%/minggu) + minggu pemulihan tiap minggu ke-4
 *   (heuristik praktis; Nielsen et al. 2014 menemukan lonjakan >30% dalam 2 minggu berisiko).
 * - Distribusi intensitas ~80/20 (Seiler & Kjerland 2006; Stöggl & Sperlich 2014).
 * - Batas volume sesi keras: T ≤10%, I ≤8%, R ≤5% volume mingguan (Daniels 2014).
 * - Taper: volume turun 40–60%, intensitas & frekuensi dipertahankan (Bosquet et al. 2007).
 */
(function (root) {
  'use strict';

  var S = (typeof module !== 'undefined' && module.exports) ? require('./science.js') : root.Science;

  var DAY_NAMES = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

  var GOALS = {
    '5k': { label: '5K', m: 5000, longCap: 16, taper: 1, peak: { beginner: 30, intermediate: 50, advanced: 70 } },
    '10k': { label: '10K', m: 10000, longCap: 19, taper: 1, peak: { beginner: 35, intermediate: 55, advanced: 80 } },
    half: { label: 'Half marathon', m: 21097.5, longCap: 24, taper: 2, peak: { beginner: 40, intermediate: 60, advanced: 90 } },
    marathon: { label: 'Marathon', m: 42195, longCap: 32, taper: 3, peak: { beginner: 50, intermediate: 70, advanced: 100 } }
  };

  var TAPER_FACTORS = { 1: [0.6], 2: [0.75, 0.5], 3: [0.8, 0.65, 0.45] };

  // Pola hari jika long run hari Minggu (index 6). Q = sesi kualitas, E = easy, L = long.
  var PATTERNS = {
    3: { 1: 'Q', 3: 'E', 6: 'L' },
    4: { 1: 'Q', 3: 'Q2', 5: 'E', 6: 'L' },
    5: { 1: 'Q', 2: 'E', 3: 'Q2', 5: 'E', 6: 'L' },
    6: { 0: 'E', 1: 'Q', 2: 'E', 3: 'Q2', 5: 'E', 6: 'L' }
  };

  var LONG_FRAC = { 3: 0.36, 4: 0.31, 5: 0.28, 6: 0.25 };

  /** Hari lari bawaan (0=Sen..6=Min) untuk jumlah hari & hari long run tertentu. */
  function defaultRunDays(n, longDay) {
    var shift = (((longDay === undefined ? 6 : longDay) - 6) % 7 + 7) % 7;
    return Object.keys(PATTERNS[n]).map(function (k) { return (Number(k) + shift) % 7; }).sort(function (a, b) { return a - b; });
  }

  function cyc(a, b) { var d = Math.abs(a - b); return Math.min(d, 7 - d); }

  /**
   * Bagi peran sesi ke hari lari pilihan pelari.
   * Long run di longDay; 1 sesi kualitas (3 hari lari) atau 2 (≥4 hari) ditempatkan sejauh mungkin
   * dari long run dan dari satu sama lain. Hari sesudah long run dihindari untuk sesi keras
   * (prinsip hard–easy; ≥48 jam antar sesi keras). Minggu dianggap berputar (Min → Sen).
   */
  function dayRoles(runDays, longDay) {
    var days = runDays.slice().sort(function (a, b) { return a - b; });
    var long = days.indexOf(longDay) >= 0 ? longDay : days[days.length - 1];
    var others = days.filter(function (d) { return d !== long; });
    var nQ = days.length >= 4 ? 2 : 1;
    var best = null;
    function cost(qs) {
      var c = 0;
      qs.forEach(function (q) {
        if ((long + 1) % 7 === q) c += 6;      // sehari setelah long run
        else if ((q + 1) % 7 === long) c += 4; // sehari sebelum long run
      });
      if (qs.length === 2 && cyc(qs[0], qs[1]) === 1) c += 10;
      var gaps = qs.reduce(function (a, q) { return a + cyc(q, long); }, 0) + (qs.length === 2 ? cyc(qs[0], qs[1]) : 0);
      return c - 0.1 * gaps;
    }
    for (var i = 0; i < others.length; i++) {
      if (nQ === 1) { var c1 = cost([others[i]]); if (!best || c1 < best.c - 1e-9) best = { c: c1, qs: [others[i]] }; continue; }
      for (var j = i + 1; j < others.length; j++) {
        var c2 = cost([others[i], others[j]]);
        if (!best || c2 < best.c - 1e-9) best = { c: c2, qs: [others[i], others[j]] };
      }
    }
    var roles = {};
    days.forEach(function (d) { roles[d] = 'E'; });
    roles[long] = 'L';
    if (best) { roles[best.qs[0]] = 'Q'; if (best.qs[1] !== undefined) roles[best.qs[1]] = 'Q2'; }
    return roles;
  }

  function round1(x) { return Math.round(x * 2) / 2; } // kelipatan 0,5 km

  function paceTxt(paces, key) {
    if (!paces) return '';
    if (key === 'E') return ' @ ' + S.fmtPace(paces.E.fast) + '–' + S.fmtPace(paces.E.slow) + '/km';
    return paces[key] ? ' @ ' + S.fmtPace(paces[key].pace) + '/km' : '';
  }

  /** Bagi minggu non-taper menjadi fase base/build/peak. */
  function phaseOf(i, nTrain) {
    var base = Math.max(1, Math.round(nTrain * 0.4));
    var build = Math.max(1, Math.round(nTrain * 0.35));
    if (nTrain <= 3) { base = 1; build = Math.max(0, nTrain - 2); }
    if (i < base) return 'base';
    if (i < base + build) return 'build';
    return 'peak';
  }

  /** Volume mingguan: naik maks 10%/minggu menuju puncak, cutback tiap minggu ke-4, lalu taper. */
  function volumeCurve(opts) {
    var goal = GOALS[opts.goal];
    var nTaper = Math.min(goal.taper, Math.max(1, opts.weeks - 3));
    var nTrain = opts.weeks - nTaper;
    var start = Math.max(10, opts.currentKm);
    var target = Math.max(start, goal.peak[opts.level]);
    var vols = [];
    var running = start;
    for (var i = 0; i < nTrain; i++) {
      var cutback = (i + 1) % 4 === 0 && i < nTrain - 1;
      if (cutback) {
        vols.push({ km: running * 0.8, cutback: true });
      } else {
        if (i > 0) running = Math.min(target, running * 1.1);
        vols.push({ km: running, cutback: false });
      }
    }
    var peakKm = running;
    TAPER_FACTORS[nTaper].forEach(function (f) { vols.push({ km: peakKm * f, cutback: false, taper: true }); });
    return { vols: vols, nTrain: nTrain, nTaper: nTaper, peakKm: peakKm };
  }

  // ---------- Pustaka sesi ----------
  // Setiap fungsi mengembalikan { title, desc, km, hardKm, zone, rpe }.
  var WU = 2, CD = 1.5;

  function easyRun(km, paces) {
    return { type: 'E', title: 'Easy run', km: km, hardKm: 0, zone: 'Z2', rpe: '2–3',
      desc: km + ' km santai' + paceTxt(paces, 'E') + '. Bisa ngobrol (talk test).' + (paces ? ' Jangan lebih cepat dari ' + S.fmtPace(paces.E.fast) + '/km: di atas itu sudah zona abu-abu.' : '') };
  }

  function strides(km, paces) {
    return { type: 'E', title: 'Easy + strides', km: km, hardKm: 0, zone: 'Z2', rpe: '2–3 (strides 7)',
      desc: km + ' km easy' + paceTxt(paces, 'E') + ', lalu 6×20 dtk strides (cepat & rileks, bukan sprint) dengan jalan/jog 60 dtk.' };
  }

  function hills(km) {
    return { type: 'Q', title: 'Hill sprints', km: km, hardKm: 0.5, zone: 'Z1 + neuromuskular', rpe: '2–3 (sprint 8–9)',
      desc: km + ' km easy, sisipkan 8×10 dtk sprint tanjakan curam, jalan turun pulih penuh (~90 dtk). Membangun kekuatan & economy dengan risiko rendah.' };
  }

  function fartlek(weekKm) {
    var reps = Math.min(10, Math.max(5, Math.round(weekKm / 8)));
    var km = round1(WU + CD + reps * 0.5);
    return { type: 'Q', title: 'Fartlek', km: km, hardKm: reps * 0.25, zone: 'Z2–Z3', rpe: '6–7',
      desc: 'Pemanasan ' + WU + ' km. ' + reps + '×1 mnt cepat (~pace 10K) / 1 mnt jog. Pendinginan ' + CD + ' km.' };
  }

  function threshold(weekKm, paces, stage) {
    var tKm = Math.max(3, Math.min(weekKm * 0.10, 10));
    var main;
    if (stage === 0) {
      var reps = Math.max(2, Math.round(tKm / 1.6));
      main = reps + '×1,6 km @ T' + paceTxt(paces, 'T') + ', jog 1 mnt';
      tKm = reps * 1.6;
    } else if (stage === 1) {
      var r2 = Math.max(2, Math.round(tKm / 2.4));
      main = r2 + '×2,4 km @ T' + paceTxt(paces, 'T') + ', jog 2 mnt';
      tKm = r2 * 2.4;
    } else {
      tKm = Math.min(tKm, 8);
      main = 'Tempo kontinu ' + round1(tKm) + ' km @ T' + paceTxt(paces, 'T');
    }
    return { type: 'Q', title: 'Threshold', km: round1(WU + CD + tKm + 0.5), hardKm: tKm, zone: 'Z4 (Seiler Z2)', rpe: '6–7',
      desc: 'Pemanasan ' + WU + ' km. ' + main + '. "Comfortably hard": stabil, bisa bicara terpatah. Pendinginan ' + CD + ' km.' };
  }

  function intervals(weekKm, paces, repM) {
    var iKm = Math.max(3, Math.min(weekKm * 0.08, 10));
    var reps = Math.max(3, Math.round(iKm / (repM / 1000)));
    iKm = reps * repM / 1000;
    var rec = repM >= 1000 ? '3 mnt jog' : '2 mnt jog';
    return { type: 'Q', title: 'Interval VO2max', km: round1(WU + CD + iKm * 1.5), hardKm: iKm, zone: 'Z5 (Seiler Z3)', rpe: '8–9',
      desc: 'Pemanasan ' + WU + ' km + 4 strides. ' + reps + '×' + repM + ' m @ I' + paceTxt(paces, 'I') + ', ' + rec + ' (pulih ~ sama dengan waktu kerja). Pendinginan ' + CD + ' km.' };
  }

  function reps(weekKm, paces) {
    var rKm = Math.max(2, Math.min(weekKm * 0.05, 5));
    var n = Math.max(6, Math.round(rKm / 0.2));
    return { type: 'Q', title: 'Repetisi (speed)', km: round1(WU + CD + n * 0.4), hardKm: n * 0.2, zone: 'R / neuromuskular', rpe: '8',
      desc: 'Pemanasan ' + WU + ' km. ' + n + '×200 m @ R' + paceTxt(paces, 'R') + ', jog 200 m pulih penuh. Fokus form & cadence. Pendinginan ' + CD + ' km.' };
  }

  function racePace(goalKey, weekKm, paces) {
    var key = goalKey === 'half' ? 'HM' : goalKey === 'marathon' ? 'M' : goalKey === '10k' ? '10K' : '5K';
    var goal = GOALS[goalKey];
    var blockKm = goalKey === 'half' ? Math.min(8, weekKm * 0.12) : goalKey === 'marathon' ? Math.min(14, weekKm * 0.18) : Math.min(5, weekKm * 0.08);
    var reps = goalKey === 'half' || goalKey === 'marathon' ? 2 : 5;
    var rep = round1(blockKm / reps);
    if (goalKey === '5k' || goalKey === '10k') rep = goalKey === '5k' ? 1 : 2;
    blockKm = rep * reps;
    // pace marathon berada di sekitar ambang aerobik (LT1) sehingga hanya dihitung separuh sebagai "keras"
    return { type: 'Q', title: 'Race pace ' + goal.label, km: round1(WU + CD + blockKm * 1.2), hardKm: goalKey === 'marathon' ? blockKm / 2 : blockKm, zone: 'Spesifik lomba', rpe: '6–8',
      desc: 'Pemanasan ' + WU + ' km. ' + reps + '×' + rep + ' km @ pace target ' + goal.label + paceTxt(paces, key) + ', jog 2–3 mnt. Latih ritme, nutrisi, dan sepatu lomba. Pendinginan ' + CD + ' km.' };
  }

  function longRun(km, phase, goalKey, paces, weekInPhase) {
    var w = { type: 'L', title: 'Long run', km: km, hardKm: 0, zone: 'Z2', rpe: '3–4',
      desc: km + ' km santai' + paceTxt(paces, 'E') + '. Latih asupan cairan & karbohidrat bila >75 mnt.' };
    if (goalKey === 'marathon' && phase === 'peak') {
      var mKm = Math.min(16, Math.round(km * 0.45));
      w.title = 'Long run + M pace';
      w.hardKm = mKm / 2;
      w.desc = km + ' km: ' + round1(km - mKm) + ' km easy lalu ' + mKm + ' km @ M' + paceTxt(paces, 'M') + '. Gladi resik gel/minum tiap 20–30 mnt (target 60–90 g karbo/jam).';
    } else if (goalKey === 'half' && phase === 'peak' && weekInPhase % 2 === 1) {
      w.title = 'Long run progresif';
      w.hardKm = 3;
      w.desc = km + ' km easy, 3 km terakhir naik ke pace HM' + paceTxt(paces, 'HM') + '.';
    } else if (phase === 'build' && weekInPhase % 2 === 1 && km >= 12) {
      w.title = 'Long run finish kuat';
      w.hardKm = 2;
      w.desc = km + ' km easy, 2 km terakhir @ M/steady. Tetap terkontrol.';
    }
    return w;
  }

  // ---------- Pustaka sesi variatif (gaya standar) ----------
  // Setiap kategori punya beberapa format; minggu ke-i memakai format (i + salt) mod n, jadi sesi
  // berganti tiap minggu tanpa acak (rencana tetap sama bila dibuat ulang/diadaptasi).
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function pt(paces, key, off) {
    if (!paces) return '';
    var base = key === 'E' ? paces.E.fast : paces[key].pace;
    return ' @ ' + S.fmtPace(base + (off || 0)) + '/km';
  }
  function pick(list, ctx, salt) { return list[((ctx.wi || 0) + (salt || 0)) % list.length]; }
  function qs(title, workKm, recKm, hardKm, zone, rpe, main, why, wu) {
    wu = wu === undefined ? WU : wu;
    return { type: 'Q', title: title, km: round1(wu + workKm + recKm + CD), hardKm: round1(hardKm), zone: zone, rpe: rpe,
      desc: 'Pemanasan ' + wu + ' km' + (wu >= 2 ? ' + 4 strides' : '') + '. ' + main + '. Pendinginan ' + CD + ' km.' + (why ? ' Tujuan: ' + why : '') };
  }
  var JOG = 0.15; // km per menit jog pemulihan (±6:40/km)

  // VO2max (pace I): 3–8 km kerja, ±8% volume mingguan (Daniels)
  function libVo2(ctx) {
    var pc = ctx.paces, iKm = clamp(ctx.weekKm * 0.08, 3, 8);
    return pick([
      function () { var n = Math.max(4, Math.round(iKm)); return qs(n + '×1 km VO2max', n, n * 2.5 * JOG, n, 'Z5 (I)', '8', n + '×1 km' + pt(pc, 'I') + ', jog 2:30 mnt', 'kapasitas aerobik maksimal; tiap rep 3–4 menit di VO2max.'); },
      function () { var n = Math.max(5, Math.round(iKm / 0.8)); return qs(n + '×800 m', n * 0.8, n * 2 * JOG, n * 0.8, 'Z5 (I)', '8', n + '×800 m' + pt(pc, 'I') + ', jog 2 mnt', 'VO2max dengan rep lebih pendek, fokus ritme rileks.'); },
      function () { var n = Math.max(3, Math.round(iKm / 1.2)); return qs(n + '×1,2 km', n * 1.2, n * 3 * JOG, n * 1.2, 'Z5 (I)', '8–9', n + '×1,2 km' + pt(pc, 'I', 2) + ', jog 3 mnt', 'rep panjang VO2max; jaga split tiap rep sama.'); },
      function () { var big = iKm >= 5.5, w = big ? 6.4 : 3.6; return qs('Piramida ' + (big ? '400→1600→400' : '400→1200→400'), w, w * 2.2 * JOG / 0.8 * 0.5, w, 'Z5 (I)', '8', (big ? '400-800-1200-1600-1200-800-400 m' : '400-800-1200-800-400 m') + pt(pc, 'I') + ' (400 m sedikit lebih cepat), jog separuh durasi rep', 'variasi rangsang VO2max; turunan piramida melatih finis saat lelah.'); },
      function () { var n = clamp(Math.round(iKm * 1.4), 6, 10); return qs(n + '×90 dtk tanjakan', n * 0.35, n * 0.3, n * 0.35, 'Z5 (usaha I)', '8', n + '×90 dtk menanjak (3–6%) dengan usaha setara pace I, jog turun sebagai pemulihan', 'kekuatan & VO2max dengan benturan lebih kecil.'); }
    ], ctx, 1)();
  }
  // Threshold (pace T): ±10% volume, maks 10 km (Daniels); format dari riwayat pelari (3×3 km, 2×4 km + 2 km)
  function libThr(ctx) {
    var pc = ctx.paces, tKm = clamp(ctx.weekKm * 0.1, 4, 10);
    return pick([
      function () { var n = Math.max(4, Math.round(tKm)); return qs(n + '×1 km cruise', n, n * JOG, n, 'Z4 (T)', '6–7', n + '×1 km' + pt(pc, 'T') + ', jog 60 dtk', 'ambang laktat dengan istirahat pendek (cruise intervals).'); },
      function () { var r = tKm >= 6 ? 3 : 2, n = Math.max(2, Math.round(tKm / r)); return qs(n + '×' + r + ' km threshold', n * r, n * 2 * JOG, n * r, 'Z4 (T)', '6–7', n + '×' + r + ' km' + pt(pc, 'T') + ', jog 2 mnt', 'tahan pace threshold lebih lama per rep.'); },
      function () { var a = tKm >= 9 ? 4 : tKm >= 7 ? 3 : 2, t = tKm >= 7 ? 2 : 1; return qs('2×' + a + ' km + ' + t + ' km cutdown', 2 * a + t, 2 * 2 * JOG, 2 * a + t, 'Z4 → Z5', '7', '2×' + a + ' km' + pt(pc, 'T') + ', jog 2 mnt, lalu ' + t + ' km' + pt(pc, '10K'), 'finis lebih cepat saat sudah lelah, kebalikan kebiasaan positive split.'); },
      function () { var k = round1(Math.min(tKm, 8)); return qs('Tempo ' + k + ' km', k, 0, k, 'Z4 (T)', '6–7', 'Tempo kontinu ' + k + ' km' + pt(pc, 'T') + ', split rata (±3 dtk/km)', 'daya tahan di ambang laktat; latih pacing rata.'); },
      function () { var lv = tKm >= 9 ? [4, 3, 2, 1] : tKm >= 6 ? [3, 2, 1] : [2, 1.5, 1], keys = lv.length === 4 ? ['HM', 'T', '10K', '5K'] : ['T', '10K', '5K'], tot = lv.reduce(function (a, b) { return a + b; }, 0);
        return qs('Cutdown ' + lv.join('-').replace(/\./g, ',') + ' km', tot, (lv.length - 1) * 1.5 * JOG, tot, 'Z3 → Z5', '6 → 8', lv.map(function (k, j) { return String(k).replace('.', ',') + ' km' + pt(pc, keys[j]); }).join(', ') + ', jog 90 dtk', 'tiap blok lebih cepat: melatih finis kuat.'); },
      function () { var a = Math.max(2, Math.round(tKm / 2)); return qs('Tempo negative split', 2 * a, 0, 2 * a, 'Z3 → Z4', '6–7', a + ' km' + pt(pc, 'HM', 8) + ' lalu langsung ' + a + ' km' + pt(pc, 'T'), 'paruh kedua lebih cepat; latihan pacing untuk lomba.'); }
    ], ctx, 2)();
  }
  // Spesifik lomba (fase peak)
  function libSpecific(ctx) {
    var pc = ctx.paces, g = ctx.goal, wk = ctx.weekKm;
    if (g === '5k') return pick([
      function () { return qs('5×1 km @5K', 5, 5 * 2 * JOG, 5, 'Spesifik 5K', '8', '5×1 km' + pt(pc, '5K') + ', jog 2 mnt', 'nyaman di pace lomba 5K.'); },
      function () { return qs('12×400 m @5K', 4.8, 12 * 0.75 * JOG, 4.8, 'Spesifik 5K', '8', '12×400 m' + pt(pc, '5K', -3) + ', jog 45 dtk', 'pace lomba dengan istirahat pendek.'); },
      function () { return qs('3×1,6 km @5K', 4.8, 3 * 3 * JOG, 4.8, 'Spesifik 5K', '8–9', '3×1,6 km' + pt(pc, '5K') + ', jog 3 mnt', 'rep panjang di pace lomba.'); }
    ], ctx, 3)();
    if (g === '10k') return pick([
      function () { var n = wk >= 50 ? 5 : 4; return qs(n + '×2 km @10K', n * 2, n * 1.5 * JOG, n * 2, 'Spesifik 10K', '7–8', n + '×2 km' + pt(pc, '10K') + ', jog 90 dtk', 'daya tahan di pace lomba 10K.'); },
      function () { return qs('3×3 km @10K', 9, 3 * 2 * JOG, 9, 'Spesifik 10K', '8', '3×3 km' + pt(pc, '10K', 2) + ', jog 2 mnt', 'blok panjang di pace lomba.'); },
      function () { return qs('8×1 km @10K', 8, 8 * JOG, 8, 'Spesifik 10K', '7–8', '8×1 km' + pt(pc, '10K', -2) + ', jog 60 dtk', 'pace lomba dengan istirahat pendek.'); },
      function () { return qs('Simulasi 10K 4-3-2', 9, 2 * 1.5 * JOG, 9, 'Spesifik 10K', '7 → 9', '4 km' + pt(pc, '10K', 5) + ', 3 km' + pt(pc, '10K') + ', 2 km' + pt(pc, '10K', -5) + ', jog 90 dtk', 'pacing lomba: mulai terkontrol, finis cepat.'); }
    ], ctx, 3)();
    if (g === 'half') return pick([
      function () { var n = wk >= 55 ? 3 : 2; return qs(n + '×5 km @HM', n * 5, (n - 1) * 1, n * 5, 'Spesifik HM', '7', n + '×5 km' + pt(pc, 'HM') + ', 1 km float' + pt(pc, 'M', 15), 'daya tahan spesifik half marathon.'); },
      function () { return qs('2×6 km @HM', 12, 2 * 3 * JOG, 12, 'Spesifik HM', '7', '2×6 km' + pt(pc, 'HM') + ', jog 3 mnt', 'blok panjang di pace lomba.'); },
      function () { return qs('4×3 km @HM', 12, 4 * 1.5 * JOG, 12, 'Spesifik HM', '6–7', '4×3 km' + pt(pc, 'HM', -3) + ', jog 90 dtk', 'volume pace lomba dengan istirahat pendek.'); },
      function () { return qs('Simulasi pacing HM 10 km', 10, 0, 10, 'Spesifik HM', '6 → 8', '5 km' + pt(pc, 'HM', 8) + ' lalu 5 km' + pt(pc, 'HM', -3) + ', tanpa jeda', 'latihan anti positive split: km awal sengaja lebih pelan.'); }
    ], ctx, 3)();
    return pick([
      function () { var k = wk >= 70 ? 8 : 6; return qs('2×' + k + ' km @M', 2 * k, 1, k, 'M pace', '6', '2×' + k + ' km' + pt(pc, 'M') + ', 1 km float' + pt(pc, 'M', 20), 'pace marathon & ekonomi bahan bakar.'); },
      function () { return qs('3×5 km @M', 15, 2, 7.5, 'M pace', '6', '3×5 km' + pt(pc, 'M') + ', 1 km float', 'volume pace lomba.'); },
      function () { var k = clamp(Math.round(wk * 0.2), 10, 16); return qs(k + ' km @M kontinu', k, 0, k / 2, 'M pace', '6', k + ' km kontinu' + pt(pc, 'M') + ', latih gel tiap 25–30 mnt', 'gladi resik pace & nutrisi lomba.'); }
    ], ctx, 3)();
  }
  // Kecepatan & ekonomi (R)
  function libSpeed(ctx) {
    var pc = ctx.paces;
    return pick([
      function () { return qs('10×200 m', 2, 10 * 0.2, 2, 'R', '8', '10×200 m' + pt(pc, 'R') + ', jog 200 m', 'kecepatan & ekonomi lari, pulih penuh.'); },
      function () { return qs('8×300 m', 2.4, 8 * 0.3, 2.4, 'R', '8', '8×300 m' + pt(pc, 'R') + ', jog 300 m', 'kecepatan dengan form rileks.'); },
      function () { return qs('6×400 m', 2.4, 6 * 0.4, 2.4, 'R', '8', '6×400 m' + pt(pc, 'R', 3) + ', jog 400 m', 'kecepatan lomba pendek.'); }
    ], ctx, 4)();
  }
  // Fase base: rangsang ringan & bervariasi
  // Fase base: kecepatan bervariasi, dikenalkan bertahap.
  // Base awal = neuromuskular ringan (strides, sprint tanjakan, 200 m @R): ekonomi lari tanpa beban metabolik besar.
  // Base lanjut = fartlek, 30/30, tanjakan lebih panjang, tempo pendek: mulai menyentuh ambang & VO2max (Daniels fase I–II).
  function libBase(ctx) {
    var pc = ctx.paces, wk = ctx.weekKm, ek = round1(Math.max(5, wk * 0.13));
    var early = [
      function () { return hills(ek); },
      function () { var n = wk >= 45 ? 10 : 8; return qs(n + '×200 m speed', n * 0.2, n * 0.2, n * 0.2, 'R', '7–8', n + '×200 m' + pt(pc, 'R') + ', jog 200 m (pulih penuh). Fokus rileks, lengan aktif, cadence tinggi', 'ekonomi & kecepatan dasar tanpa lelah berat.', 2); },
      function () { return qs('Strides 10×100 m', 1, 1, 0.5, 'Neuromuskular', '6–7', round1(ek - 3) + ' km easy lalu 10×100 m strides (akselerasi bertahap ke ±pace 3K), jalan kembali', 'form cepat & rileks.', 0); },
      function () { var n = wk >= 45 ? 8 : 6; return qs(n + '×45 dtk tanjakan', n * 0.2, n * 0.2, n * 0.2, 'Z5 (usaha 5K)', '7–8', n + '×45 dtk menanjak (4–6%) dengan usaha setara pace 5K, jog turun', 'kekuatan tungkai & power, benturan rendah.'); },
      function () { return strides(ek, pc); }
    ];
    var late = [
      function () { return qs('Mona fartlek', 4, 0, 2.4, 'Z3–Z5', '7', 'Mona fartlek 20 mnt: 2×90 dtk, 4×60 dtk, 4×30 dtk, 4×15 dtk cepat; float (bukan jog lambat) dengan durasi sama', 'variasi kecepatan tanpa jam rumit.'); },
      function () { return qs('Fartlek 2-1-30', 3 * 3.5 * 0.25 + 1, 0, 2.4, 'Z3–Z5', '7', '3 set: 2 mnt' + pt(pc, 'T') + ', 1 mnt' + pt(pc, '10K') + ', 30 dtk' + pt(pc, '5K') + '; jog 1 mnt antar-rep, 3 mnt antar-set', 'mengenalkan pace cepat secara bertahap.'); },
      function () { var n = clamp(Math.round(wk / 4), 12, 20); return qs(n + '×30/30', n * 0.27, 0, round1(n * 0.13), 'Z5 (I)', '7–8', n + '× (30 dtk' + pt(pc, 'I') + ' / 30 dtk jog)', 'menyentuh VO2max dengan dosis kecil (Billat).'); },
      function () { return qs('Fartlek piramida 1-2-3-2-1', 4.5, 1.5, 2.3, 'Z4–Z5', '7', '1-2-3-2-1 mnt: 1 & 2 mnt' + pt(pc, '10K') + ', 3 mnt' + pt(pc, 'T') + ', float 1 mnt di antaranya', 'variasi ritme naik-turun.'); },
      function () { var n = 6; return qs('6×400 m', 2.4, 2.4, 2.4, 'R / 5K', '8', '6×400 m' + pt(pc, 'R', 3) + ', jog 400 m', 'kecepatan dengan rep sedikit lebih panjang.'); },
      function () { var t = wk >= 45 ? 20 : 15; return qs('Tempo pendek ' + t + ' mnt', t / 4, 0, round1(t / 4.2), 'Z4 (T)', '6', t + ' mnt kontinu' + pt(pc, 'T') + ', tetap terkontrol', 'perkenalan ambang laktat sebelum fase build.'); },
      function () { return hills(ek); }
    ];
    if (ctx.mix) late.push(function () { return kFartlek(wk, pc); });
    // minggu ringan & base awal: hanya format ringan
    return (ctx.weekInPhase < 3 || ctx.cutback ? pick(early, ctx, 5) : pick(late, ctx, 5))();
  }
  function libAerobic(ctx) {
    var pc = ctx.paces, wk = ctx.weekKm;
    return pick([
      function () { var km = round1(clamp(wk * 0.18, 8, 16)), t = round1(km / 3); return { type: 'Q', title: 'Progression run', km: km, hardKm: round1(t * 0.8), zone: 'Z2 → Z4', rpe: '3 → 7', desc: km + ' km dibagi tiga: ' + t + ' km' + pt(pc, 'E', 20) + ', ' + t + ' km' + pt(pc, 'M') + ', ' + t + ' km' + pt(pc, 'T') + '. Tujuan: daya tahan & selesai lebih cepat dari mulai.' }; },
      function () { var km = round1(clamp(wk * 0.16, 7, 14)); return { type: 'Q', title: 'Steady state', km: km, hardKm: round1(km * 0.4), zone: 'Z3 (M+)', rpe: '5', desc: '1,5 km pemanasan lalu ' + round1(km - 2.5) + ' km' + pt(pc, 'M', 15) + ', 1 km pendinginan. Tujuan: aerobik kuat tanpa sekeras tempo.' }; },
      function () { return libBase(Object.assign({}, ctx, { wi: (ctx.wi || 0) + 2 })); }
    ], ctx, 6)();
  }

  /** Long run bervariasi: format bergiliran per minggu, makin spesifik mendekati lomba. */
  function longVariant(km, ctx) {
    var pc = ctx.paces, g = ctx.goal, p = ctx.phase;
    var easy = function () { return { type: 'L', title: 'Long run santai', km: km, hardKm: 0, zone: 'Z2', rpe: '3–4', desc: km + ' km' + pt(pc, 'E', 15) + ' atau lebih pelan. Latih minum & karbohidrat bila >75 mnt.' + (pc ? ' Jangan lebih cepat dari ' + S.fmtPace(pc.E.fast) + '/km.' : '') }; };
    if (ctx.cutback || p === 'taper' || km < 10) return easy();
    var prog = function () { var f = round1(km * 0.25); return { type: 'L', title: 'Long run progresif', km: km, hardKm: round1(f * 0.6), zone: 'Z2 → M', rpe: '3 → 6', desc: km + ' km: ' + round1(km - f) + ' km easy, naik bertahap, ' + f + ' km terakhir' + pt(pc, 'M') + '.' }; };
    var finish = function () { var f = km >= 16 ? 3 : 2; return { type: 'L', title: 'Long run fast finish', km: km, hardKm: f, zone: 'Z2 → HM', rpe: '3 → 7', desc: round1(km - f) + ' km easy lalu ' + f + ' km' + pt(pc, 'HM') + '. Melatih kaki cepat saat lelah, bekal paruh akhir lomba.' }; };
    var surges = function () { return { type: 'L', title: 'Long run + surges', km: km, hardKm: 1.5, zone: 'Z2 + Z4', rpe: '3–4 (surge 7)', desc: km + ' km easy; di paruh kedua sisipkan 6×1 mnt' + pt(pc, '10K') + ' tiap ±10 mnt, kembali easy setelahnya.' }; };
    var mblocks = function () { var b = km >= 24 ? 6 : km >= 18 ? 5 : 4, n = km >= 22 ? 3 : 2; return { type: 'L', title: 'Long run blok M', km: km, hardKm: round1(n * b / 2), zone: 'Z2 + M', rpe: '6', desc: km + ' km: ' + n + '×' + b + ' km' + pt(pc, 'M') + ' di paruh kedua, 1–2 km easy di antaranya. Gel/minum tiap 25 mnt seperti saat lomba.' }; };
    var hmblocks = function () { return { type: 'L', title: 'Long run + blok HM', km: km, hardKm: 6, zone: 'Z2 + HM', rpe: '6–7', desc: km + ' km: setelah 6–8 km easy, 2×3 km' + pt(pc, 'HM') + ' (jog 1 km), sisanya easy.' }; };
    var alt = function () { var a = Math.min(10, Math.floor((km - 6) / 2) * 2); return { type: 'L', title: 'Long run selang-seling', km: km, hardKm: round1(a / 2 * 0.6), zone: 'Z2 / M', rpe: '5–6', desc: '6 km easy lalu ' + a + ' km selang-seling: 1 km' + pt(pc, 'M') + ' / 1 km' + pt(pc, 'M', 30) + ', sisanya easy. Melatih ganti ritme tanpa berhenti.' }; };
    if (p === 'base') return pick([easy, easy, prog, surges], ctx, 7)();
    if (p === 'build') return pick(g === 'marathon' || g === 'half' ? [prog, easy, finish, alt] : [prog, easy, finish, surges], ctx, 7)();
    if (g === 'marathon') return pick([mblocks, easy, prog, mblocks], ctx, 7)();
    if (g === 'half') return pick([hmblocks, prog, easy, finish], ctx, 7)();
    return pick([easy, surges, finish], ctx, 7)();
  }

  /** Pilih sesi kualitas berdasarkan fase, target lomba, dan slot (Q / Q2). */
  function qualitySession(slot, ctx) {
    var p = ctx.phase, g = ctx.goal, wk = ctx.weekKm, pc = ctx.paces, n = ctx.weekInPhase;
    var short = g === '5k' || g === '10k';
    if (ctx.cutback) {
      return slot === 'Q' ? libBase(ctx) : easyRun(round1(Math.max(4, wk * 0.1)), pc);
    }
    if (p === 'base') {
      if (slot === 'Q') return n === 0 ? strides(round1(Math.max(5, wk * 0.13)), pc) : libBase(ctx);
      return n >= 2 ? libAerobic(ctx) : easyRun(round1(Math.max(4, wk * 0.12)), pc);
    }
    if (p === 'build') {
      if (slot === 'Q') return short ? libVo2(ctx) : libThr(ctx);
      if (short) return libThr(ctx);
      return g === 'half' ? pick([libVo2, libAerobic, libVo2], ctx, 8)(ctx) : pick([libAerobic, libVo2, libAerobic], ctx, 8)(ctx);
    }
    if (p === 'peak') {
      if (slot === 'Q') return libSpecific(ctx);
      if (g === '5k') return libSpeed(ctx);
      if (g === '10k') return pick([libThr, libSpeed], ctx, 9)(ctx);
      if (g === 'half') return pick([libThr, libVo2], ctx, 9)(ctx);
      var ml = round1(Math.max(8, Math.min(18, wk * 0.2)));
      return pick([
        function () { return Object.assign(easyRun(ml, pc), { title: 'Medium-long run', desc: ml + ' km aerobik' + paceTxt(pc, 'E') + '. Membangun daya tahan tanpa stres long run.' }); },
        function () { return libThr(ctx); }
      ], ctx, 9)();
    }
    // taper: pertahankan intensitas, kurangi volume (Bosquet 2007)
    var key = g === 'half' ? 'HM' : g === 'marathon' ? 'M' : g === '10k' ? '10K' : '5K';
    if (slot === 'Q') {
      return pick([
        function () { var rk = g === 'marathon' || g === 'half' ? 3 : 4; return qs('Taper ' + rk + '×1 km', rk, rk * 2 * JOG, rk, 'Spesifik lomba', '6–7', rk + '×1 km @ pace lomba' + paceTxt(pc, key) + ', jog 2 mnt', 'tetap tajam, volume turun.'); },
        function () { return qs('Taper 2×2 km', 4, 2 * JOG, 4, 'Spesifik lomba', '6–7', '2×2 km @ pace lomba' + paceTxt(pc, key) + ', jog 2 mnt', 'rasakan ritme lomba sekali lagi.'); },
        function () { return qs('Taper 6×400 m', 2.4, 6 * 0.4, 2.4, 'Z4–Z5', '7', '6×400 m' + pt(pc, '10K', -5) + ', jog 400 m', 'kaki tetap ringan tanpa lelah.'); }
      ], ctx, 10)();
    }
    return strides(round1(Math.max(4, wk * 0.12)), pc);
  }

  // ---------- Gaya Kenya (Iten / kelompok elite Kenya, diadaptasi untuk volume pelari rekreasi) ----------
  // Prinsip: hari easy SANGAT pelan ("pole pole"), 3 hari kunci per minggu (fartlek/track, tempo/progresif,
  // long run progresif), banyak kerja di sekitar pace lomba dengan pemulihan pendek (specific endurance).
  function gk(key, paces) { return paceTxt(paces, key); }
  function kRecovery(km, paces) {
    var pace = paces ? ' @ ' + S.fmtPace(paces.E.slow) + '–' + S.fmtPace(paces.E.slow + 40) + '/km atau lebih pelan' : '';
    return { type: 'E', title: 'Recovery "pole pole"', km: km, hardKm: 0, zone: 'Z1', rpe: '2',
      desc: km + ' km sangat pelan' + pace + '. Gaya Kenya: kilometer pertama nyaris jogging, hari easy benar-benar easy supaya 3 hari kunci bisa dijalani keras.' };
  }
  function kFartlek(wk, paces) {
    var n = Math.max(10, Math.min(25, Math.round(wk / 3)));
    var hard = round1(n * 0.27);
    return { type: 'Q', title: 'Fartlek Kenya ' + n + '×1/1', km: round1(WU + CD + n * 0.45), hardKm: hard, zone: 'Z3–Z4', rpe: '7',
      desc: 'Pemanasan ' + WU + ' km. ' + n + '×1 mnt cepat (±pace 10K' + gk('10K', paces) + ') / 1 mnt jog-tidak-berhenti. Fartlek 1/1 adalah sesi klasik kelompok lari di Iten. Pendinginan ' + CD + ' km.' };
  }
  function kProgression(wk, paces) {
    var km = round1(Math.max(8, Math.min(18, wk * 0.18)));
    var last = round1(km * 0.25);
    return { type: 'Q', title: 'Progression run', km: km, hardKm: round1(last * 0.6), zone: 'Z1 → Z3', rpe: '3 → 7',
      desc: km + ' km mulai sangat pelan, naik bertahap tiap 3–4 km; ' + last + ' km terakhir mendekati threshold' + gk('T', paces) + '. Ciri khas kelompok Kenya: selesai lebih cepat dari mulai.' };
  }
  function kTrack(wk, paces, goal, phase, n) {
    var hard = Math.max(4, Math.min(12, wk * 0.09));
    var key, rep, rec, title;
    if (phase === 'build') {
      key = '10K'; rep = n % 2 ? 2 : 1; rec = rep === 1 ? '1 mnt jog' : '90 dtk jog'; title = 'Track: daya tahan cepat';
    } else if (goal === '5k') { key = '5K'; rep = n % 2 ? 0.4 : 1; rec = rep < 1 ? '200 m jog' : '2 mnt jog'; title = 'Track spesifik 5K';
    } else if (goal === '10k') { key = '10K'; rep = n % 2 ? 1 : 2; rec = '60–90 dtk jog'; title = 'Track spesifik 10K';
    } else if (goal === 'half') { key = 'HM'; rep = n % 2 ? 3 : 2; rec = '400 m float (jog cukup cepat)'; title = 'Specific endurance HM';
    } else { key = 'M'; rep = n % 2 ? 5 : 3; rec = '1 km float sedikit lebih lambat dari M'; title = 'Specific endurance marathon'; hard = Math.max(6, Math.min(16, wk * 0.18)); }
    var reps = Math.max(3, Math.round(hard / rep));
    var work = round1(reps * rep);
    var recKm = rec.indexOf('1 km') === 0 ? (reps - 1) : reps * 0.25;
    return { type: 'Q', title: title, km: round1(WU + CD + work + recKm), hardKm: key === 'M' ? round1(work / 2) : work, zone: 'Spesifik', rpe: key === 'M' ? '6–7' : '7–8',
      desc: 'Pemanasan ' + WU + ' km + strides. ' + reps + '×' + String(rep).replace('.', ',') + ' km @ pace ' + key + gk(key, paces) + ', ' + rec + '. Pemulihan sengaja pendek (gaya Canova): volume besar di sekitar pace lomba. Pendinginan ' + CD + ' km.' };
  }
  function kTempo(wk, paces, goal, phase) {
    var key = goal === 'marathon' && phase === 'peak' ? 'M' : 'HM';
    var km = round1(Math.max(5, Math.min(key === 'M' ? 18 : 12, wk * (key === 'M' ? 0.2 : 0.1))));
    return { type: 'Q', title: 'Tempo', km: round1(WU + CD + km), hardKm: key === 'M' ? round1(km / 2) : km, zone: key === 'M' ? 'M pace' : 'Z3–Z4', rpe: key === 'M' ? '5–6' : '6–7',
      desc: 'Pemanasan ' + WU + ' km. Tempo kontinu ' + km + ' km @ pace ' + key + gk(key, paces) + ', biasanya di jalan tanah bergelombang. Mulai terkontrol, jangan lebih cepat dari target. Pendinginan ' + CD + ' km.' };
  }
  function kLong(km, phase, goal, paces, cutback) {
    if (cutback || phase === 'taper') return Object.assign(longRun(km, phase, goal, paces, 0), { title: 'Long run santai' });
    var fast = round1(km * (phase === 'base' ? 0.15 : phase === 'build' ? 0.2 : 0.3));
    var key = goal === 'marathon' || goal === 'half' ? 'M' : 'HM';
    return { type: 'L', title: 'Long run progresif', km: km, hardKm: round1(fast * (key === 'M' ? 0.5 : 0.8)), zone: 'Z1 → ' + (key === 'M' ? 'M' : 'Z3'), rpe: '3 → 6',
      desc: km + ' km: mulai jauh lebih pelan dari easy, naik bertahap, ' + fast + ' km terakhir @ pace ' + key + gk(key, paces) + '. Long run ala Kenya: kelompok berangkat pelan, finis kencang. Latih minum & gel bila >75 mnt.' };
  }
  function kenyaSession(role, ctx, longKm) {
    var p = ctx.phase, g = ctx.goal, wk = ctx.weekKm, pc = ctx.paces, n = ctx.weekInPhase;
    if (role === 'L') return kLong(longKm, p, g, pc, ctx.cutback);
    if (ctx.cutback || p === 'taper') return qualitySession(role, ctx);
    if (role === 'Q') return p === 'base' ? kFartlek(wk, pc) : kTrack(wk, pc, g, p, ctx.wi);
    // Q2: hari kunci kedua
    if (p === 'base') return n % 2 ? kProgression(wk, pc) : kFartlek(wk * 0.8, pc);
    return p === 'build' && n % 2 ? kProgression(wk, pc) : kTempo(wk, pc, g, p);
  }


  // ---------- Gaya klub (format pelatih: track Selasa, strength Rabu, recovery, easy, long run berstruktur) ----------
  // Struktur & skala Grup A/B/C diambil dari program klub pelari (HM JRF 2026). Grup: lanjut = A, menengah = B, pemula = C.
  var WUC = 'WU: 20 mnt jogging + drills. ';
  var CDC = ' CD: flexibility / stretching 10 mnt.';
  function grp(o) { return o.level === 'advanced' ? 0 : o.level === 'beginner' ? 2 : 1; }
  function m2(x) { return x >= 1000 ? String(Math.round(x / 100) / 10).replace('.', ',') + ' km' : x + ' m'; }
  function rpKey(goal) { return goal === 'half' ? 'HM' : goal === 'marathon' ? 'M' : goal === '10k' ? '10K' : '5K'; }
  function clubQ(title, workM, recKm, hardKm, zone, rpe, main) {
    return { type: 'Q', title: title, km: round1(2.5 + workM / 1000 + recKm + 1.5), hardKm: round1(hardKm), zone: zone, rpe: rpe,
      desc: WUC + main + '. Target HR zona 4, respon tubuh hampir ngos-ngosan.' + CDC };
  }
  // Track session per fase. Tiap baris: [A, B, C] dalam meter.
  function clubTrack(ctx, o) {
    var pc = ctx.paces, G = grp(o), rp = rpKey(o.goal), p = ctx.phase;
    var T = function (k) { return pt(pc, k || 'T'); };
    var build = [
      function () { var r = [3200, 3000, 2400][G]; return clubQ('Track 2×' + m2(r) + ' + 1 mnt all-out', 2 * r + 300, 2 * 2 * JOG, 2 * r / 1000 + 0.3, 'Z4 + Z5', '7 → 9', '2×' + m2(r) + T() + ' (tempo), istirahat 2 mnt, lalu 1 mnt all-out'); },
      function () { var r = [3000, 2400, 2000][G]; return clubQ('Track 3×' + m2(r) + ' + 1 mnt all-out', 3 * r + 300, 3 * 2 * JOG, 3 * r / 1000 + 0.3, 'Z4 + Z5', '7 → 9', '3×' + m2(r) + T() + ' (tempo), istirahat 2 mnt, lalu 1 mnt all-out'); },
      function () { var a = [5000, 4000, 4000][G], b = [3000, 2000, 2000][G], c = 2000; return clubQ('Track ' + m2(a) + ' + ' + m2(b) + ' + ' + m2(c), a + b + c, 2 * 3 * JOG, (a + b + c) / 1000, 'Z4 → Z5', '7 → 8', m2(a) + T() + ' (tempo), lalu ' + m2(b) + ' + ' + m2(c) + T('10K') + ' (ext interval), istirahat 3 mnt'); },
      function () { var r = [4000, 3200, 3000][G], t = [1200, 1000, 1000][G]; return clubQ('Track 2×' + m2(r) + ' + ' + m2(t), 2 * r + t, 2 * 3 * JOG, (2 * r + t) / 1000, 'Z4 → Z5', '7 → 8', '2×' + m2(r) + T() + ' (tempo) + ' + m2(t) + T('10K') + ' (ext interval), istirahat 3 mnt'); },
      function () { var r = [4000, 3200, 3000][G], t = [2000, 1200, 1200][G]; return clubQ('Track 2×' + m2(r) + ' + ' + m2(t), 2 * r + t, 2 * 3 * JOG, (2 * r + t) / 1000, 'Z4 → Z5', '7 → 8', '2×' + m2(r) + T() + ' (tempo) + ' + m2(t) + T('10K') + ' (ext interval), istirahat 3 mnt'); }
    ];
    var peak = [
      function () { var r = [7000, 6000, 5000][G]; return clubQ('Track tempo ' + m2(r), r, 0, r / 1000, 'Z4 (T)', '7', m2(r) + ' kontinu' + T() + ' (tempo), split rata'); },
      function () { var r = [4000, 3000, 2500][G]; return clubQ('Track 2×' + m2(r) + ' tempo', 2 * r, 3 * JOG, 2 * r / 1000, 'Z4 (T)', '7', '2×' + m2(r) + T() + ' (tempo), istirahat 3 mnt'); },
      function () { var r = [3000, 2400, 2000][G]; return clubQ('Track 3×' + m2(r) + ' @race pace', 3 * r, 2 * 2 * JOG, 3 * r / 1000, 'Spesifik lomba', '7–8', '3×' + m2(r) + T(rp) + ' (race pace), istirahat 2 mnt'); }
    ];
    var taper = [
      function () { var r = [1600, 1200, 1200][G]; return clubQ('Track 3×' + m2(r) + ' + strides', 3 * r + 400, 2 * 3 * JOG, 3 * r / 1000, 'Z4', '7', '3×' + m2(r) + T() + ' (tempo), istirahat 3 mnt, lalu 4×100 m stride'); },
      function () { var r = [1600, 1200, 1200][G]; return clubQ('Track 3×' + m2(r) + ' race pace', 3 * r + 400, 2 * 3 * JOG, 3 * r / 1000, 'Spesifik lomba', '7', '3×' + m2(r) + T(rp) + ' (race pace), istirahat 3 mnt, lalu 4×100 m stride'); },
      function () { var r = [1000, 800, 800][G]; return clubQ('Track 4×' + m2(r) + ' race pace', 4 * r + 200, 3 * 3 * JOG, 4 * r / 1000, 'Spesifik lomba', '7', '4×' + m2(r) + T(rp) + ' (race pace), istirahat 3 mnt, lalu 2×100 m stride'); }
    ];
    if (ctx.cutback) return Object.assign(strides(round1(Math.max(5, ctx.weekKm * 0.12)), pc), { desc: WUC + 'Easy ' + round1(Math.max(5, ctx.weekKm * 0.12)) + ' km' + paceTxt(pc, 'E') + ' + 6×100 m stride. Minggu ringan.' + CDC });
    // program pendek (≤12 minggu) langsung masuk format build seperti program klub
    if (p === 'base' && o.weeks > 12) return libBase(ctx);
    if (p === 'build' || p === 'base') return pick(build, ctx, 0)();
    if (p === 'peak') return pick(peak, ctx, 0)();
    return taper[Math.min(taper.length - 1, ctx.weekInPhase + (ctx.isRaceWeek ? 2 : 0))]();
  }
  // Long run berstruktur (easy + blok tempo / 1 km tempo / 2 km all-out). "Tempo" di long run = pace M.
  function clubLong(km, ctx, o) {
    var pc = ctx.paces, p = ctx.phase, rp = rpKey(o.goal);
    var L = function (title, hard, zone, rpe, body) { return { type: 'L', title: title, km: km, hardKm: round1(hard), zone: zone, rpe: rpe, desc: WUC + body + ' Target HR zona 2–3, respon tubuh nyaman.' + CDC }; };
    var easyLR = function (t) { return L(t || 'Long run santai', 0, 'Z2', '3–4', km + ' km easy' + paceTxt(pc, 'E') + '. Latih minum & gel bila >75 mnt.'); };
    if (ctx.cutback || km < 10) return easyLR();
    var reps = function () { var n = clamp(Math.round(km * 0.33), 5, 8), pre = Math.max(2, Math.round(km - 2 * n)); return L('Long run ' + km + ' km: ' + n + '×1 km tempo', n, 'Z2 + Z4', '4 → 7', pre + ' km easy, lalu ' + n + '×1 km' + pt(pc, 'T') + ' (tempo) dengan rest 1 km easy, selesai easy.'); };
    var tempoEnd = function () { var t = clamp(Math.round(km * 0.27), 4, 8); return L('Long run ' + km + ' km: ' + t + ' km tempo', t * 0.6, 'Z2 → M', '4 → 6', round1(km - t) + ' km easy lalu ' + t + ' km' + pt(pc, 'M') + ' (tempo).'); };
    var maxLR = function () { return easyLR('MAX long run ' + km + ' km'); };
    var block = function () { var t = clamp(Math.round(km * 0.45), 6, 10); return L('Long run ' + km + ' km: ' + t + ' km tempo', t * 0.6, 'Z2 + M', '4 → 6', round1(km - t - 2) + ' km easy + ' + t + ' km' + pt(pc, 'M') + ' (tempo) + 2 km easy.'); };
    var blockEnd = function () { var t = clamp(Math.round(km * 0.38), 6, 8); return L('Long run ' + km + ' km: ' + t + ' km tempo', t * 0.6, 'Z2 + M', '4 → 6', round1(km - t) + ' km easy + ' + t + ' km' + pt(pc, 'M') + ' (tempo).'); };
    var allOut = function (race) { var t = 6; return L('Long run ' + km + ' km: ' + t + ' km ' + (race ? 'race pace' : 'tempo') + ' + 2 km all-out', (race ? t : t * 0.6) + 2, 'Z2 → Z5', '4 → 9', round1(km - t - 2) + ' km easy + ' + t + ' km' + pt(pc, race ? rp : 'M') + ' (' + (race ? 'race pace' : 'tempo') + ') + 2 km all-out.'); };
    if (p === 'base' && o.weeks > 12) return pick([easyLR, reps, easyLR, tempoEnd], ctx, 7)();
    if (p === 'build' || p === 'base') return pick([reps, reps, tempoEnd, reps, maxLR], ctx, 0)();
    if (p === 'peak') return pick([block, blockEnd], ctx, 0)();
    return ctx.weekInPhase === 0 ? allOut(false) : allOut(true);
  }
  function clubRecovery(km, paces) {
    return { type: 'E', title: 'Recovery run', km: km, hardKm: 0, zone: 'Z2', rpe: '2', desc: WUC + km + ' km recovery' + (paces ? ' @ ' + S.fmtPace(paces.E.slow) + '/km atau lebih pelan' : '') + '. Target HR zona 2–3, respon tubuh nyaman.' + CDC };
  }
  function clubEasy(km, paces) {
    return { type: 'E', title: 'Easy run', km: km, hardKm: 0, zone: 'Z2', rpe: '2–3', desc: WUC + km + ' km easy' + paceTxt(paces, 'E') + '. Target HR zona 2–3, respon tubuh nyaman.' + CDC };
  }
  var STRENGTH = { type: 'R', strength: true, title: 'Strength & teknik', km: 0, hardKm: 0, zone: null, rpe: null,
    desc: 'Tanpa lari, 40–50 mnt. Drills teknik (A-skip, B-skip, high knee, butt kick, bounding ringan), kekuatan (squat, split squat, deadlift/hip hinge, calf raise, step-up), dan core (plank, side plank, dead bug). 2–3 set, berat tapi tidak sampai gagal. Latihan kekuatan memperbaiki running economy dan ketahanan jaringan.' };


  // ---------- Program campuran (default aplikasi) ----------
  // Tanpa memilih gaya: tiap minggu sesi diambil bergiliran dari tiga sumber — pustaka standar
  // (Daniels/Seiler), format klub (track tempo + long run berstruktur), dan sesi ala Kenya —
  // sesuai fase, dengan batas intensitas ≤25% dan satu hari strength & teknik.
  function mixQ(ctx, o) {
    var p = ctx.phase;
    // minggu ringan: rotasi terpisah supaya tidak selalu sesi yang sama
    if (ctx.cutback) return libBase(Object.assign({}, ctx, { wi: Math.floor((ctx.wi || 0) / 4) }));
    if (p === 'taper') return pick([function () { return qualitySession('Q', ctx); }, function () { return clubTrack(ctx, o); }], ctx, 11)();
    var kt = function (c) { return kTrack(c.weekKm, c.paces, c.goal, p, c.wi); };
    var pools = p === 'base' ? (o.weeks > 12 ? [libBase] : [libBase, function (c) { return clubTrack(c, o); }])
      : p === 'build' ? [function (c) { return clubTrack(c, o); }, libThr, libVo2, kt]
      : [libSpecific, function (c) { return clubTrack(c, o); }, kt];
    return pools[(ctx.wi || 0) % pools.length](ctx);
  }
  function mixQ2(ctx, o) {
    var p = ctx.phase, pc = ctx.paces;
    if (ctx.cutback || p === 'taper') return qualitySession('Q2', ctx);
    if (p === 'base') {
      if (ctx.weekInPhase < 1) return easyRun(round1(Math.max(4, ctx.weekKm * 0.12)), pc);
      var aer = function (k) { return function (c) { return libAerobic(Object.assign({}, c, { wi: k - 6 + 3 * 100 })); }; };
      return pick([
        aer(0),                                                                          // progression run
        function (c) { return libBase(Object.assign({}, c, { wi: (c.wi || 0) + 3 })); }, // format kecepatan lain
        aer(1)                                                                           // steady state
      ], ctx, 12)(ctx);
    }
    var pools = p === 'build'
      ? [function (c) { return qualitySession('Q2', c); }, function (c) { return kProgression(c.weekKm, pc); }, function (c) { return kTempo(c.weekKm, pc, c.goal, 'build'); }, libAerobic]
      : [function (c) { return qualitySession('Q2', c); }, function (c) { return kTempo(c.weekKm, pc, c.goal, 'peak'); }];
    return pools[((ctx.wi || 0) + 1) % pools.length](ctx);
  }
  function mixLong(km, ctx, o) {
    if (ctx.cutback || ctx.phase === 'taper') return longVariant(km, ctx);
    var pools = [
      function () { return longVariant(km, ctx); },
      function () { return clubLong(km, ctx, o); },
      function () { return kLong(km, ctx.phase, ctx.goal, ctx.paces, false); }
    ];
    return pools[((ctx.wi || 0) + 2) % pools.length]();
  }


  // ---------- Unsur kecepatan mingguan ----------
  // Setiap minggu wajib ada lari cepat pendek (strides, sprint, rep 100–400 m, 30/30, all-out):
  // menjaga ekonomi, rekrutmen otot cepat, dan form saat lelah. Pemanasan "+ 4 strides" tidak dihitung.
  var SPEED_RE = /strides|stride|sprint|×(100|150|200|300|400) ?m|30\/30|all-out|mona|2-1-30/i;
  function hasSpeed(d) { return d.km > 0 && SPEED_RE.test(((d.title || '') + ' ' + (d.desc || '')).replace(/Pemanasan[^.]*strides\./g, '')); }
  function speedAddon(km, paces, i) {
    var v = i % 4;
    if (v === 3) return { type: 'E', title: 'Easy + 6×150 m', km: km, hardKm: 0.5, zone: 'Z2 + R', rpe: '2–3 (rep 8)',
      desc: round1(Math.max(3, km - 1.5)) + ' km easy' + paceTxt(paces, 'E') + ', lalu 6×150 m cepat (±pace 1500 m), jalan/jog 150 m. Unsur kecepatan minggu ini.' };
    if (v === 0) return strides(km, paces);
    if (v === 1) return { type: 'E', title: 'Easy + 8×200 m', km: km, hardKm: 0.8, zone: 'Z2 + R', rpe: '2–3 (rep 7–8)',
      desc: round1(Math.max(3, km - 2)) + ' km easy' + paceTxt(paces, 'E') + ', lalu 8×200 m' + paceTxt(paces, 'R') + ', jog 200 m. Unsur kecepatan minggu ini: cepat tapi rileks.' };
    return { type: 'E', title: 'Easy + sprint tanjakan', km: km, hardKm: 0.3, zone: 'Z2 + neuromuskular', rpe: '2–3 (sprint 8–9)',
      desc: km + ' km easy' + paceTxt(paces, 'E') + ', di akhir 6×10 dtk sprint tanjakan, jalan turun pulih penuh. Unsur kecepatan minggu ini.' };
  }
  function ensureSpeed(days, paces, i) {
    if (days.some(hasSpeed)) return;
    var hardDow = days.filter(function (d) { return d.type === 'Q' || d.type === 'L' || d.type === 'RACE'; }).map(function (d) { return d.dow; });
    var raceDow = (days.find(function (d) { return d.type === 'RACE'; }) || {}).dow;
    var score = function (d) {
      return (hardDow.indexOf(d.dow - 1) >= 0 ? 2 : 0) + (hardDow.indexOf(d.dow + 1) >= 0 ? 1 : 0) + (/Recovery/.test(d.title) ? 3 : 0);
    };
    var cands = days.filter(function (d) { return d.type === 'E' && d.km > 0 && (raceDow === undefined || d.dow < raceDow); })
      .sort(function (a, b) { return score(a) - score(b) || b.km - a.km; });
    if (cands.length) {
      var e = cands[0], add = speedAddon(e.km, paces, i);
      var tot = days.reduce(function (a, d) { return a + d.km; }, 0), hk = days.reduce(function (a, d) { return a + (d.type === 'RACE' ? 0 : d.hardKm || 0); }, 0);
      days[e.dow] = Object.assign({ dow: e.dow }, tot > 0 && (hk + add.hardKm) / tot <= 0.25 ? add : strides(e.km, paces));
      return;
    }
    var t = days.find(function (d) { return d.type === 'Q'; }) || days.find(function (d) { return d.type === 'L'; });
    if (t) t.desc += ' Tutup dengan 6×100 m strides setelah pendinginan (unsur kecepatan minggu ini).';
  }

  /** Susun 7 hari untuk satu minggu. v: { km, cutback, taper }. */
  function buildWeek(o, i, v, phase, weekInPhase, isRaceWeek) {
    var goal = GOALS[o.goal];
    var paces = o.vdot ? S.trainingPaces(o.vdot) : null;
    var runDays = o.runDays && o.runDays.length >= 3 ? o.runDays : defaultRunDays(o.days, o.longDay);
    var roles = dayRoles(runDays, o.longDay);
    var longDow = Number(Object.keys(roles).find(function (k) { return roles[k] === 'L'; }));
    var nDays = runDays.length;
    var weekKm = round1(v.km);
    var ctx = { phase: phase, goal: o.goal, weekKm: weekKm, paces: paces, weekInPhase: weekInPhase, cutback: v.cutback, wi: i, isRaceWeek: isRaceWeek, mix: o.style === 'mix' };
    var club = o.style === 'club';
    var mix = o.style === 'mix';
    var days = [];
    for (var d = 0; d < 7; d++) days.push({ dow: d, type: 'R', title: 'Istirahat', desc: 'Istirahat total atau mobilitas/jalan ringan. Adaptasi terjadi saat pemulihan.', km: 0, hardKm: 0 });

    // HM & marathon butuh long run relatif lebih panjang (tetap dibatasi longCap & ~42% volume)
    var frac = Math.min(0.42, LONG_FRAC[nDays] + (o.goal === 'marathon' ? 0.1 : o.goal === 'half' ? 0.04 : 0));
    var longKm = round1(Math.min(goal.longCap, weekKm * frac));
    if (phase === 'taper') longKm = round1(Math.min(longKm, weekKm * 0.3));
    var slots = Object.keys(roles).map(Number);
    var used = 0;
    var assigned = {};
    slots.forEach(function (dow) {
      var role = roles[dow];
      var sess;
      var kenya = o.style === 'kenya';
      if (mix) {
        if (role === 'L') sess = mixLong(longKm, ctx, o);
        else if (role === 'Q') sess = mixQ(ctx, o);
        else if (role === 'Q2') sess = mixQ2(ctx, o);
        else return;
        assigned[dow] = sess; used += sess.km; return;
      }
      if (club) {
        // gaya klub: satu track session (Q), hari kunci kedua jadi recovery run, long run berstruktur
        if (role === 'L') sess = clubLong(longKm, ctx, o);
        else if (role === 'Q') sess = clubTrack(ctx, o);
        else if (role === 'Q2') sess = clubRecovery(round1(clamp(weekKm * 0.11, 4, 8)), paces);
        else return;
        assigned[dow] = sess; used += sess.km; return;
      }
      if (role === 'L') sess = kenya ? kenyaSession('L', ctx, longKm) : longVariant(longKm, ctx);
      else if (role === 'Q' || role === 'Q2') sess = kenya ? kenyaSession(role, ctx) : qualitySession(role, ctx);
      else return;
      // sesi kualitas pada program 3 hari: hanya satu, bergantian T / I saat build-peak
      if (nDays === 3 && role === 'Q' && (phase === 'build' || phase === 'peak') && weekInPhase % 2 === 1 && !v.cutback) {
        sess = o.style === 'kenya' ? kenyaSession('Q2', ctx) : qualitySession('Q2', ctx);
      }
      assigned[dow] = sess;
      used += sess.km;
    });
    var easySlots = slots.filter(function (d) { return roles[d] === 'E'; });
    var remaining = Math.max(0, weekKm - used);
    easySlots.forEach(function (d, k) {
      // easy run tidak boleh menyaingi long run; lebih baik volume sedikit di bawah target
      var km = round1(Math.max(3, Math.min(remaining / easySlots.length, Math.max(longKm * 0.7, 5))));
      if (o.style === 'kenya') {
        assigned[d] = k === 0 && easySlots.length >= 2 && phase !== 'taper' ? strides(km, paces) : kRecovery(km, paces);
        if (o.level === 'advanced' && km >= 12) assigned[d].desc += ' Opsional gaya Kenya: pecah jadi 2 lari (pagi ' + round1(km * 0.6) + ' km + sore ' + round1(km * 0.4) + ' km).';
      } else if (club) assigned[d] = clubEasy(round1(Math.min(km, Math.max(8, longKm * 0.55))), paces);
      else if (mix) {
        // sehari setelah sesi kunci: recovery sangat pelan; satu easy lain diberi strides
        var qd = slots.find(function (x) { return roles[x] === 'Q'; });
        assigned[d] = d === (qd + 1) % 7 ? kRecovery(km, paces) : (k === easySlots.length - 1 && easySlots.length >= 2 && phase !== 'taper' && i % 2 === 0 ? Object.assign(easyRun(km, paces), { speedSlot: true }) : easyRun(km, paces));
      }
      else assigned[d] = (phase === 'base' && k === 0 && easySlots.length >= 2) ? strides(km, paces) : easyRun(km, paces);
    });

    if (mix) {
      var qa = slots.find(function (d) { return roles[d] === 'Q'; }), qb = slots.find(function (d) { return roles[d] === 'Q2'; });
      var fam = function (t) { return /tempo/i.test(t) ? 'tempo' : /fartlek|30\/30/i.test(t) ? 'fartlek' : /progression/i.test(t) ? 'prog' : /tanjakan|hill/i.test(t) ? 'hill' : /×(100|200|300|400) m|strides|speed/i.test(t) ? 'speed' : t; };
      if (qa !== undefined && qb !== undefined && fam(assigned[qa].title) === fam(assigned[qb].title)) {
        assigned[qb] = fam(assigned[qa].title) === 'prog' ? libAerobic(Object.assign({}, ctx, { wi: (ctx.wi || 0) + 1 })) : kProgression(weekKm, paces);
        if (fam(assigned[qb].title) === fam(assigned[qa].title)) assigned[qb] = strides(round1(Math.min(longKm, Math.max(5, assigned[qb].km))), paces);
      }
    }
    // Gaya klub: porsi keras ≤32% (2 hari kunci + recovery); bila lewat, long run jadi santai.
    if (club && !isRaceWeek) {
      var share = function () { var t = 0, h = 0; Object.keys(assigned).forEach(function (k) { t += assigned[k].km; h += assigned[k].hardKm; }); return t > 0 ? h / t : 0; };
      var ldc = slots.find(function (d) { return roles[d] === 'L'; });
      if (ldc !== undefined && share() > 0.32 && assigned[ldc].hardKm > 0) assigned[ldc] = clubLong(longKm, Object.assign({}, ctx, { cutback: true }), o);
    }

    // Gaya standar: jaga porsi keras ≤25% volume; bila lewat, hari kunci kedua jadi easy + strides.
    if (o.style !== 'kenya' && !club && !isRaceWeek) {
      var hardShare = function () { var t = 0, h = 0; Object.keys(assigned).forEach(function (k) { t += assigned[k].km; h += assigned[k].hardKm; }); return t > 0 ? h / t : 0; };
      var q2s = slots.find(function (d) { return roles[d] === 'Q2'; });
      if (q2s !== undefined && hardShare() > 0.25 && assigned[q2s].type === 'Q') assigned[q2s] = strides(round1(Math.min(longKm, Math.max(5, assigned[q2s].km * 0.8))), paces);
      var ld = slots.find(function (d) { return roles[d] === 'L'; });
      if (ld !== undefined && hardShare() > 0.25 && assigned[ld].hardKm > 0) assigned[ld] = longVariant(longKm, Object.assign({}, ctx, { cutback: true }));
    }
    // Gaya Kenya punya 3 hari kunci; pada volume kecil porsi keras bisa melewati ~25%.
    // Turunkan hari kunci kedua bertahap: tempo/fartlek → progression → easy + strides.
    if (o.style === 'kenya' && !isRaceWeek) {
      var hardOf = function () { var t = 0, h = 0; Object.keys(assigned).forEach(function (k) { t += assigned[k].km; h += assigned[k].hardKm; }); return t > 0 ? h / t : 0; };
      var q2 = slots.find(function (d) { return roles[d] === 'Q2'; });
      if (q2 !== undefined && hardOf() > 0.25 && assigned[q2].title !== 'Progression run') assigned[q2] = kProgression(weekKm, paces);
      if (q2 !== undefined && hardOf() > 0.25) assigned[q2] = strides(assigned[q2].km, paces);
    }

    // tambahan kecepatan di easy run, dipasang setelah batas intensitas; strides bila sudah mepet 25%
    Object.keys(assigned).forEach(function (dow) {
      if (!assigned[dow].speedSlot) return;
      var t = 0, h = 0; Object.keys(assigned).forEach(function (k) { t += assigned[k].km; h += assigned[k].hardKm; });
      var add = speedAddon(assigned[dow].km, paces, Math.floor(i / 2));
      assigned[dow] = t > 0 && (h + add.hardKm) / t <= 0.25 ? add : strides(assigned[dow].km, paces);
    });
    Object.keys(assigned).forEach(function (dow) {
      days[dow] = Object.assign({ dow: Number(dow) }, assigned[dow]);
    });
    // Gaya klub: satu hari strength & teknik di hari tanpa lari (bukan sehari sebelum long run),
    // diutamakan sehari setelah track. Bila hari kosong <2, digabung sebagai catatan di recovery run.
    if (club || mix) {
      var restDays = days.filter(function (x) { return x.type === 'R'; }).map(function (x) { return x.dow; });
      var qDow = slots.find(function (d) { return roles[d] === 'Q'; });
      var cand = restDays.filter(function (d) { return d !== longDow - 1 && d !== (longDow + 1) % 7; });
      if (restDays.length >= 2 && cand.length) {
        var sd = cand.indexOf(qDow + 1) >= 0 ? qDow + 1 : cand.sort(function (a, b) { return Math.abs(a - (qDow + 1)) - Math.abs(b - (qDow + 1)); })[0];
        days[sd] = Object.assign({ dow: sd }, STRENGTH);
      } else {
        var rd = club ? slots.find(function (d) { return roles[d] === 'Q2'; })
          : (days.find(function (x) { return /Recovery/.test(x.title || ''); }) || days.find(function (x) { return x.type === 'E'; }) || {}).dow;
        if (rd !== undefined) days[rd].desc += ' Setelahnya 20 mnt drills & kekuatan (squat, lunge, calf raise, core).';
      }
    }

    if (isRaceWeek) {
      // hari lomba: sesuai tanggal lomba bila diketahui, kalau tidak di hari long run
      var raceDow = o.raceDate ? (new Date(o.raceDate + 'T12:00:00').getDay() + 6) % 7 : longDow;
      if (raceDow !== longDow) {
        // long run minggu ini dipindah ke easy pendek; lomba menggantikan sesi di hari lomba
        var lr = longDow;
        if (days[lr].type === 'L') days[lr] = Object.assign({ dow: lr }, easyRun(round1(Math.max(3, days[lr].km * 0.4)), paces));
      }
      days[raceDow] = { dow: raceDow, type: 'RACE', title: 'HARI LOMBA ' + goal.label, km: Math.round(goal.m / 100) / 10, hardKm: goal.m / 1000,
        desc: 'Pemanasan 10–15 mnt (lebih singkat untuk HM/M). Mulai sedikit konservatif, target even/negative split' + (paces ? ' sekitar ' + S.fmtPace(paces[o.goal === 'half' ? 'HM' : o.goal === 'marathon' ? 'M' : o.goal === '10k' ? '10K' : '5K'].pace) + '/km' : '') + '.' };
      if (raceDow >= 2) days[raceDow - 2] = Object.assign({ dow: raceDow - 2 }, strides(4, paces), { title: 'Shakeout + strides' });
      if (raceDow >= 1) days[raceDow - 1] = { dow: raceDow - 1, type: 'R', title: 'Istirahat / jog 15 mnt', desc: 'Karbohidrat cukup, tidur awal, siapkan perlengkapan.', km: 0, hardKm: 0 };
      days.forEach(function (dd) {
        var gap = raceDow - dd.dow;
        // tidak ada sesi kualitas 3 hari sebelum lomba
        if (dd.type === 'Q' && gap > 0 && gap < 4) Object.assign(dd, easyRun(round1(Math.max(3, dd.km * 0.6)), paces));
        // setelah lomba: pemulihan
        if (gap < 0) Object.assign(dd, { type: 'R', title: 'Pemulihan pasca-lomba', desc: 'Istirahat atau jalan santai. Kembali lari easy setelah nyeri otot reda.', km: 0, hardKm: 0, zone: null, rpe: null });
      });
    }

    // volume kecil (mis. setelah penyesuaian turun): sesi minimum bisa melebihi target jauh.
    // Hapus easy run terpendek (bukan kualitas/long) selama total >120% target, minimal 3 hari lari.
    var sumKm = function () { return days.reduce(function (a, d) { return a + d.km; }, 0); };
    while (!isRaceWeek && sumKm() > weekKm * 1.2) {
      var runs = days.filter(function (d) { return d.km > 0; });
      var easies = runs.filter(function (d) { return d.type === 'E'; }).sort(function (x, y) { return x.km - y.km; });
      if (runs.length <= 3 || !easies.length) break;
      var drop = easies[0];
      days[drop.dow] = { dow: drop.dow, type: 'R', title: 'Istirahat', desc: 'Hari lari diganti istirahat karena volume minggu ini diturunkan.', km: 0, hardKm: 0 };
    }

    ensureSpeed(days, paces, i);

    var total = sumKm();
    var hard = days.reduce(function (a, d) { return a + (d.type === 'RACE' ? 0 : d.hardKm); }, 0);
    var start = o.startDate ? S.addDays(o.startDate, i * 7) : null;
    return {
      index: i + 1,
      phase: phase,
      weekInPhase: weekInPhase,
      cutback: v.cutback,
      targetKm: weekKm,
      totalKm: round1(total),
      hardPct: total > 0 ? Math.round(hard / total * 100) : 0,
      start: start ? S.dayKey(start) : null,
      days: days.map(function (d) { return Object.assign({ date: start ? S.dayKey(S.addDays(start, d.dow)) : null }, d); })
    };
  }

  /**
   * Buat rencana.
   * opts: { goal, weeks, currentKm, days (3–6), level, vdot, longDay (0=Sen..6=Min), startDate (Senin minggu 1), raceDate }
   */
  function generatePlan(opts) {
    var o = Object.assign({ goal: '10k', weeks: 12, currentKm: 20, days: 4, level: 'beginner', vdot: null, longDay: 6 }, opts);
    o.weeks = Math.max(2, Math.min(24, Math.round(o.weeks)));
    if (o.runDays && o.runDays.length) {
      // hari lari pilihan pelari menentukan jumlah hari; long run harus salah satunya
      o.runDays = o.runDays.map(Number).filter(function (d, i, a) { return d >= 0 && d <= 6 && a.indexOf(d) === i; }).sort(function (a, b) { return a - b; }).slice(0, 6);
      if (o.runDays.length < 3) o.runDays = null;
    }
    if (o.runDays) {
      o.days = o.runDays.length;
      if (o.runDays.indexOf(o.longDay) < 0) o.longDay = o.runDays[o.runDays.length - 1];
    }
    o.days = Math.max(3, Math.min(6, Math.round(o.days)));
    var curve = volumeCurve(o);
    var phaseCount = {};
    var weeks = curve.vols.map(function (v, i) {
      var phase = v.taper ? 'taper' : phaseOf(i, curve.nTrain);
      phaseCount[phase] = phaseCount[phase] || 0;
      return buildWeek(o, i, v, phase, phaseCount[phase]++, i === curve.vols.length - 1);
    });
    return {
      createdAt: new Date().toISOString(),
      genVersion: GEN_VERSION,
      opts: o,
      peakKm: round1(curve.peakKm),
      weeks: weeks,
      reviews: {},
      adaptations: []
    };
  }

  /**
   * Rencana adaptif: susun ulang minggu ke-`fromIdx` (0-based) dan seterusnya.
   * Minggu yang sudah lewat tidak disentuh. Fase & minggu ringan dipertahankan;
   * volume dihitung ulang dari `startKm` (volume minggu `fromIdx`) dengan progresi ≤10%/minggu
   * menuju puncak semula, lalu taper proporsional dari puncak baru.
   * changes: { startKm?, vdot? }
   */
  function adaptPlan(plan, fromIdx, changes) {
    var o = Object.assign({}, plan.opts);
    if (changes.vdot) o.vdot = changes.vdot;
    if (changes.style) o.style = changes.style;
    if (changes.runDays) {
      o.runDays = changes.runDays.slice().sort(function (a, b) { return a - b; });
      o.days = o.runDays.length;
      o.longDay = changes.longDay !== undefined && o.runDays.indexOf(changes.longDay) >= 0 ? changes.longDay
        : o.runDays.indexOf(o.longDay) >= 0 ? o.longDay : o.runDays[o.runDays.length - 1];
    }
    if (o.startDate && !(o.startDate instanceof Date)) o.startDate = new Date(o.startDate + 'T12:00:00');
    var goal = GOALS[o.goal];
    var target = Math.max(Math.max(10, o.currentKm), goal.peak[o.level]);
    var weeks = plan.weeks.slice(0, fromIdx);
    var rest = plan.weeks.slice(fromIdx);
    var taperIdx = rest.map(function (w) { return w.phase; }).indexOf('taper');
    var running = changes.startKm !== undefined ? changes.startKm : (rest[0] ? rest[0].targetKm : 0);
    var first = true;
    var lastBuild = fromIdx > 0 ? plan.weeks[fromIdx - 1].targetKm : running;
    var taperN = rest.filter(function (w) { return w.phase === 'taper'; }).length;
    var factors = TAPER_FACTORS[Math.min(3, Math.max(1, plan.weeks.filter(function (w) { return w.phase === 'taper'; }).length))];
    var taperOffset = factors.length - taperN; // taper yang sudah berjalan sebagian
    var peak = null;

    rest.forEach(function (w, k) {
      var i = fromIdx + k;
      var v;
      if (w.phase === 'taper') {
        if (peak === null) {
          // puncak = minggu non-taper terakhir (yang sudah lewat atau baru disusun)
          var prev = weeks.slice().reverse().find(function (x) { return x.phase !== 'taper' && !x.cutback; });
          peak = prev ? prev.targetKm : running;
          if (first && changes.startKm !== undefined) peak = Math.min(peak, changes.startKm / factors[taperOffset]);
        }
        v = { km: peak * factors[taperOffset + (k - taperIdx)], cutback: false, taper: true };
      } else if (w.cutback) {
        v = { km: (first ? running : lastBuild) * (first ? 1 : 0.8), cutback: true };
      } else {
        if (!first) running = Math.min(target, lastBuild * 1.1);
        lastBuild = running;
        v = { km: running, cutback: false };
      }
      if (!w.cutback && w.phase !== 'taper') lastBuild = v.km;
      first = false;
      weeks.push(buildWeek(o, i, v, w.phase, w.weekInPhase || 0, i === plan.weeks.length - 1));
    });

    var o2 = Object.assign({}, plan.opts, { vdot: o.vdot, runDays: o.runDays || plan.opts.runDays, days: o.days, longDay: o.longDay, style: o.style });
    var peakKm = Math.max.apply(null, weeks.map(function (w) { return w.phase === 'taper' ? 0 : w.targetKm; }));
    return Object.assign({}, plan, { opts: o2, weeks: weeks, peakKm: round1(peakKm), genVersion: GEN_VERSION });
  }

  /** Hari lari yang dipakai rencana (pilihan pelari atau pola bawaan). */
  function planRunDays(opts) {
    return opts.runDays && opts.runDays.length >= 3 ? opts.runDays.slice().sort(function (a, b) { return a - b; }) : defaultRunDays(opts.days, opts.longDay);
  }

  /**
   * Hari yang benar-benar dipakai lari dalam satu minggu (dari log), untuk diadopsi minggu berikutnya.
   * - Lari < 3 hari: tidak cukup sebagai pola (minggu sakit/sibuk) → null.
   * - Lari 7 hari: buang hari dengan lari terpendek; minimal 1 hari istirahat tetap dijaga.
   * - Hari long run = hari lari terpanjang (atau yang ditandai long run).
   */
  function actualRunDays(week, logs) {
    var a = week.days[0].date, b = week.days[6].date;
    var perDay = {};
    (logs || []).forEach(function (l) {
      if (l.date < a || l.date > b || l.type === 'X' || !(Number(l.km) > 0)) return;
      var dow = (new Date(l.date + 'T12:00:00').getDay() + 6) % 7;
      var e = perDay[dow] = perDay[dow] || { km: 0, long: false };
      e.km += Number(l.km);
      if (l.type === 'L') e.long = true;
    });
    var days = Object.keys(perDay).map(Number);
    if (days.length < 3) return null;
    while (days.length > 6) {
      days.sort(function (x, y) { return perDay[x].km - perDay[y].km; });
      days.shift();
    }
    days.sort(function (x, y) { return x - y; });
    var marked = days.filter(function (d) { return perDay[d].long; });
    var longDay = (marked.length ? marked : days).reduce(function (m, d) { return perDay[d].km > perDay[m].km ? d : m; }, (marked.length ? marked : days)[0]);
    return { runDays: days, longDay: longDay };
  }

  // ---------- Jadwal minggu berjalan mengikuti log ----------

  var DROP_COST = { L: 100, Q: 40, Q2: 30, E: 3 };
  var ADJ_HARD = 45;  // dua hari keras berturut-turut yang tidak ada di rencana awal (lebih mahal dari membuang 1 sesi kualitas)
  var MOVE_COST = 2;

  function logRole(l, longKm) {
    if (l.type === 'RACE') return 'RACE';
    if (l.type === 'L' || (Number(l.km) >= Math.max(10, (longKm || 0) * 0.8))) return 'L';
    if (l.type === 'Q' || Number(l.rpe) >= 7) return 'Q';
    return 'E';
  }

  function dayDiff(a, b) { return Math.round((new Date(a + 'T12:00:00') - new Date(b + 'T12:00:00')) / 86400000); }
  function nextDay(k) { return S.dayKey(S.addDays(new Date(k + 'T12:00:00'), 1)); }

  /**
   * Cocokkan log dengan jadwal satu minggu lalu susun ulang hari yang tersisa.
   * - Log dicocokkan ke sesi terencana: hari & jenis sama → jenis sama terdekat → hari sama → "lari tambahan".
   *   Sesi yang dilakukan di hari lain ditampilkan di hari dilakukannya.
   * - Sesi yang tergeser (harinya dipakai sesi lain), sesi yang belum lewat, serta long run & sesi kualitas
   *   yang terlewat masuk ke "kolam" untuk dijadwalkan ulang. Easy yang terlewat dibiarkan (jangan ditumpuk).
   * - Kolam ditempatkan ke hari lari yang masih kosong (hari ini dan sesudahnya) lewat pencarian menyeluruh
   *   yang meminimalkan: sesi dibuang (L > Q > Q2 > E), dua hari keras berturut-turut yang baru
   *   (≥48 jam antar sesi keras), dan perpindahan dari jadwal semula.
   * - Minggu lomba tidak disusun ulang (hanya status).
   * Murni: tidak mengubah `week`; mengembalikan { days, notes, changed }.
   */
  function reconcileWeek(week, logs, todayKey) {
    var a = week.days[0].date, b = week.days[6].date;
    var wl = (logs || []).filter(function (l) { return l.date >= a && l.date <= b && l.type !== 'X'; })
      .slice().sort(function (x, y) { return x.date < y.date ? -1 : x.date > y.date ? 1 : 0; });
    var planned = week.days.filter(function (d) { return d.type !== 'R'; }).map(function (d) { return Object.assign({}, d); });
    var qSeen = 0;
    planned.forEach(function (d) { d.role = d.type === 'Q' ? (qSeen++ ? 'Q2' : 'Q') : d.type; });
    var longKm = (planned.find(function (d) { return d.type === 'L'; }) || {}).km || 0;
    var hasRace = planned.some(function (d) { return d.type === 'RACE'; });
    var notes = [];

    // 1) cocokkan log
    var matched = [];   // { p, l }
    var extras = [];
    var taken = {};
    function pick(l, cands) {
      cands.sort(function (x, y) { return Math.abs(dayDiff(x.date, l.date)) - Math.abs(dayDiff(y.date, l.date)) || (x.date < y.date ? 1 : -1); });
      return cands[0] || null;
    }
    wl.forEach(function (l) {
      var r = logRole(l, longKm);
      var free = planned.filter(function (d) { return !taken[d.date]; });
      var same = free.find(function (d) { return d.date === l.date; });
      // lintas hari hanya bila jenisnya sama dan selisih ≤2 hari; selebihnya dianggap lari tambahan
      var near = free.filter(function (d) { return d.type === r && Math.abs(dayDiff(d.date, l.date)) <= 2; });
      var t = same && same.type === r ? same : pick(l, near) || same || null;
      if (t) { taken[t.date] = true; matched.push({ p: t, l: l }); } else extras.push(l);
    });
    var loggedOn = {};
    wl.forEach(function (l) { (loggedOn[l.date] = loggedOn[l.date] || []).push(l); });
    var doneByDate = {};
    matched.forEach(function (m) { doneByDate[m.l.date] = doneByDate[m.l.date] || m; });

    // 2) kolam sesi yang perlu tempat
    var pool = [];
    planned.forEach(function (p) {
      if (taken[p.date]) return;
      var displaced = !!loggedOn[p.date];      // harinya terpakai sesi lain
      if (p.date >= todayKey && !displaced) pool.push(p);
      else if (displaced || p.role !== 'E') pool.push(Object.assign(p, { overdue: p.date < todayKey || displaced }));
      else notes.push('Easy ' + dayLabel(p.date) + ' terlewat. Tidak perlu diganti; jangan ditumpuk ke hari lain.');
    });

    // 3) slot: hari lari terencana mulai hari ini yang belum ada lognya
    var slots = planned.filter(function (p) { return p.date >= todayKey && !loggedOn[p.date]; }).map(function (p) { return p.date; });
    var baseHard = {};
    planned.forEach(function (p) { if (p.role !== 'E') baseHard[p.date] = true; });
    var hardLogged = {};
    wl.forEach(function (l) { if (logRole(l, longKm) !== 'E') hardLogged[l.date] = 'log'; });

    var bySlot = {};
    if (hasRace) {
      pool.forEach(function (p) { if (slots.indexOf(p.date) >= 0 && !p.overdue) bySlot[p.date] = p; });
    } else if (pool.length && slots.length) {
      var best = { cost: Infinity, plan: null };
      var assign = new Array(slots.length).fill(null);
      var used = new Array(pool.length).fill(false);
      var evaluate = function () {
        var cost = 0, hard = Object.assign({}, hardLogged), placed = {};
        for (var i = 0; i < slots.length; i++) {
          var k = assign[i];
          if (k === null) continue;
          placed[k] = true;
          if (pool[k].date !== slots[i]) cost += MOVE_COST;
          if (pool[k].role !== 'E') hard[slots[i]] = 'new';
        }
        pool.forEach(function (p, k) { if (!placed[k]) cost += DROP_COST[p.role] || 3; });
        Object.keys(hard).forEach(function (dt) {
          var nx = nextDay(dt);
          if (!hard[nx] || (hard[dt] !== 'new' && hard[nx] !== 'new')) return;
          if (baseHard[dt] && baseHard[nx]) return; // pasangan yang memang ada di rencana awal
          cost += ADJ_HARD;
        });
        return cost;
      };
      (function dfs(i) {
        if (i === slots.length) {
          var c = evaluate();
          if (c < best.cost - 1e-9) best = { cost: c, plan: assign.slice() };
          return;
        }
        for (var k = 0; k < pool.length; k++) {
          if (used[k]) continue;
          used[k] = true; assign[i] = k; dfs(i + 1); used[k] = false;
        }
        assign[i] = null; dfs(i + 1);
      })(0);
      best.plan.forEach(function (k, i) { if (k !== null) bySlot[slots[i]] = pool[k]; });
    }
    var placedAt = {};
    Object.keys(bySlot).forEach(function (dt) { placedAt[bySlot[dt].date] = dt; });

    // 4) susun tampilan 7 hari
    var days = week.days.map(function (orig) {
      var dt = orig.date, base = { dow: orig.dow, date: dt };
      var m = doneByDate[dt];
      if (m) return Object.assign({}, m.p, base, { status: 'done', log: m.l, movedFrom: m.p.date !== dt ? m.p.date : null });
      if (loggedOn[dt]) {
        var l = loggedOn[dt][0];
        return Object.assign(base, { type: 'X', role: null, title: 'Lari tambahan', km: Number(l.km) || 0, hardKm: 0, status: 'extra', log: l, desc: 'Lari di luar jadwal. Sudah dihitung dalam beban mingguan.' });
      }
      if (slots.indexOf(dt) >= 0) {
        var p = bySlot[dt];
        if (p) return Object.assign({}, p, base, { status: 'pending', movedFrom: p.date !== dt ? p.date : null });
        return Object.assign(base, { type: 'R', role: null, title: 'Kosong (opsional)', km: 0, hardKm: 0, status: 'freed',
          desc: 'Sesi hari ini sudah dilakukan di hari lain atau dibatalkan agar tidak menumpuk. Istirahat, atau easy 20–30 mnt bila tubuh segar.' });
      }
      if (orig.type === 'R') return Object.assign({}, orig, { status: 'rest' });
      var pm = matched.find(function (x) { return x.p.date === dt; });
      if (pm) return Object.assign({}, orig, { status: 'elsewhere', doneOn: pm.l.date });
      if (placedAt[dt]) return Object.assign({}, orig, { status: 'rescheduled', movedTo: placedAt[dt] });
      return Object.assign({}, orig, { status: 'missed' });
    });

    // 5) catatan
    matched.forEach(function (m) {
      if (m.l.date !== m.p.date) notes.push(m.p.title + ' sudah Anda lakukan ' + dayLabel(m.l.date) + ' (jadwal semula ' + dayLabel(m.p.date) + ').');
    });
    extras.forEach(function (l) { notes.push('Lari tambahan ' + dayLabel(l.date) + ' (' + Math.round(l.km * 10) / 10 + ' km) tercatat di luar jadwal.'); });
    pool.forEach(function (p) {
      var to = placedAt[p.date];
      if (to && to !== p.date) notes.push(p.title + ' dipindah dari ' + dayLabel(p.date) + ' ke ' + dayLabel(to) + '.');
      else if (!to && !hasRace) {
        if (p.role === 'E') notes.push('Easy ' + dayLabel(p.date) + ' ditiadakan: harinya sudah terpakai sesi lain dan tidak ada hari kosong tersisa.');
        else notes.push(p.title + ' (' + dayLabel(p.date) + ') dibatalkan minggu ini: tidak ada hari tersisa yang cukup jauh dari sesi keras lain. Lebih baik melewatkannya daripada menumpuk.');
      }
    });
    return { days: days, notes: notes, changed: notes.length > 0 };
  }

  var DAY_LONG = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
  function dayLabel(key) { return DAY_LONG[(new Date(key + 'T12:00:00').getDay() + 6) % 7]; }

  /** Senin dari minggu yang berisi tanggal d. */
  function mondayOf(d) {
    var x = new Date(d);
    x.setHours(12, 0, 0, 0);
    var dow = (x.getDay() + 6) % 7;
    x.setDate(x.getDate() - dow);
    return x;
  }

  /** Senin minggu pertama agar lomba jatuh di minggu terakhir. */
  function startForRace(raceDate, weeks) {
    return S.addDays(mondayOf(raceDate), -(weeks - 1) * 7);
  }

  // Minggu persiapan minimal yang disarankan per target (di bawah ini rencana tetap dibuat, dengan peringatan).
  var MIN_WEEKS = { '5k': 6, '10k': 8, half: 10, marathon: 14 };
  var MAX_WEEKS = 24;

  /**
   * Durasi rencana dari tanggal lomba: hitung minggu (Senin–Minggu) dari minggu ini sampai minggu lomba.
   * >24 minggu: rencana dimulai 24 minggu sebelum lomba (sebelum itu cukup lari easy).
   * <2 minggu: terlalu dekat untuk program (status 'too-close').
   */
  function planWindow(today, raceDate, goal) {
    var weeksLeft = Math.round((mondayOf(raceDate) - mondayOf(today)) / (7 * 864e5)) + 1;
    var res = { weeksLeft: weeksLeft, weeks: Math.min(MAX_WEEKS, weeksLeft), status: 'ok', minWeeks: MIN_WEEKS[goal] || 8 };
    if (weeksLeft < 1) res.status = 'past';
    else if (weeksLeft < 2) res.status = 'too-close';
    else if (weeksLeft > MAX_WEEKS) res.status = 'later';
    else if (weeksLeft < res.minWeeks) res.status = 'short';
    res.start = res.weeks >= 1 ? startForRace(raceDate, res.weeks) : null;
    return res;
  }

  // Naikkan setiap kali isi sesi/generator berubah: rencana tersimpan akan diperbarui otomatis.
  var GEN_VERSION = 5;

  var api = {
    GEN_VERSION: GEN_VERSION,
    GOALS: GOALS,
    DAY_NAMES: DAY_NAMES,
    generatePlan: generatePlan,
    adaptPlan: adaptPlan,
    dayRoles: dayRoles,
    defaultRunDays: defaultRunDays,
    reconcileWeek: reconcileWeek,
    actualRunDays: actualRunDays,
    planRunDays: planRunDays,
    buildWeek: buildWeek,
    volumeCurve: volumeCurve,
    mondayOf: mondayOf,
    startForRace: startForRace,
    planWindow: planWindow,
    MIN_WEEKS: MIN_WEEKS
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Plan = api;
})(this);
