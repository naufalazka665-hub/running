/**
 * Weekly Schedule Run · Riwayat & performa
 * Fungsi murni (tanpa DOM) untuk rekap lari, ringkasan periode, best effort, dan tren kebugaran.
 * Log: { id, date:'YYYY-MM-DD', type:'E|L|Q|RACE|X', km, minutes, seconds?, hr?, rpe, notes? }
 */
(function (root) {
  'use strict';
  var S = typeof module !== 'undefined' && module.exports ? require('./science.js') : root.Science;

  function secOf(l) { return Number(l.seconds) > 0 ? Number(l.seconds) : (Number(l.minutes) || 0) * 60; }
  function isRun(l) { return l && l.type !== 'X' && Number(l.km) > 0 && secOf(l) > 0; }
  function sortAsc(a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; }
  function runs(logs) { return (logs || []).filter(isRun).sort(sortAsc); }
  function round1(x) { return Math.round(x * 10) / 10; }

  function mondayKey(key) {
    var d = new Date(key + 'T12:00:00');
    return S.dayKey(S.addDays(d, -((d.getDay() + 6) % 7)));
  }

  /** Ringkasan lari dalam rentang tanggal [from, to] (inklusif). from null = sejak awal. */
  function periodStats(logs, from, to) {
    var rs = runs(logs).filter(function (l) { return (!from || l.date >= from) && l.date <= to; });
    var km = 0, sec = 0, hrSec = 0, hrSum = 0, longest = null, hard = 0;
    rs.forEach(function (l) {
      var s = secOf(l), k = Number(l.km);
      km += k; sec += s;
      if (Number(l.hr) > 0) { hrSum += Number(l.hr) * s; hrSec += s; }
      if (!longest || k > longest.km) longest = { km: k, date: l.date, title: l.notes || '' };
      if (l.type === 'Q' || l.type === 'RACE' || Number(l.rpe) >= 7) hard++;
    });
    var start = from || (rs[0] && rs[0].date) || to;
    var days = Math.max(1, Math.round((new Date(to + 'T12:00:00') - new Date(start + 'T12:00:00')) / 864e5) + 1);
    return {
      runs: rs.length,
      km: round1(km),
      sec: Math.round(sec),
      pace: km > 0 ? sec / km : null,
      hr: hrSec > 0 ? Math.round(hrSum / hrSec) : null,
      longest: longest,
      hard: hard,
      perWeek: round1(km / days * 7)
    };
  }

  /** Rekap per minggu (Senin–Minggu), minggu terbaru terakhir. */
  function weekly(logs, todayKey, nWeeks) {
    var rs = runs(logs);
    var cur = mondayKey(todayKey);
    if (!nWeeks) {
      var firstKey = rs.length ? mondayKey(rs[0].date) : cur;
      nWeeks = Math.round((new Date(cur + 'T12:00:00') - new Date(firstKey + 'T12:00:00')) / (7 * 864e5)) + 1;
    }
    var out = [];
    for (var i = nWeeks - 1; i >= 0; i--) {
      var start = S.dayKey(S.addDays(new Date(cur + 'T12:00:00'), -7 * i));
      var end = S.dayKey(S.addDays(new Date(start + 'T12:00:00'), 6));
      var wr = rs.filter(function (l) { return l.date >= start && l.date <= end; });
      var days = [];
      for (var d = 0; d < 7; d++) {
        var key = S.dayKey(S.addDays(new Date(start + 'T12:00:00'), d));
        var dl = wr.filter(function (l) { return l.date === key; });
        var main = dl.slice().sort(function (a, b) { return rank(b) - rank(a) || b.km - a.km; })[0];
        days.push({ date: key, km: round1(dl.reduce(function (a, l) { return a + Number(l.km); }, 0)), type: main ? main.type : null, n: dl.length });
      }
      out.push({
        start: start, end: end,
        km: round1(wr.reduce(function (a, l) { return a + Number(l.km); }, 0)),
        sec: Math.round(wr.reduce(function (a, l) { return a + secOf(l); }, 0)),
        runs: wr.length,
        hard: wr.filter(function (l) { return l.type === 'Q' || l.type === 'RACE' || Number(l.rpe) >= 7; }).length,
        longest: wr.reduce(function (a, l) { return Math.max(a, Number(l.km)); }, 0),
        days: days,
        logs: wr.slice().reverse()
      });
    }
    return out;
  }
  function rank(l) { return { RACE: 4, Q: 3, L: 2, E: 1 }[l.type] || 0; }

  var EFFORTS = [
    { key: '5K', m: 5000 },
    { key: '10K', m: 10000 },
    { key: 'Half', m: 21097.5 },
    { key: 'Marathon', m: 42195 }
  ];

  /**
   * Best effort per jarak dari pace rata-rata satu lari (jarak lari 97–125% dari jarak target).
   * Ini batas atas waktu (split terbaik di dalam lari bisa lebih cepat), bukan best effort GPS.
   */
  function bestEfforts(logs, from) {
    var rs = runs(logs).filter(function (l) { return !from || l.date >= from; });
    return EFFORTS.map(function (e) {
      var best = null;
      rs.forEach(function (l) {
        var m = Number(l.km) * 1000;
        if (m < e.m * 0.97 || m > e.m * 1.25) return;
        var pace = secOf(l) / Number(l.km);
        var t = pace * e.m / 1000;
        if (!best || t < best.sec) best = { label: e.key, m: e.m, sec: Math.round(t), pace: pace, date: l.date, title: l.notes || '', km: Number(l.km), race: l.type === 'RACE' };
      });
      return best || { label: e.key, m: e.m, sec: null };
    });
  }

  /**
   * Tren kebugaran: VDOT tertinggi dari lari ≥3 km per bulan.
   * Lari latihan bukan usaha maksimal, jadi angka ini batas bawah kebugaran; naiknya tren yang penting.
   */
  function fitnessTrend(logs, todayKey, months) {
    var rs = runs(logs).filter(function (l) { return Number(l.km) >= 3; });
    var out = [];
    var t = new Date(todayKey + 'T12:00:00');
    for (var i = (months || 6) - 1; i >= 0; i--) {
      var y = t.getFullYear(), mo = t.getMonth() - i;
      var d0 = new Date(y, mo, 1, 12), d1 = new Date(y, mo + 1, 0, 12);
      var a = S.dayKey(d0), b = S.dayKey(d1);
      var best = null;
      rs.forEach(function (l) {
        if (l.date < a || l.date > b) return;
        var v = S.vdot(Number(l.km) * 1000, secOf(l));
        if (v && (!best || v > best.vdot)) best = { vdot: round1(v), date: l.date, km: Number(l.km), title: l.notes || '' };
      });
      out.push({ month: a.slice(0, 7), vdot: best ? best.vdot : null, run: best });
    }
    return out;
  }

  /** Rekap satu lari dibanding lari sejenis 28 hari sebelumnya. */
  function recap(log, logs) {
    if (!isRun(log)) return null;
    var pace = secOf(log) / Number(log.km);
    var from = S.dayKey(S.addDays(new Date(log.date + 'T12:00:00'), -28));
    var same = runs(logs).filter(function (l) {
      return l !== log && l.id !== log.id && l.date >= from && l.date < log.date && (l.type === log.type || (log.type === 'E' && l.type === 'L') || (log.type === 'L' && l.type === 'E'));
    });
    var km = same.reduce(function (a, l) { return a + Number(l.km); }, 0);
    var sec = same.reduce(function (a, l) { return a + secOf(l); }, 0);
    var hrs = same.filter(function (l) { return Number(l.hr) > 0; });
    var basePace = km > 0 ? sec / km : null;
    return {
      pace: pace,
      sec: secOf(log),
      basePace: basePace,
      paceDiff: basePace ? Math.round(pace - basePace) : null, // negatif = lebih cepat
      baseHr: hrs.length ? Math.round(hrs.reduce(function (a, l) { return a + Number(l.hr); }, 0) / hrs.length) : null,
      compared: same.length,
      vdot: Number(log.km) >= 3 ? round1(S.vdot(Number(log.km) * 1000, secOf(log))) : null
    };
  }

  /** Perubahan relatif (%) dua angka; null bila pembanding kosong. */
  function change(cur, prev) {
    if (!(prev > 0)) return null;
    return Math.round((cur - prev) / prev * 100);
  }

  // ---------- Rincian performa per minggu / per bulan ----------
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  function bucketKey(dateKey, unit) { return unit === 'month' ? dateKey.slice(0, 7) : mondayKey(dateKey); }

  /** Statistik satu kumpulan lari. */
  function groupStats(list) {
    var km = 0, sec = 0, hrSec = 0, hrSum = 0, load = 0, tEasy = 0, tMod = 0, tHard = 0, quality = 0;
    var efNum = 0, efDen = 0, longest = 0, best = null;
    list.forEach(function (l) {
      var s = secOf(l), k = Number(l.km), rpe = Number(l.rpe);
      km += k; sec += s; load += s / 60 * (rpe || 0);
      if (Number(l.hr) > 0) { hrSum += Number(l.hr) * s; hrSec += s; }
      if (rpe >= 7) tHard += s; else if (rpe >= 5) tMod += s; else tEasy += s;
      if (l.type === 'Q' || l.type === 'RACE' || rpe >= 7) quality++;
      longest = Math.max(longest, k);
      var pace = s / k;
      if (k >= 5 && (!best || pace < best.pace)) best = { pace: pace, km: k, date: l.date, title: l.notes || '' };
      // efisiensi aerobik (EF) = kecepatan (m/menit) / HR, hanya lari easy ber-HR
      if (Number(l.hr) > 0 && (rpe <= 4 || l.type === 'E' || l.type === 'L') && l.type !== 'Q' && l.type !== 'RACE') {
        efNum += (k * 1000) / (s / 60) / Number(l.hr) * s; efDen += s;
      }
    });
    var t = tEasy + tMod + tHard;
    return {
      runs: list.length, km: round1(km), sec: Math.round(sec), pace: km > 0 ? sec / km : null,
      hr: hrSec > 0 ? Math.round(hrSum / hrSec) : null, load: Math.round(load), quality: quality,
      dist: t > 0 ? { easy: Math.round(tEasy / t * 100), mod: Math.round(tMod / t * 100), hard: Math.round(tHard / t * 100) } : null,
      ef: efDen > 0 ? Math.round(efNum / efDen * 100) / 100 : null,
      longest: round1(longest), best: best
    };
  }

  /**
   * Rincian performa per periode, periode terbaru terakhir.
   * unit: 'week' (Senin–Minggu) atau 'month'. n: jumlah periode.
   * Tiap periode memuat perubahan terhadap periode sebelumnya (kmChange %, paceDelta dtk/km, efDelta).
   */
  function periodBreakdown(logs, todayKey, unit, n) {
    var rs = runs(logs), keys = [];
    var t = new Date(todayKey + 'T12:00:00');
    for (var i = n - 1; i >= 0; i--) {
      if (unit === 'month') { var d = new Date(t.getFullYear(), t.getMonth() - i, 1, 12); keys.push(S.dayKey(d).slice(0, 7)); }
      else keys.push(S.dayKey(S.addDays(new Date(mondayKey(todayKey) + 'T12:00:00'), -7 * i)));
    }
    var out = keys.map(function (k) {
      var st = groupStats(rs.filter(function (l) { return bucketKey(l.date, unit) === k; }));
      var label, start = unit === 'month' ? k + '-01' : k, end;
      if (unit === 'month') {
        var y = Number(k.slice(0, 4)), m = Number(k.slice(5, 7)) - 1;
        end = S.dayKey(new Date(y, m + 1, 0, 12)); label = MONTHS[m] + ' ' + y;
      } else {
        end = S.dayKey(S.addDays(new Date(k + 'T12:00:00'), 6));
        var a = new Date(k + 'T12:00:00'), b = new Date(end + 'T12:00:00');
        label = a.getDate() + (a.getMonth() === b.getMonth() ? '' : ' ' + MONTHS[a.getMonth()]) + '–' + b.getDate() + ' ' + MONTHS[b.getMonth()];
      }
      return Object.assign({ key: k, label: label, start: start, end: end }, st);
    });
    out.forEach(function (p, j) {
      var prev = out[j - 1];
      p.kmChange = prev && prev.km > 0 ? Math.round((p.km - prev.km) / prev.km * 100) : null;
      p.paceDelta = prev && prev.pace && p.pace ? Math.round(p.pace - prev.pace) : null;
      p.efDelta = prev && prev.ef && p.ef ? Math.round((p.ef - prev.ef) * 100) / 100 : null;
    });
    return out;
  }

  var api = { periodBreakdown: periodBreakdown, groupStats: groupStats, secOf: secOf, isRun: isRun, runs: runs, mondayKey: mondayKey, periodStats: periodStats, weekly: weekly, bestEfforts: bestEfforts, fitnessTrend: fitnessTrend, recap: recap, change: change };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.History = api;
})(typeof window !== 'undefined' ? window : this);
