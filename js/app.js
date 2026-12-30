/* app.js — UI, penyimpanan lokal, dan render semua tampilan. */
(function () {
  'use strict';

  var S = window.Science, P = window.Plan, C = window.Coach, K = window.Knowledge, I = window.Importers, ST = window.Strava, SC = window.Schedule, HI = window.History;
  var KEY = 'lintasan.v1';
  var $ = function (id) { return document.getElementById(id); };
  var TODAY = S.dayKey(new Date());

  var TYPE_LABEL = { E: 'Easy', L: 'Long run', Q: 'Kualitas', RACE: 'Lomba', R: 'Istirahat', X: 'Cross-training' };
  var PHASE_LABEL = { base: 'Base', build: 'Build', peak: 'Peak', taper: 'Taper' };
  var PHASE_COLOR = { base: 'var(--easy)', build: 'var(--track)', peak: 'var(--mod)', taper: 'var(--hard)' };
  var SOURCE_LABEL = { strava: 'Strava', garmin: 'Garmin', file: 'File' };
  var RPE_DESC = ['Istirahat', 'Sangat, sangat ringan', 'Ringan', 'Sedang', 'Agak berat', 'Berat', 'Berat', 'Sangat berat', 'Sangat berat', 'Hampir maksimal', 'Maksimal'];
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  var DAYS_LONG = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

  // ---------- Util ----------
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmtDate(key, withDay) {
    var d = new Date(key + 'T12:00:00');
    return (withDay ? DAYS_LONG[d.getDay()] + ', ' : '') + d.getDate() + ' ' + MONTHS[d.getMonth()] + (withDay ? ' ' + d.getFullYear() : '');
  }
  function num(x, d) { return (Number(x) || 0).toFixed(d === undefined ? 1 : d).replace('.', ','); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

  // ---------- State ----------
  var state;

  var saveOk = true;
  function save(msg) {
    try {
      state.savedAt = new Date().toISOString();
      localStorage.setItem(KEY, JSON.stringify(state));
      saveOk = true;
    } catch (e) {
      saveOk = false; // storage diblokir: tetap jalan di memori
    }
    renderSaveState();
    if (msg) toast(saveOk ? msg : 'Browser ini memblokir penyimpanan. Gunakan Ekspor JSON agar data tidak hilang.');
  }

  function renderSaveState() {
    var el = $('save-state');
    if (!el) return;
    el.dataset.state = state.sample ? 'sample' : 'local';
    if (state.sample) { el.textContent = 'Data contoh, belum disimpan'; return; }
    if (!saveOk) { el.textContent = 'Tidak tersimpan: penyimpanan browser diblokir'; return; }
    var t = state.savedAt ? new Date(state.savedAt) : null;
    el.textContent = t ? 'Tersimpan di browser ini · ' + t.getDate() + ' ' + MONTHS[t.getMonth()] + ', ' + ('0' + t.getHours()).slice(-2) + ':' + ('0' + t.getMinutes()).slice(-2) : 'Tersimpan otomatis di browser ini';
  }

  var toastTimer;
  function toast(msg) {
    var el = $('toast');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 3500);
  }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) { /* abaikan */ }
    return null;
  }

  function profileVdot(p) {
    if (p && p.vdotOverride) return p.vdotOverride; // dari lomba/time trial yang tercatat di log
    if (!p || !p.time || !p.dist) return null;
    var sec = S.parseTime(p.time);
    var d = S.DISTANCES[p.dist];
    return sec && d ? S.vdot(d.m, sec) : null;
  }

  /** Data contoh: pelari 10K 55:00, rencana half marathon 12 minggu, sedang di minggu ke-5. */
  function sampleState() {
    var profile = { name: 'Pelari contoh', age: 30, rest: 58, max: null, dist: '10k', time: '55:00' };
    var vd = profileVdot(profile);
    var monday = P.mondayOf(new Date());
    var raceDate = S.addDays(monday, 7 * 7 + 6);
    var opts = { goal: 'half', weeks: 12, currentKm: 25, days: 4, level: 'intermediate', vdot: vd, longDay: 6, raceDate: S.dayKey(raceDate), style: 'mix' };
    opts.startDate = P.startForRace(raceDate, opts.weeks);
    var plan = P.generatePlan(opts);
    plan.opts.startDate = S.dayKey(opts.startDate);
    var paces = S.trainingPaces(vd);
    var logs = [];
    var seed = 7;
    function rnd() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
    plan.weeks.forEach(function (w) {
      w.days.forEach(function (d) {
        if (!d.date || d.date >= TODAY || d.type === 'R' || d.km <= 0) return;
        if (rnd() < 0.08) return; // sesekali bolos, realistis
        var km = Math.round(d.km * (0.9 + rnd() * 0.15) * 10) / 10;
        var easyPace = (paces.E.fast + paces.E.slow) / 2;
        var pace = d.type === 'Q' ? easyPace * 0.9 : easyPace * (0.97 + rnd() * 0.06);
        var rpe = d.type === 'Q' ? 7 : d.type === 'L' ? 4 : (rnd() < 0.25 ? 5 : 3);
        logs.push({ id: uid(), date: d.date, type: d.type, km: km, minutes: Math.round(km * pace / 60), rpe: rpe, hr: null, notes: d.title });
      });
    });
    // anggap rencana dibuat di awal minggu 1 supaya review mingguan contoh bisa ditampilkan
    plan.createdAt = plan.opts.startDate + 'T06:00:00';
    var st = { profile: profile, plan: plan, logs: logs, readiness: {}, sample: true };
    return st;
  }

  function emptyState() { return { profile: null, plan: null, logs: [], readiness: {}, sample: false, ignoredExt: [], deletedLogIds: [] }; }

  // ---------- Navigasi ----------
  var VIEWS = ['today', 'history', 'plan', 'log', 'profile', 'library'];
  function show(view) {
    if (VIEWS.indexOf(view) < 0) view = 'today';
    // Log & Pustaka tidak punya tab sendiri: dibuka dari halaman Profil
    var tab = view === 'log' || view === 'library' ? 'profile' : view;
    VIEWS.forEach(function (v) {
      $('view-' + v).hidden = v !== view;
      var t = $('tab-' + v);
      if (t) t.setAttribute('aria-selected', v === tab ? 'true' : 'false');
    });
    try { history.replaceState(null, '', '#' + view); } catch (e) { /* abaikan */ }
    window.scrollTo(0, 0);
  }

  // ---------- Rencana: helper ----------
  function findDay(key) {
    if (!state.plan) return null;
    for (var i = 0; i < state.plan.weeks.length; i++) {
      var w = state.plan.weeks[i];
      for (var j = 0; j < 7; j++) if (w.days[j].date === key) return { week: w, day: w.days[j] };
    }
    return null;
  }
  function loggedOn(key) { return state.logs.filter(function (l) { return l.date === key; }); }

  /**
   * Tampilan minggu yang sudah disesuaikan dengan log (Plan.reconcileWeek).
   * Rencana tersimpan tidak diubah; penyesuaian dihitung ulang setiap render agar selalu
   * konsisten dengan log terbaru (log dihapus/dikoreksi → jadwal ikut kembali).
   */
  var viewCache = {};
  function weekView(wi) {
    if (viewCache[wi]) return viewCache[wi];
    var w = state.plan.weeks[wi];
    var v = w;
    if (w.days[0].date <= TODAY) {
      var r = P.reconcileWeek(w, state.logs, TODAY);
      v = Object.assign({}, w, { days: r.days, notes: r.notes, adjusted: r.changed,
        totalKm: Math.round(r.days.reduce(function (a, d) { return a + (d.status === 'missed' || d.status === 'elsewhere' || d.status === 'rescheduled' ? 0 : d.status === 'done' || d.status === 'extra' ? Number(d.log.km) || 0 : d.km); }, 0) * 2) / 2 });
    }
    viewCache[wi] = v;
    return v;
  }
  function viewDay(key) {
    var wi = weekIdxOf(key);
    if (wi < 0) return null;
    var v = weekView(wi);
    return { week: v, day: v.days.find(function (d) { return d.date === key; }), wi: wi };
  }

  var STATUS_TAG = {
    missed: 'terlewat', rescheduled: 'dipindah', elsewhere: 'sudah dilakukan', freed: 'kosong', extra: 'tambahan'
  };
  function shortDay(key) { return key ? P.DAY_NAMES[(new Date(key + 'T12:00:00').getDay() + 6) % 7] : ''; }

  function dayCell(d, opts) {
    var st = d.status || (d.date && d.type !== 'R' && loggedOn(d.date).length ? 'done' : '');
    var cls = 'day ' + d.type + (d.strength ? ' strength' : '') + (d.date === TODAY ? ' today-mark' : '') + (st ? ' st-' + st : '') + (st === 'done' ? ' done' : '');
    var tag = st === 'done' && d.movedFrom ? 'dari ' + shortDay(d.movedFrom)
      : st === 'pending' && d.movedFrom ? '↻ dari ' + shortDay(d.movedFrom)
      : st === 'rescheduled' ? '→ ' + shortDay(d.movedTo)
      : st === 'elsewhere' ? '✓ ' + shortDay(d.doneOn)
      : STATUS_TAG[st] || '';
    var km = (st === 'done' || st === 'extra') && d.log ? Number(d.log.km) : d.km;
    var rich = '';
    if (opts.rich && d.type !== 'R') {
      var min = (st === 'done' || st === 'extra') && d.log ? Math.round(Number(d.log.minutes) || 0) : SC.estimateMinutes(d, opts.paces);
      rich = '<span class="m">' + (min ? (st === 'done' || st === 'extra' ? '' : '±') + SC.fmtDuration(min) : '') + '</span>' +
        (d.zone && st !== 'extra' ? '<span class="z">' + esc(d.zone) + (d.rpe ? ' · RPE ' + esc(d.rpe) : '') + '</span>' : '');
    }
    return '<button type="button" class="' + cls + (opts.rich ? ' rich' : '') + '" data-date="' + esc(d.date || '') + '" data-week="' + opts.week + '" data-dow="' + d.dow + '"' + (opts.rich ? ' aria-pressed="false"' : '') + '>' +
      '<span class="d">' + (opts.rich ? DAYS_LONG[(d.dow + 1) % 7] : P.DAY_NAMES[d.dow]) + (d.date ? ' ' + Number(d.date.slice(8)) : '') + '</span>' +
      '<span class="t">' + esc(d.title) + '</span>' +
      '<span class="k">' + (km ? num(km) + ' km' : '–') + (tag ? ' <i class="tag">' + esc(tag) + '</i>' : '') + '</span>' + rich + '</button>';
  }

  function dayDetail(d) {
    var done = d.date ? loggedOn(d.date) : [];
    var status = {
      done: d.movedFrom ? 'Selesai di hari ini (jadwal semula ' + DAYS_LONG[(new Date(d.movedFrom + 'T12:00:00').getDay())] + ').' : 'Selesai.',
      pending: d.movedFrom ? 'Dipindah ke sini dari ' + DAYS_LONG[(new Date(d.movedFrom + 'T12:00:00').getDay())] + '.' : '',
      missed: 'Terlewat.',
      rescheduled: 'Dijadwalkan ulang ke ' + (d.movedTo ? DAYS_LONG[new Date(d.movedTo + 'T12:00:00').getDay()] : '') + '.',
      elsewhere: 'Sudah dilakukan ' + (d.doneOn ? DAYS_LONG[new Date(d.doneOn + 'T12:00:00').getDay()] : '') + '.',
      extra: 'Lari di luar jadwal.'
    }[d.status] || '';
    var isToday = d.date === TODAY;
    var min = d.type !== 'R' && SC ? SC.estimateMinutes(d, profileVdot(state.profile) ? S.trainingPaces(profileVdot(state.profile)) : null) : 0;
    var html = '<div class="detail ' + esc(d.type) + '">' +
      '<p class="label">' + (d.date ? fmtDate(d.date, true) : '') + (isToday ? ' · <span class="today-tag">Hari ini</span>' : '') + '</p>' +
      '<div class="detail-title"><b>' + esc(d.title) + '</b>' + (d.km ? '<span class="mono">' + num(d.km) + ' km' + (min ? ' · ±' + SC.fmtDuration(min) : '') + '</span>' : '') + '</div>' +
      '<div class="row">' + (d.zone ? '<span class="pill grey">' + esc(d.zone) + '</span>' : '') +
      (d.rpe && d.status !== 'extra' ? '<span class="pill grey">RPE ' + esc(d.rpe) + '</span>' : '') + '</div>' +
      (status ? '<p class="small"><b>' + esc(status) + '</b></p>' : '') +
      '<p>' + esc(d.desc) + '</p>';
    var r = isToday ? state.readiness[TODAY] : null;
    if (r && d.type !== 'R' && d.status !== 'done' && d.status !== 'extra') {
      var adj = C.adjustSession(d, C.readiness(r));
      if (adj) html += '<p class="advice">' + (adj.adjusted ? '<b>Disesuaikan: ' + esc(adj.adjusted.title) + ' · ' + num(adj.adjusted.km) + ' km.</b> ' : '') + esc(adj.advice) + '</p>';
    } else if (isToday && d.type !== 'R' && !r && d.status !== 'done') {
      html += '<p class="hint">Isi <a href="#" data-openready>cek kesiapan pagi</a> agar sesi disesuaikan dengan kondisi Anda.</p>';
    }
    if (done.length) html += '<p class="small muted">Tercatat: ' + done.map(function (l) { return num(l.km) + ' km, ' + Math.round(l.minutes) + ' mnt, RPE ' + l.rpe; }).join(' · ') + '</p>';
    else if (d.type !== 'R' && d.date && d.date <= TODAY && d.status !== 'elsewhere' && d.status !== 'rescheduled') html += '<div><button type="button" class="btn sm" data-logfrom="' + esc(d.date) + '">Catat sesi ini</button></div>';
    return html + '</div>';
  }

  function bindWeek(container, detailEl) {
    container.addEventListener('click', function (e) {
      var b = e.target.closest('.day');
      if (!b) return;
      var w = weekView(Number(b.dataset.week));
      var d = w.days[Number(b.dataset.dow)];
      container.querySelectorAll('.day').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      detailEl.innerHTML = dayDetail(d);
    });
    detailEl.addEventListener('click', function (e) {
      var b = e.target.closest('[data-logfrom]');
      if (b) prefillLog(b.dataset.logfrom);
      var o = e.target.closest('[data-openready]');
      if (o) { e.preventDefault(); var f = $('ready-fold'); f.open = true; f.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    });
  }

  // ---------- REVIEW MINGGUAN (rencana adaptif) ----------
  function weekIdxOf(key) {
    if (!state.plan) return -1;
    return state.plan.weeks.findIndex(function (w) { return w.days[0].date <= key && w.days[6].date >= key; });
  }

  /**
   * Saat minggu baru dimulai: review minggu lalu sekali, lalu sesuaikan minggu ini & sisanya.
   * Minggu yang dimulai sebelum rencana dibuat tidak direview (datanya tidak adil).
   */
  function runWeeklyReview(force) {
    var plan = state.plan;
    if (!plan) return null;
    plan.reviews = plan.reviews || {};
    plan.adaptations = plan.adaptations || [];
    var cur = weekIdxOf(TODAY);
    if (cur <= 0) return null;
    var prevIdx = cur - 1;
    var prev = plan.weeks[prevIdx];
    var created = S.dayKey(plan.createdAt || TODAY);
    if (prev.days[0].date < created) return null;
    var key = String(prev.index);
    if (plan.reviews[key] && !force) return null;

    // review ulang: kembalikan dulu kondisi sebelum penyesuaian sebelumnya
    var snap = plan.snapshot;
    if (plan.reviews[key] && snap && snap.week === prev.index) {
      plan.weeks = plan.weeks.slice(0, cur).concat(snap.weeks);
      plan.peakKm = snap.peakKm;
      if (snap.opts) plan.opts = snap.opts;
      if (state.profile) state.profile.vdotOverride = snap.vdotOverride || null;
      plan.adaptations = plan.adaptations.filter(function (a) { return a.afterWeek !== prev.index; });
    }

    var vdNow = profileVdot(state.profile);
    var rv = C.weeklyReview(plan, state.logs, state.readiness, prevIdx, vdNow);
    plan.snapshot = { week: prev.index, weeks: JSON.parse(JSON.stringify(plan.weeks.slice(cur))), peakKm: plan.peakKm, opts: JSON.parse(JSON.stringify(plan.opts)), vdotOverride: state.profile ? state.profile.vdotOverride || null : null };

    var changes = {};
    var curWeek = plan.weeks[cur];
    if (rv.nextKm !== null && Math.abs(rv.nextKm - curWeek.targetKm) >= 0.5) changes.startKm = rv.nextKm;
    if (rv.newVdot) {
      changes.vdot = rv.newVdot;
      state.profile = Object.assign({}, state.profile || {}, { vdotOverride: rv.newVdot });
    }
    if (rv.schedule) { changes.runDays = rv.schedule.to; changes.longDay = rv.schedule.toLong; }
    if (changes.startKm !== undefined || changes.vdot || changes.runDays) {
      var before = curWeek.targetKm;
      state.plan = plan = Object.assign(P.adaptPlan(plan, cur, changes), { reviews: plan.reviews, adaptations: plan.adaptations, snapshot: plan.snapshot, createdAt: plan.createdAt });
      plan.adaptations.push({ date: TODAY, afterWeek: prev.index, week: plan.weeks[cur].index, decision: rv.decision, fromKm: before, toKm: plan.weeks[cur].targetKm, vdot: rv.newVdot || null, runDays: rv.schedule ? rv.schedule.to : null, longDay: rv.schedule ? rv.schedule.toLong : null });
    }
    rv.appliedKm = plan.weeks[cur].targetKm;
    plan.reviews[key] = rv;
    return rv;
  }

  function latestReview() {
    if (!state.plan || !state.plan.reviews) return null;
    var keys = Object.keys(state.plan.reviews).map(Number).sort(function (a, b) { return b - a; });
    return keys.length ? state.plan.reviews[keys[0]] : null;
  }

  var DECISION = {
    progress: ['green', 'Lanjut sesuai rencana'],
    hold: ['amber', 'Tahan progresi'],
    reduce: ['red', 'Turunkan beban']
  };

  function renderReview() {
    var box = $('review-panel');
    var rv = latestReview();
    if (!rv) { box.hidden = true; return; }
    box.hidden = false;
    var d = DECISION[rv.decision];
    var cur = weekIdxOf(TODAY);
    var stale = cur < 0 || state.plan.weeks[cur].index !== rv.nextWeek;
    $('review-title').textContent = 'Laporan minggu ' + rv.week + ' · ' + fmtDate(rv.from) + '–' + fmtDate(rv.to);
    var tiles = [
      ['Volume', num(rv.doneKm) + ' / ' + num(rv.plannedKm) + ' km', Math.round(rv.compliance * 100) + '% terlaksana'],
      ['Sesi lari', rv.sessionsDone + ' / ' + rv.sessionsPlanned, 'hari dengan lari tercatat'],
      ['Sesi kualitas', rv.qualityDone + ' / ' + rv.qualityPlanned, 'threshold, interval, race pace'],
      ['RPE easy', rv.easyRpe === null ? '–' : num(rv.easyRpe), 'target ≤ 4'],
      ['Hari merah / kuning', rv.redDays + ' / ' + rv.amberDays, 'dari cek kesiapan pagi']
    ];
    var change = '';
    if (rv.nextWeek) {
      change = rv.appliedKm !== rv.nextPlannedKm
        ? 'Minggu ' + rv.nextWeek + ' disesuaikan: <b class="mono">' + num(rv.nextPlannedKm) + ' → ' + num(rv.appliedKm) + ' km</b>. Sisa rencana dihitung ulang dari angka ini, naik maks 10%/minggu.'
        : 'Minggu ' + rv.nextWeek + ' tetap <b class="mono">' + num(rv.appliedKm) + ' km</b> sesuai rencana.';
    }
    $('review-body').innerHTML =
      '<div class="row"><span class="pill ' + d[0] + '">' + d[1] + '</span>' + (rv.newVdot ? '<span class="pill blue">VDOT baru ' + num(rv.newVdot) + '</span>' : '') + (rv.schedule ? '<span class="pill blue">Hari lari disesuaikan</span>' : '') + '</div>' +
      '<div class="tiles">' + tiles.map(function (t) { return '<div class="tile"><span class="label">' + t[0] + '</span><b>' + t[1] + '</b><span class="small">' + t[2] + '</span></div>'; }).join('') + '</div>' +
      '<ul class="insights">' + rv.reasons.map(function (r) { return '<li class="insight ' + (rv.decision === 'reduce' ? 'alert' : rv.decision === 'hold' ? 'warn' : 'good') + '">' + esc(r) + '</li>'; }).join('') + '</ul>' +
      (change ? '<p>' + change + '</p>' : '') +
      (stale ? '' : '<div class="row"><button type="button" class="btn ghost sm" id="review-rerun">Review ulang</button><span class="hint">Pakai ini bila Anda baru mencatat sesi minggu lalu.</span></div>');
    var rb = $('review-rerun');
    if (rb) rb.addEventListener('click', function () { runWeeklyReview(true); save('Review diperbarui dan rencana disesuaikan.'); renderAll(); });
  }

  /** Teks program satu minggu, siap disalin ke catatan/WhatsApp. */
  function weekText(w) {
    var o = state.plan.opts;
    var lines = ['Program lari minggu ' + w.index + '/' + state.plan.weeks.length + ' (' + PHASE_LABEL[w.phase] + (w.cutback ? ', minggu ringan' : '') + ') · target ' + P.GOALS[o.goal].label + ' ' + (o.raceDate ? fmtDate(o.raceDate, true) : ''),
      'Total ' + num(w.totalKm) + ' km', ''];
    w.days.forEach(function (d) {
      var tag = d.status === 'done' ? ' ✓' : d.status === 'missed' ? ' (terlewat)' : d.status === 'rescheduled' ? ' (dipindah ke ' + DAYS_LONG[new Date(d.movedTo + 'T12:00:00').getDay()] + ')' : d.status === 'elsewhere' ? ' (sudah dilakukan)' : d.movedFrom ? ' (dipindah dari ' + DAYS_LONG[new Date(d.movedFrom + 'T12:00:00').getDay()] + ')' : '';
      lines.push(DAYS_LONG[(d.dow + 1) % 7] + ' ' + fmtDate(d.date) + ': ' + d.title + (d.km ? ' (' + num(d.km) + ' km)' : '') + tag);
      if (d.type !== 'R' && d.type !== 'X' && (!d.status || d.status === 'pending')) lines.push('   ' + d.desc);
    });
    if (w.notes && w.notes.length) { lines.push('', 'Penyesuaian:'); w.notes.forEach(function (n) { lines.push('- ' + n); }); }
    return lines.join('\n');
  }

  function copyWeek(w, fallbackId) {
    var txt = weekText(w);
    var done = function () { toast('Program minggu ' + w.index + ' disalin.'); };
    var fallback = function () {
      var ta = $(fallbackId || 'copy-fallback');
      ta.hidden = false; ta.value = txt; ta.focus(); ta.select();
      toast('Salin manual: teks sudah dipilih.');
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, fallback);
      else fallback();
    } catch (e) { fallback(); }
  }

  // ---------- HARI INI ----------
  function renderToday() {
    var r = state.readiness[TODAY];
    var ready = r ? C.readiness(r) : null;

    // readiness hasil
    var res = $('ready-result');
    if (ready) {
      var lvl = { green: ['green', 'Siap latihan'], amber: ['amber', 'Kurangi beban'], red: ['red', 'Pulihkan dulu'] }[ready.level];
      res.hidden = false;
      res.innerHTML = '<div class="score"><b>' + ready.score + '</b><span class="muted">/100</span><span class="pill ' + lvl[0] + '">' + lvl[1] + '</span></div>' +
        (ready.flags.length ? '<ul class="insights">' + ready.flags.map(function (f) { return '<li class="insight ' + (ready.level === 'red' ? 'alert' : 'warn') + '">' + esc(f) + '</li>'; }).join('') + '</ul>' : '');
      fillReadyForm(r);
    } else {
      res.hidden = true;
    }

    renderReview();
  }

  function fillReadyForm(r) {
    $('r-sleepH').value = r.sleepH; $('r-rhr').value = r.rhrDelta;
    [['r-sleepQ', 'sleepQ', 'v-sleepQ'], ['r-sore', 'soreness', 'v-sore'], ['r-stress', 'stress', 'v-stress'], ['r-mood', 'mood', 'v-mood']].forEach(function (x) {
      $(x[0]).value = r[x[1]]; $(x[2]).textContent = r[x[1]];
    });
    document.querySelector('input[name="r-pain"][value="' + r.pain + '"]').checked = true;
    document.querySelector('input[name="r-ill"][value="' + r.illness + '"]').checked = true;
  }

  function renderAnalysis() {
    var a = C.analyze(state.logs, new Date());
    var m = a.metrics;
    var tiles = $('metric-tiles');
    if (m) {
      var ch = m.kmPrev > 0 ? Math.round((m.km7 - m.kmPrev) / m.kmPrev * 100) : null;
      tiles.innerHTML = [
        ['Jarak 7 hari', num(m.km7) + ' km', ch === null ? 'minggu lalu –' : (ch >= 0 ? '+' : '') + ch + '% vs 7 hari sebelumnya'],
        ['Beban 7 hari', Math.round(m.load7) + ' AU', 'menit × RPE'],
        ['Rasio akut:kronis', m.acwr === null ? '–' : num(m.acwr, 2), m.acwr === null ? 'butuh data ≥3 minggu' : 'nyaman ±0,8–1,3'],
        ['Monotony', isFinite(m.monotony) ? num(m.monotony, 2) : '–', '> 2 = terlalu seragam'],
        ['Hari istirahat', String(m.restDays), 'dalam 7 hari terakhir']
      ].map(function (t) { return '<div class="tile"><span class="label">' + t[0] + '</span><b>' + t[1] + '</b><span class="small">' + t[2] + '</span></div>'; }).join('');
    } else tiles.innerHTML = '';

    var db = $('dist-block');
    if (m && m.dist) {
      var e = Math.round(m.dist.easy * 100), mo = Math.round(m.dist.moderate * 100), h = 100 - e - mo;
      db.innerHTML = '<div class="panel-head"><span class="label">Distribusi intensitas (waktu, 28 hari)</span><span class="small muted">target ±80% rendah</span></div>' +
        '<div class="dist" role="img" aria-label="Rendah ' + e + '%, sedang ' + mo + '%, tinggi ' + h + '%"><i style="width:' + e + '%;background:var(--easy)"></i><i style="width:' + mo + '%;background:var(--mod)"></i><i style="width:' + h + '%;background:var(--hard)"></i></div>' +
        '<div class="legend"><span><i style="background:var(--easy)"></i>Rendah, RPE ≤4: ' + e + '%</span><span><i style="background:var(--mod)"></i>Sedang, RPE 5–6: ' + mo + '%</span><span><i style="background:var(--hard)"></i>Tinggi, RPE ≥7: ' + h + '%</span></div>';
    } else db.innerHTML = '';

    $('insights').innerHTML = a.insights.map(function (i) {
      return '<li class="insight ' + i.level + '"><b>' + esc(i.title) + '</b><span>' + esc(i.text) + '</span></li>';
    }).join('');
  }

  // ---------- JADWAL MINGGUAN ----------
  var schedWi = null; // null = ikuti minggu berjalan

  function currentPaces() {
    var vd = profileVdot(state.profile);
    return vd ? S.trainingPaces(vd) : null;
  }
  function defaultSchedWi() {
    var cur = weekIdxOf(TODAY);
    if (cur >= 0) return cur;
    return state.plan && TODAY < state.plan.weeks[0].days[0].date ? 0 : state.plan.weeks.length - 1;
  }
  function schedTime() {
    var t = state.schedulePrefs && state.schedulePrefs.time;
    return /^\d{2}:\d{2}$/.test(t || '') ? t : '05:30';
  }

  /** Cincin progres: km terlaksana / km rencana minggu itu (minggu depan: 0%). */
  function weekRing(view, planned) {
    var done = view.days.reduce(function (a, d) { return a + ((d.status === 'done' || d.status === 'extra') && d.log ? Number(d.log.km) || 0 : 0); }, 0);
    var target = planned.totalKm || 1;
    var pct = Math.max(0, Math.min(1, done / target));
    var R = 26, C = 2 * Math.PI * R;
    return '<svg viewBox="0 0 64 64" width="64" height="64"><defs><linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#22d3ee"/><stop offset=".55" stop-color="#3b6cff"/><stop offset="1" stop-color="#8b5cf6"/></linearGradient></defs>' +
      '<circle cx="32" cy="32" r="' + R + '" class="ring-bg"/>' +
      (pct > 0.005 ? '<circle cx="32" cy="32" r="' + R + '" class="ring-fg" stroke-dasharray="' + (C * pct).toFixed(1) + ' ' + C.toFixed(1) + '" transform="rotate(-90 32 32)"/>' : '') + '</svg>' +
      '<span class="ring-val">' + Math.round(pct * 100) + '<small>%</small></span>';
  }

  function renderSchedule() {
    var has = !!(state.plan && state.plan.weeks.length);
    $('sch-empty').hidden = has;
    $('sch-body').hidden = !has;
    ['sch-prev', 'sch-now', 'sch-next'].forEach(function (id) { $(id).hidden = !has; });
    if (!has) {
      $('sch-range').textContent = '';
      $('sch-ring').innerHTML = '';
      $('sch-title').textContent = 'Jadwal mingguan';
      $('sch-empty').innerHTML = '<div class="panel"><p>Belum ada rencana latihan. Susun rencana dulu; jadwal Senin–Minggu akan muncul di sini.</p><div><button type="button" class="btn sm" data-go="plan">Buat rencana</button></div></div>';
      return;
    }
    var n = state.plan.weeks.length;
    if (schedWi === null || schedWi >= n) schedWi = defaultSchedWi();
    var wi = schedWi, w = weekView(wi), paces = currentPaces();
    var cur = weekIdxOf(TODAY);
    $('sch-range').textContent = fmtDate(w.days[0].date) + ' – ' + fmtDate(w.days[6].date) + ' ' + w.days[6].date.slice(0, 4) +
      (wi === cur ? ' · minggu ini' : wi < cur ? ' · sudah lewat' : cur >= 0 ? ' · ' + (wi - cur) + ' minggu lagi' : '');
    $('sch-title').textContent = 'Minggu ' + w.index + ' dari ' + n + ' · ' + PHASE_LABEL[w.phase] + (w.cutback ? ' (ringan)' : '');
    $('sch-prev').disabled = wi <= 0;
    $('sch-next').disabled = wi >= n - 1;
    $('sch-now').disabled = wi === defaultSchedWi();
    $('sch-ring').innerHTML = weekRing(w, state.plan.weeks[wi]);

    var sm = SC.summarize(w, paces);
    var comp = wi === cur ? C.compliance(state.plan, state.logs, new Date()) : null;
    $('sch-tiles').innerHTML = [
      [comp ? 'Selesai' : 'Target', comp ? num(comp.doneKm) + ' / ' + num(comp.plannedKm) + ' km' : num(w.totalKm) + ' km'],
      ['Sesi lari', sm.runs + (sm.quality ? ' · ' + sm.quality + ' kunci' : '')],
      ['Long run', sm.longKm ? num(sm.longKm) + ' km' : '–'],
      ['Waktu lari', '±' + SC.fmtDuration(sm.minutes)],
      ['Intensitas', w.hardPct + '%' + (state.plan.opts.style === 'club' ? ' (≤32%)' : ' (≤25%)')]
    ].map(function (t) { return '<div class="stat"><span>' + t[0] + '</span><b>' + t[1] + '</b></div>'; }).join('');
    $('sch-grid').innerHTML = w.days.map(function (d) { return dayCell(d, { week: wi, rich: true, paces: paces }); }).join('');
    var pick = w.days.find(function (d) { return d.date === TODAY; }) || w.days.find(function (d) { return d.type !== 'R' && (!d.status || d.status === 'pending'); }) || w.days[0];
    var btn = $('sch-grid').querySelector('[data-dow="' + pick.dow + '"]');
    if (btn) btn.setAttribute('aria-pressed', 'true');
    $('sch-detail').innerHTML = dayDetail(pick);
    var notes = w.notes || [];
    var first = state.plan.weeks[0].days[0].date;
    var pre = TODAY < first
      ? '<div class="pre-start"><b>Program dimulai ' + fmtDate(first, true) + '.</b> Sampai saat itu jaga base: lari easy 3–5×/minggu dan long run santai, tanpa sesi keras berturut-turut.</div>'
      : '';
    $('sch-notes').innerHTML = pre + (notes.length
      ? '<p class="label">Jadwal disesuaikan dengan log Anda</p><ul class="insights">' + notes.map(function (x) { return '<li class="insight info">' + esc(x) + '</li>'; }).join('') + '</ul>'
      : '');
    $('sch-time').value = schedTime();
    $('sch-fallback').hidden = true;
  }

  function downloadICS(weeks, filename, label) {
    var events = SC.toEvents(weeks, currentPaces(), TODAY);
    if (!events.length) { toast('Tidak ada sesi tersisa untuk ' + label + '.'); return; }
    var ics = SC.buildICS(events, { time: schedTime(), name: 'Weekly Schedule Run · ' + P.GOALS[state.plan.opts.goal].label });
    var url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
    var a = document.createElement('a');
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    toast(events.length + ' sesi disiapkan untuk kalender (' + label + ').');
  }

  function bindSchedule() {
    bindWeek($('sch-grid'), $('sch-detail'));
    $('sch-prev').addEventListener('click', function () { schedWi = Math.max(0, schedWi - 1); renderSchedule(); });
    $('sch-next').addEventListener('click', function () { schedWi = Math.min(state.plan.weeks.length - 1, schedWi + 1); renderSchedule(); });
    $('sch-now').addEventListener('click', function () { schedWi = null; renderSchedule(); });
    $('sch-time').addEventListener('change', function () {
      var v = $('sch-time').value;
      if (!/^\d{2}:\d{2}$/.test(v)) return;
      state.schedulePrefs = Object.assign({}, state.schedulePrefs, { time: v });
      save('Jam lari disimpan: ' + v + '.');
    });
    $('sch-ics-week').addEventListener('click', function () {
      var w = weekView(schedWi);
      downloadICS([w], 'lintasan-minggu-' + w.index + '.ics', 'minggu ' + w.index);
    });
    $('sch-ics-all').addEventListener('click', function () {
      var from = Math.max(0, weekIdxOf(TODAY));
      var ws = [];
      for (var i = from; i < state.plan.weeks.length; i++) ws.push(weekView(i));
      downloadICS(ws, 'lintasan-rencana.ics', 'semua minggu tersisa');
    });
    $('sch-copy').addEventListener('click', function () { copyWeek(weekView(schedWi), 'sch-fallback'); });
  }

  // ---------- RIWAYAT & PERFORMA ----------
  var histPeriod = 4; // minggu; 0 = semua
  var TYPE_SHORT = { E: 'Easy', L: 'Long', Q: 'Kunci', RACE: 'Lomba' };

  function fmtDur(sec) { return SC.fmtDuration(Math.max(1, Math.round(sec / 60))); }
  function signed(x, unit) { return (x > 0 ? '+' : x < 0 ? '−' : '±') + String(Math.abs(x)).replace('.', ',') + unit; }
  function changeTag(cur, prev, invert) {
    var c = HI.change(cur, prev);
    if (c === null) return '';
    var good = invert ? c < 0 : c > 0;
    return '<i class="chg ' + (c === 0 ? '' : good ? 'up' : 'down') + '">' + signed(c, '%') + '</i>';
  }

  /** Sesi rencana pada tanggal lari (bila ada), untuk rekap "sesuai jadwal". */
  function plannedFor(log) {
    if (!state.plan) return null;
    var hit = viewDay(log.date);
    if (!hit || !hit.day) return null;
    var d = hit.day;
    if (d.status === 'extra') return { text: 'Di luar jadwal', cls: 'grey' };
    if (d.status === 'done') return { text: 'Sesuai jadwal: ' + d.title + (d.movedFrom ? ' (dipindah dari ' + DAYS_LONG[new Date(d.movedFrom + 'T12:00:00').getDay()] + ')' : ''), cls: 'green' };
    return null;
  }

  function histChart(weeks) {
    var W = 560, H = 210, pl = 34, pr = 10, pb = 26, pt = 14;
    var max = Math.max(20, Math.ceil(Math.max.apply(null, weeks.map(function (w) { return w.km; })) / 10) * 10);
    var bw = (W - pl - pr) / weeks.length;
    var y = function (v) { return pt + (H - pt - pb) * (1 - v / max); };
    var avg = weeks.reduce(function (a, w) { return a + w.km; }, 0) / weeks.length;
    var svg = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Kilometer per minggu">' +
      '<defs><linearGradient id="hbar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fb2ff"/><stop offset="1" stop-color="#c7d7ff"/></linearGradient>' +
      '<linearGradient id="hbarCur" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#22d3ee"/><stop offset=".5" stop-color="#3b6cff"/><stop offset="1" stop-color="#8b5cf6"/></linearGradient></defs>';
    for (var g = 0; g <= 4; g++) {
      var v = max / 4 * g;
      svg += '<line class="grid" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (pl - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + Math.round(v) + '</text>';
    }
    var step = Math.ceil(weeks.length / 8);
    weeks.forEach(function (w, i) {
      var x = pl + i * bw + Math.min(6, bw * 0.15), bwi = bw - 2 * Math.min(6, bw * 0.15);
      var cur = i === weeks.length - 1;
      svg += '<rect x="' + x + '" y="' + y(w.km) + '" width="' + bwi + '" height="' + (H - pb - y(w.km)) + '" rx="4" fill="' + (cur ? 'url(#hbarCur)' : 'url(#hbar)') + '"><title>' + fmtDate(w.start) + ': ' + num(w.km) + ' km, ' + w.runs + ' lari</title></rect>';
      if ((weeks.length - 1 - i) % step === 0) svg += '<text x="' + (x + bwi / 2) + '" y="' + (H - 8) + '" text-anchor="middle">' + fmtDate(w.start) + '</text>';
    });
    svg += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y(avg) + '" y2="' + y(avg) + '" stroke="var(--mod)" stroke-dasharray="5 4" stroke-width="1.5"/>';
    return { svg: svg + '</svg>', avg: avg };
  }

  var histUnit = 'week';

  /** Grafik gabungan: batang km + garis pace (sumbu pace terbalik: makin tinggi = makin cepat). */
  function perfChart(per) {
    var W = 960, H = 260, pl = 38, pr = 50, pb = 28, pt = 14;
    var maxKm = Math.max(10, Math.ceil(Math.max.apply(null, per.map(function (p) { return p.km; })) / 10) * 10);
    var paces = per.filter(function (p) { return p.pace; }).map(function (p) { return p.pace; });
    var pMin = paces.length ? Math.min.apply(null, paces) - 10 : 240, pMax = paces.length ? Math.max.apply(null, paces) + 10 : 420;
    var bw = (W - pl - pr) / per.length;
    var yk = function (v) { return pt + (H - pt - pb) * (1 - v / maxKm); };
    var yp = function (v) { return pt + (H - pt - pb) * ((v - pMin) / (pMax - pMin)); };
    var svg = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Kilometer dan pace rata-rata per periode">' +
      '<defs><linearGradient id="pbar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fb2ff"/><stop offset="1" stop-color="#c7d7ff"/></linearGradient>' +
      '<linearGradient id="pbarCur" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#22d3ee"/><stop offset=".5" stop-color="#3b6cff"/><stop offset="1" stop-color="#8b5cf6"/></linearGradient></defs>';
    for (var g = 0; g <= 4; g++) {
      var v = maxKm / 4 * g;
      svg += '<line class="grid" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + yk(v) + '" y2="' + yk(v) + '"/><text x="' + (pl - 6) + '" y="' + (yk(v) + 4) + '" text-anchor="end">' + Math.round(v) + '</text>';
      var pv = pMin + (pMax - pMin) * (1 - g / 4);
      svg += '<text x="' + (W - pr + 6) + '" y="' + (yp(pv) + 4) + '" fill="#f97316">' + S.fmtPace(pv) + '</text>';
    }
    var step = Math.ceil(per.length / 8), pts = [];
    per.forEach(function (p, i) {
      var pad = Math.min(6, bw * 0.15), x = pl + i * bw + pad, w = bw - 2 * pad, last = i === per.length - 1;
      svg += '<rect x="' + x + '" y="' + yk(p.km) + '" width="' + w + '" height="' + (H - pb - yk(p.km)) + '" rx="4" fill="url(#' + (last ? 'pbarCur' : 'pbar') + ')"><title>' + p.label + ': ' + num(p.km) + ' km · ' + p.runs + ' lari' + (p.pace ? ' · ' + S.fmtPace(p.pace) + '/km' : '') + '</title></rect>';
      if ((per.length - 1 - i) % step === 0) svg += '<text x="' + (x + w / 2) + '" y="' + (H - 8) + '" text-anchor="middle">' + p.label.replace(/ \d{4}$/, '') + '</text>';
      if (p.pace) pts.push([x + w / 2, yp(p.pace)]);
    });
    if (pts.length > 1) svg += '<polyline fill="none" stroke="#f97316" stroke-width="2.2" stroke-linejoin="round" points="' + pts.map(function (q) { return q.join(','); }).join(' ') + '"/>';
    pts.forEach(function (q) { svg += '<circle cx="' + q[0] + '" cy="' + q[1] + '" r="3.2" fill="#f97316"/>'; });
    return svg + '</svg>';
  }

  function deltaTag(v, unit, goodWhenNeg) {
    if (v === null || v === undefined) return '';
    var good = goodWhenNeg ? v < 0 : v > 0;
    return ' <i class="chg ' + (v === 0 ? '' : good ? 'up' : 'down') + '">' + signed(v, unit) + '</i>';
  }
  function distBar(d) {
    if (!d) return '<span class="muted">–</span>';
    return '<span class="mini-dist" title="Rendah ' + d.easy + '% · sedang ' + d.mod + '% · tinggi ' + d.hard + '%"><i style="width:' + d.easy + '%;background:var(--easy)"></i><i style="width:' + d.mod + '%;background:var(--mod)"></i><i style="width:' + d.hard + '%;background:var(--hard)"></i></span><span class="small muted">' + d.easy + '%</span>';
  }

  function renderPerf(rs, weeksAll) {
    var unit = histUnit, n;
    if (unit === 'week') n = histPeriod ? Math.max(histPeriod, 8) : Math.max(2, Math.min(52, weeksAll));
    else {
      var span = (Number(TODAY.slice(0, 4)) - Number(rs[0].date.slice(0, 4))) * 12 + Number(TODAY.slice(5, 7)) - Number(rs[0].date.slice(5, 7)) + 1;
      n = Math.max(3, Math.min(histPeriod && histPeriod <= 4 ? 3 : histPeriod === 12 ? 4 : 24, span));
    }
    var per = HI.periodBreakdown(state.logs, TODAY, unit, n);
    // jujur soal data: periode berjalan belum lengkap, dan pembanding yang dimulai sebelum data pertama tidak adil
    var firstRun = rs[0].date;
    // buang periode sebelum data pertama (minimal tersisa 2 periode)
    while (per.length > 2 && per[0].end < firstRun) per.shift();
    per.forEach(function (p, j) {
      var prev = per[j - 1];
      if (prev && prev.start < firstRun) { p.kmChange = null; p.paceDelta = null; p.efDelta = null; }
    });
    var running = per[per.length - 1];
    running.partial = true; running.kmChange = null;
    var cur = per.length > 1 ? per[per.length - 2] : running, word = unit === 'week' ? 'minggu' : 'bulan';
    // kartu ringkas: periode terakhir yang sudah lengkap vs sebelumnya
    $('perf-cards').innerHTML =
      '<p class="label perf-cap">' + (unit === 'week' ? 'Minggu lalu' : 'Bulan lalu') + ' (' + cur.label + ') dibanding ' + word + ' sebelumnya</p>' +
      [
        ['Jarak', num(cur.km) + ' km', deltaTag(cur.kmChange, '%')],
        ['Lari', String(cur.runs) + (cur.quality ? ' · ' + cur.quality + ' keras' : ''), ''],
        ['Pace rata-rata', cur.pace ? S.fmtPace(cur.pace) + '/km' : '–', deltaTag(cur.paceDelta, ' dtk', true)],
        ['HR rata-rata', cur.hr ? cur.hr + ' bpm' : '–', ''],
        ['EF aerobik', cur.ef ? String(cur.ef).replace('.', ',') : '–', cur.efDelta !== null ? deltaTag(Math.round(cur.efDelta * 100) / 100, '') : ''],
        ['Beban', cur.load ? cur.load + ' AU' : '–', '']
      ].map(function (t) { return '<div class="stat"><span>' + t[0] + '</span><b>' + t[1] + t[2] + '</b></div>'; }).join('');
    $('perf-chart').innerHTML = perfChart(per);
    // tabel rinci, terbaru di atas
    $('perf-table').innerHTML = '<thead><tr><th>' + (unit === 'week' ? 'Minggu' : 'Bulan') + '</th><th class="num">Km</th><th class="num">Lari</th><th class="num">Waktu</th><th class="num">Pace</th><th class="num">HR</th><th class="num">EF</th><th class="num">Beban</th><th>Intensitas</th><th class="num">Terpanjang</th><th>Pace terbaik ≥5 km</th></tr></thead><tbody>' +
      per.slice().reverse().map(function (p, idx) {
        if (!p.runs) return '<tr class="muted"><td>' + p.label + (p.partial ? ' <span class="small">berjalan</span>' : '') + '</td><td class="num">0</td><td colspan="9" class="small">' + (p.partial ? 'belum ada lari' : p.end < firstRun ? 'sebelum data tersinkron' : 'tidak ada lari') + '</td></tr>';
        return '<tr' + (idx === 0 ? ' class="cur"' : '') + '><td><b>' + p.label + '</b>' + (p.partial ? ' <span class="muted small">berjalan</span>' : '') + '</td>' +
          '<td class="num">' + num(p.km) + deltaTag(p.kmChange, '%') + '</td>' +
          '<td class="num">' + p.runs + (p.quality ? ' <span class="muted small">(' + p.quality + ' keras)</span>' : '') + '</td>' +
          '<td class="num">' + fmtDur(p.sec) + '</td>' +
          '<td class="num">' + (p.pace ? S.fmtPace(p.pace) : '–') + deltaTag(p.paceDelta, ' dtk', true) + '</td>' +
          '<td class="num">' + (p.hr || '–') + '</td>' +
          '<td class="num">' + (p.ef ? String(p.ef).replace('.', ',') : '–') + '</td>' +
          '<td class="num">' + (p.load || '–') + '</td>' +
          '<td class="dist-cell">' + distBar(p.dist) + '</td>' +
          '<td class="num">' + num(p.longest) + ' km</td>' +
          '<td class="small">' + (p.best ? '<b class="num">' + S.fmtPace(p.best.pace) + '/km</b> · ' + fmtDate(p.best.date) + ' (' + num(p.best.km) + ' km)' : '–') + '</td></tr>';
      }).join('') + '</tbody>';
  }

  function renderHistory() {
    var rs = HI.runs(state.logs);
    $('hist-empty').hidden = rs.length > 0;
    $('hist-body').hidden = !rs.length;
    $('hist-period').hidden = !rs.length;
    if (!rs.length) {
      $('hist-empty').innerHTML = '<div class="panel"><p>Belum ada lari tercatat. Hubungkan Strava atau impor file di tab Log; riwayat dan performa akan muncul di sini.</p><div><button type="button" class="btn sm" data-go="log">Ke tab Log</button></div></div>';
      return;
    }
    var vd = profileVdot(state.profile);

    // 1) Rekap lari terakhir
    var last = rs[rs.length - 1];
    var rc = HI.recap(last, state.logs);
    var pl = plannedFor(last);
    var cmp = [];
    if (rc.paceDiff !== null && rc.compared) {
      cmp.push(rc.paceDiff === 0 ? 'Pace sama dengan rata-rata' : 'Pace <b>' + Math.abs(rc.paceDiff) + ' dtk/km ' + (rc.paceDiff < 0 ? 'lebih cepat' : 'lebih pelan') + '</b> dari rata-rata ' + rc.compared + ' lari sejenis 4 minggu terakhir (' + S.fmtPace(rc.basePace) + '/km)');
    }
    if (last.hr && rc.baseHr) cmp.push('HR ' + last.hr + ' vs rata-rata ' + rc.baseHr + ' bpm');
    // VDOT hanya bermakna untuk lari kencang/lomba, bukan easy run
    if (rc.vdot && vd && (last.type === 'Q' || last.type === 'RACE' || rc.vdot >= vd - 2)) cmp.push('setara VDOT ' + num(rc.vdot) + (rc.vdot >= vd ? ' (≥ VDOT profil ' + num(vd) + ')' : ''));
    $('hist-last').innerHTML =
      '<div class="recap-head"><p class="label">Lari terakhir · ' + fmtDate(last.date, true) + '</p>' + (pl ? '<span class="pill ' + pl.cls + '">' + esc(pl.text) + '</span>' : '') + '</div>' +
      '<h3>' + esc(last.notes || TYPE_LABEL[last.type] || 'Lari') + '</h3>' +
      '<div class="recap-nums">' +
        '<div><b>' + num(last.km, 2) + '</b><span>km</span></div>' +
        '<div><b>' + S.fmtTime(rc.sec) + '</b><span>waktu</span></div>' +
        '<div><b>' + S.fmtPace(rc.pace) + '</b><span>/km</span></div>' +
        (last.hr ? '<div><b>' + last.hr + '</b><span>HR rata-rata</span></div>' : '') +
        '<div><b>' + esc(last.rpe) + (last.rpeEst ? '≈' : '') + '</b><span>RPE</span></div>' +
      '</div>' +
      (cmp.length ? '<p class="recap-cmp">' + cmp.join(' · ') + '</p>' : '');

    // 2) Ringkasan periode (vs periode sebelumnya)
    var mon = HI.mondayKey(TODAY);
    // 1 minggu = 7 hari terakhir (bergulir); 4/12 minggu = minggu kalender (Senin) terakhir
    var from = histPeriod === 1 ? S.dayKey(S.addDays(new Date(TODAY + 'T12:00:00'), -6)) : histPeriod ? S.dayKey(S.addDays(new Date(mon + 'T12:00:00'), -7 * (histPeriod - 1))) : null;
    var st = HI.periodStats(state.logs, from, TODAY);
    var prev = histPeriod ? HI.periodStats(state.logs, S.dayKey(S.addDays(new Date(from + 'T12:00:00'), -7 * histPeriod)), S.dayKey(S.addDays(new Date(from + 'T12:00:00'), -1))) : null;
    // bandingkan hanya bila periode sebelumnya tercakup penuh oleh data (bukan awal sinkron)
    var prevStart = histPeriod ? S.dayKey(S.addDays(new Date(from + 'T12:00:00'), -7 * histPeriod)) : null;
    var P0 = prev && prev.runs && rs[0].date <= prevStart ? prev : null;
    var paceTag = '';
    if (P0 && P0.pace && st.pace) {
      var dp = Math.round(st.pace - P0.pace);
      paceTag = '<i class="chg ' + (dp < 0 ? 'up' : dp > 0 ? 'down' : '') + '">' + signed(dp, ' dtk') + '</i>';
    }
    $('hist-stats').innerHTML = [
      ['Jarak', num(st.km) + ' km', P0 ? changeTag(st.km, P0.km) : ''],
      ['Lari', String(st.runs), P0 ? changeTag(st.runs, P0.runs) : ''],
      ['Waktu', fmtDur(st.sec), ''],
      ['Pace rata-rata', S.fmtPace(st.pace) + '/km', paceTag],
      histPeriod === 1 ? ['HR rata-rata', st.hr ? st.hr + ' bpm' : '–', ''] : ['Rata-rata/minggu', num(st.perWeek) + ' km', ''],
      ['Terpanjang', st.longest ? num(st.longest.km) + ' km' : '–', '']
    ].map(function (t) { return '<div class="stat"><span>' + t[0] + '</span><b>' + t[1] + ' ' + t[2] + '</b></div>'; }).join('');

    // 3) Performa per periode (mingguan / bulanan)
    var all = HI.weekly(state.logs, TODAY);
    renderPerf(rs, all.length);

    // 4) Performa terbaik
    var bests = HI.bestEfforts(state.logs, from);
    $('hist-stats').title = P0 ? (histPeriod === 1 ? 'Dibanding 7 hari sebelumnya' : 'Persentase dibanding ' + histPeriod + ' minggu sebelumnya') : '';
    $('hist-period-cap').textContent = histPeriod === 1 ? '7 hari terakhir: ' + fmtDate(from) + ' – ' + fmtDate(TODAY) + (P0 ? ' · dibanding 7 hari sebelumnya' : '') : histPeriod ? histPeriod + ' minggu terakhir (sejak ' + fmtDate(from) + ')' + (P0 ? ' · dibanding ' + histPeriod + ' minggu sebelumnya' : '') : 'Semua data';
    $('hist-best-meta').textContent = histPeriod === 1 ? '7 hari terakhir' : histPeriod ? histPeriod + ' minggu terakhir' : 'semua waktu';
    $('hist-best').innerHTML = '<thead><tr><th>Jarak</th><th class="num">Waktu ≈</th><th class="num">Pace</th>' + (vd ? '<th class="num">Prediksi VDOT</th>' : '') + '<th>Dari lari</th></tr></thead><tbody>' +
      bests.map(function (b) {
        if (b.sec === null) return '<tr><td><b>' + b.label + '</b></td><td class="num muted">–</td><td class="num muted">–</td>' + (vd ? '<td class="num">' + S.fmtTime(S.predictTime(vd, b.m)) + '</td>' : '') + '<td class="muted small">belum ada lari dengan jarak ini</td></tr>';
        return '<tr><td><b>' + b.label + '</b></td><td class="num">' + S.fmtTime(b.sec) + '</td><td class="num">' + S.fmtPace(b.pace) + '</td>' + (vd ? '<td class="num">' + S.fmtTime(S.predictTime(vd, b.m)) + '</td>' : '') +
          '<td class="small">' + fmtDate(b.date) + ' · ' + esc(b.title || '') + ' (' + num(b.km, 1) + ' km)' + (b.race ? ' <span class="pill red">lomba</span>' : '') + '</td></tr>';
      }).join('') + '</tbody>';

    // 5) Tren kebugaran (VDOT per bulan)
    var monthsSpan = (Number(TODAY.slice(0, 4)) - Number(rs[0].date.slice(0, 4))) * 12 + Number(TODAY.slice(5, 7)) - Number(rs[0].date.slice(5, 7)) + 1;
    var tr = HI.fitnessTrend(state.logs, TODAY, Math.max(3, Math.min(histPeriod && histPeriod <= 4 ? 3 : histPeriod === 12 ? 6 : 24, monthsSpan)));
    var vals = tr.filter(function (t) { return t.vdot; }).map(function (t) { return t.vdot; });
    if (!vals.length) $('hist-fitness').innerHTML = '<p class="muted">Belum ada lari ≥3 km.</p>';
    else {
      var lo = Math.floor(Math.min.apply(null, vals.concat(vd ? [vd] : [])) - 2), hi = Math.ceil(Math.max.apply(null, vals.concat(vd ? [vd] : [])) + 1);
      $('hist-fitness').innerHTML = '<div class="fit">' + tr.map(function (t) {
        var h = t.vdot ? Math.max(6, (t.vdot - lo) / (hi - lo) * 100) : 0;
        var m = new Date(t.month + '-15T12:00:00');
        return '<div class="fit-col" title="' + (t.run ? fmtDate(t.run.date) + ': ' + num(t.run.km) + ' km' : 'tidak ada data') + '"><span class="fit-v">' + (t.vdot ? num(t.vdot) : '–') + '</span><div class="fit-bar"><i style="height:' + h + '%"></i></div><span class="fit-m">' + MONTHS[m.getMonth()] + '</span></div>';
      }).join('') + '</div>' + (vd ? '<p class="small muted">VDOT profil saat ini: <b>' + num(vd) + '</b></p>' : '<p class="small muted">Isi hasil lomba di Profil untuk pembanding VDOT.</p>');
    }

    // 6) Rekap per minggu (terbaru dulu)
    // 1 minggu: tampilkan minggu ini & minggu lalu (7 hari terakhir bisa melintasi keduanya), minggu ini langsung terbuka
    var wk = (histPeriod ? HI.weekly(state.logs, TODAY, histPeriod === 1 ? 2 : histPeriod) : all).slice().reverse();
    $('hist-weeks-meta').textContent = wk.length + ' minggu · klik untuk melihat setiap lari';
    $('hist-weeks').innerHTML = wk.map(function (w) {
      var pi = weekIdxOf(w.start);
      var pw = pi >= 0 ? state.plan.weeks[pi] : null;
      var planTxt = pw ? 'Rencana ' + num(pw.totalKm) + ' km · ' + Math.round(w.km / Math.max(1, pw.totalKm) * 100) + '%' : '';
      var cur = w.start === HI.mondayKey(TODAY);
      return '<details class="wr' + (cur ? ' cur' : '') + '"' + (cur && histPeriod === 1 ? ' open' : '') + '><summary>' +
        '<div class="wr-head"><b>' + fmtDate(w.start) + ' – ' + fmtDate(w.end) + '</b><span class="muted small">' + (cur ? 'minggu ini' : '') + (pw ? (cur ? ' · ' : '') + 'Minggu ' + pw.index + ' · ' + PHASE_LABEL[pw.phase] : '') + '</span></div>' +
        '<div class="wr-days">' + w.days.map(function (d, i) {
          return '<span class="wd ' + (d.type || 'none') + '" title="' + DAYS_LONG[(i + 1) % 7] + ' ' + fmtDate(d.date) + (d.km ? ': ' + num(d.km) + ' km' : '') + '"><i>' + P.DAY_NAMES[i] + '</i><b>' + (d.km ? Math.round(d.km) : '') + '</b></span>';
        }).join('') + '</div>' +
        '<div class="wr-nums"><b>' + num(w.km) + ' km</b><span>' + w.runs + ' lari' + (w.sec ? ' · ' + fmtDur(w.sec) : '') + (w.hard ? ' · ' + w.hard + ' keras' : '') + '</span>' + (planTxt ? '<span class="small muted">' + planTxt + '</span>' : '') + '</div>' +
        '</summary>' +
        (w.logs.length ? '<ul class="wr-runs">' + w.logs.map(function (l) {
          var sec = HI.secOf(l);
          return '<li><span class="wr-d">' + P.DAY_NAMES[(new Date(l.date + 'T12:00:00').getDay() + 6) % 7] + ' ' + Number(l.date.slice(8)) + '</span><span class="wr-t"><i class="dot ' + esc(l.type) + '"></i>' + esc(l.notes || TYPE_LABEL[l.type]) + '</span><span class="num">' + num(l.km, 2) + ' km</span><span class="num">' + S.fmtTime(sec) + '</span><span class="num">' + S.fmtPace(sec / l.km) + '/km</span><span class="num muted">' + (l.hr ? 'HR ' + l.hr + ' · ' : '') + 'RPE ' + esc(l.rpe) + (l.rpeEst ? '≈' : '') + '</span></li>';
        }).join('') + '</ul>' : '<p class="muted small wr-empty">Tidak ada lari minggu ini.</p>') +
        '</details>';
    }).join('');
  }

  // ---------- RENCANA ----------
  function renderPlanForm() {
    var vd = profileVdot(state.profile);
    $('plan-vdot-hint').textContent = vd
      ? 'Pace latihan memakai VDOT ' + num(vd) + ' dari profil Anda.'
      : 'Isi hasil lomba di Profil agar setiap sesi menampilkan pace target. Tanpa itu, sesi memakai RPE & zona HR.';
    var o = state.plan && state.plan.opts;
    if (o) {
      $('p-goal').value = o.goal; $('p-km').value = o.currentKm;
      $('p-level').value = o.level;
      setRunDays(o.runDays && o.runDays.length ? o.runDays : P.defaultRunDays(o.days, o.longDay), o.longDay);
      if (o.raceDate) $('p-date').value = o.raceDate;
    } else if (!$('p-date').value) {
      $('p-date').value = S.dayKey(S.addDays(P.mondayOf(new Date()), 12 * 7 - 1));
      setRunDays([1, 3, 5, 6], 6);
    }
    $('plan-delete').hidden = !state.plan;
    renderPlanWindow();
  }

  /** Durasi program dihitung dari tanggal lomba (minggu ini s.d. minggu lomba). */
  function planWindowNow() {
    var v = $('p-date').value;
    if (!v) return null;
    var race = new Date(v + 'T12:00:00');
    return isNaN(race) ? null : P.planWindow(new Date(), race, $('p-goal').value);
  }
  function renderPlanWindow() {
    var out = $('p-weeks'), msg = $('p-window-msg');
    var w = planWindowNow();
    msg.className = 'hint';
    if (!w) { out.textContent = '–'; msg.textContent = 'Pilih tanggal lomba; jumlah minggu dihitung otomatis.'; return; }
    var goal = P.GOALS[$('p-goal').value].label;
    if (w.status === 'past') { out.textContent = '–'; msg.className = 'hint err'; msg.textContent = 'Tanggal lomba sudah lewat.'; return; }
    if (w.status === 'too-close') { out.textContent = '–'; msg.className = 'hint err'; msg.textContent = 'Lomba minggu ini: terlalu dekat untuk program. Lari easy pendek, tidur cukup, dan jaga tetap segar.'; return; }
    out.textContent = w.weeks + ' minggu';
    var start = fmtDate(S.dayKey(w.start), true);
    msg.textContent = w.status === 'later'
      ? 'Lomba ' + w.weeksLeft + ' minggu lagi. Program ' + w.weeks + ' minggu mulai ' + start + '; sampai saat itu jaga base dengan lari easy 3–5×/minggu.'
      : w.status === 'short'
        ? 'Mulai ' + start + '. Hanya ' + w.weeks + ' minggu: untuk ' + goal + ' idealnya ≥' + w.minWeeks + ' minggu, jadi fokusnya menjaga kebugaran & taper, bukan membangun volume besar.'
        : 'Mulai ' + start + ' sampai minggu lomba.';
    if (w.status === 'short') msg.className = 'hint warn';
  }

  function planChart() {
    var weeks = state.plan.weeks;
    var W = Math.max(520, weeks.length * 34), H = 200, pl = 34, pb = 24, pt = 10;
    var max = Math.max.apply(null, weeks.map(function (w) { return w.targetKm; }));
    var top = Math.ceil(max / 20) * 20 || 20;
    var bw = (W - pl - 8) / weeks.length;
    var y = function (v) { return pt + (H - pt - pb) * (1 - v / top); };
    var svg = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Volume mingguan rencana">';
    for (var g = 0; g <= 4; g++) {
      var v = top / 4 * g;
      svg += '<line class="grid" x1="' + pl + '" x2="' + (W - 4) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (pl - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + Math.round(v) + '</text>';
    }
    weeks.forEach(function (w, i) {
      var x = pl + i * bw + 3, h = H - pb - y(w.targetKm);
      var isRace = i === weeks.length - 1;
      var fill = w.cutback ? 'var(--rest)' : (isRace ? 'var(--hard)' : PHASE_COLOR[w.phase]);
      var cur = w.days[0].date <= TODAY && w.days[6].date >= TODAY;
      svg += '<rect x="' + x + '" y="' + y(w.targetKm) + '" width="' + (bw - 6) + '" height="' + h + '" rx="3" fill="' + fill + '"' + (cur ? ' stroke="var(--ink)" stroke-width="2"' : '') + '><title>Minggu ' + w.index + ': ' + num(w.targetKm) + ' km</title></rect>';
      svg += '<text x="' + (x + (bw - 6) / 2) + '" y="' + (H - 8) + '" text-anchor="middle">' + w.index + '</text>';
    });
    return svg + '</svg>';
  }

  function renderPlan() {
    renderPlanForm();
    var wrap = $('plan-weeks');
    if (!state.plan) {
      $('plan-chart').innerHTML = '<p class="muted">Belum ada rencana. Isi formulir untuk menyusun periodisasi.</p>';
      $('plan-summary').textContent = '';
      wrap.innerHTML = '';
      return;
    }
    var pl = state.plan;
    $('plan-chart').innerHTML = planChart();
    $('plan-summary').textContent = P.GOALS[pl.opts.goal].label + ' · ' + pl.weeks.length + ' minggu · puncak ' + num(pl.peakKm) + ' km' + (pl.opts.style === 'kenya' ? ' · gaya Kenya' : pl.opts.style === 'club' ? ' · gaya klub' : '');
    var ad = (pl.adaptations || []).slice().reverse();
    $('adapt-list').innerHTML = ad.length ? ad.map(function (a) {
      var d = DECISION[a.decision];
      return '<li class="row"><span class="mono small">' + fmtDate(a.date) + '</span><span class="pill ' + d[0] + '">' + d[1] + '</span><span>Minggu ' + a.week + ': <span class="mono">' + num(a.fromKm) + ' → ' + num(a.toKm) + ' km</span>' + (a.vdot ? ' · VDOT ' + num(a.vdot) : '') + (a.runDays ? ' · hari lari: ' + a.runDays.map(function (d) { return P.DAY_NAMES[d]; }).join(', ') + ' (long ' + P.DAY_NAMES[a.longDay] + ')' : '') + '</span></li>';
    }).join('') : '<li class="muted small">' + (Object.keys(pl.reviews || {}).length ? 'Semua minggu yang sudah direview berjalan sesuai rencana, jadi volume belum perlu diubah.' : 'Belum ada penyesuaian. Review pertama berjalan otomatis saat minggu berikutnya dimulai.') + '</li>';
    wrap.innerHTML = pl.weeks.map(function (w0, wi) {
      var w = weekView(wi);
      var cur = w.days[0].date <= TODAY && w.days[6].date >= TODAY;
      return '<article class="wk' + (cur ? ' current' : '') + '" id="wk-' + w.index + '">' +
        '<div class="wk-head"><h3>Minggu ' + w.index + '</h3>' +
        '<span class="pill ' + (w.phase === 'taper' ? 'red' : w.phase === 'peak' ? 'amber' : w.phase === 'build' ? 'blue' : 'green') + '">' + PHASE_LABEL[w.phase] + '</span>' +
        (w.cutback ? '<span class="pill grey">Minggu ringan</span>' : '') +
        (cur ? '<span class="pill blue">Minggu ini</span>' : '') +
        '<span class="mono">' + (w.days[0].date ? fmtDate(w.days[0].date) + '–' + fmtDate(w.days[6].date) + ' · ' : '') + num(w.totalKm) + ' km · ' + w.hardPct + '% keras</span>' +
        (pl.reviews && pl.reviews[String(w.index)] ? '<span class="pill ' + DECISION[pl.reviews[String(w.index)].decision][0] + '">Direview · ' + Math.round(pl.reviews[String(w.index)].compliance * 100) + '%</span>' : '') +
        '<button type="button" class="btn ghost sm wk-copy" data-copy="' + wi + '">Salin program</button></div>' +
        '<div class="week" data-wi="' + wi + '">' + w.days.map(function (d) { return dayCell(d, { week: wi }); }).join('') + '</div>' +
        '<div class="wk-detail"></div></article>';
    }).join('');
    wrap.querySelectorAll('.wk').forEach(function (el) { bindWeek(el.querySelector('.week'), el.querySelector('.wk-detail')); });
    wrap.querySelectorAll('[data-copy]').forEach(function (b) { b.addEventListener('click', function () { copyWeek(weekView(Number(b.dataset.copy))); }); });
  }

  var DAY_FULL = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];
  function getRunDays() {
    return Array.prototype.slice.call(document.querySelectorAll('input[name="p-run"]:checked')).map(function (x) { return Number(x.value); });
  }
  function setRunDays(days, longDay) {
    document.querySelectorAll('input[name="p-run"]').forEach(function (x) { x.checked = days.indexOf(Number(x.value)) >= 0; });
    syncLongOptions(longDay);
  }
  /** Pilihan hari long run hanya dari hari lari yang dicentang; tampilkan peran tiap hari. */
  function syncLongOptions(prefer) {
    var days = getRunDays();
    var sel = $('p-long');
    var cur = prefer !== undefined ? Number(prefer) : Number(sel.value);
    if (days.indexOf(cur) < 0) cur = days.indexOf(6) >= 0 ? 6 : days.indexOf(5) >= 0 ? 5 : days[days.length - 1];
    sel.innerHTML = days.map(function (d) { return '<option value="' + d + '"' + (d === cur ? ' selected' : '') + '>' + DAY_FULL[d] + '</option>'; }).join('');
    var msg = $('p-run-msg');
    if (days.length < 3 || days.length > 6) { msg.textContent = 'Pilih 3–6 hari lari. Minimal 1 hari istirahat per minggu.'; msg.className = 'hint err'; return; }
    var roles = P.dayRoles(days, cur);
    var label = { L: 'long run', Q: 'kualitas', Q2: 'kualitas', E: 'easy' };
    msg.className = 'hint';
    msg.textContent = 'Pembagian: ' + days.map(function (d) { return DAY_FULL[d] + ' ' + label[roles[d]]; }).join(' · ') + '. Sesi kualitas dijauhkan dari long run agar ada ≥48 jam pemulihan.';
  }

  function onPlanSubmit(e) {
    e.preventDefault();
    var raceDate = new Date($('p-date').value + 'T12:00:00');
    if (isNaN(raceDate)) return;
    var win = planWindowNow();
    if (!win || win.status === 'past' || win.status === 'too-close') { renderPlanWindow(); toast(win && win.status === 'past' ? 'Tanggal lomba sudah lewat.' : 'Lomba terlalu dekat untuk dibuatkan program.'); return; }
    var weeks = win.weeks;
    var runDays = getRunDays();
    if (runDays.length < 3 || runDays.length > 6) { toast('Pilih 3–6 hari lari.'); return; }
    var opts = {
      goal: $('p-goal').value, weeks: weeks, currentKm: Number($('p-km').value), days: runDays.length, runDays: runDays,
      level: $('p-level').value, longDay: Number($('p-long').value), vdot: profileVdot(state.profile), raceDate: $('p-date').value,
      style: 'mix' // program campuran: standar + format klub + sesi ala Kenya, bergiliran
    };
    opts.startDate = win.start;
    var plan = P.generatePlan(opts);
    plan.opts.startDate = S.dayKey(opts.startDate);
    state.plan = plan; schedWi = null;
    leaveSample();
    save('Rencana tersimpan. Program akan ditinjau & disesuaikan otomatis tiap awal minggu.');
    renderAll();
    var curEl = document.querySelector('.wk.current');
    if (curEl) curEl.scrollIntoView({ block: 'start' });
  }

  // ---------- LOG ----------
  function prefillLog(date) {
    var hit = findDay(date);
    show('log');
    $('l-date').value = date;
    if (hit) {
      $('l-type').value = hit.day.type === 'R' ? 'E' : hit.day.type;
      $('l-km').value = hit.day.km || '';
      $('l-rpe').value = hit.day.type === 'Q' ? 7 : hit.day.type === 'L' ? 4 : 3;
      updateRpe();
      $('l-notes').value = hit.day.title;
    }
    $('l-min').focus();
  }

  function updateRpe() {
    var v = Number($('l-rpe').value);
    $('v-rpe').textContent = v;
    var zone = v <= 4 ? 'intensitas rendah (zona 1)' : v <= 6 ? 'sedang (zona 2, sekitar threshold)' : 'tinggi (zona 3)';
    $('rpe-desc').textContent = RPE_DESC[v] + ' · ' + zone;
  }

  function logChart() {
    var W = 520, H = 200, pl = 34, pr = 40, pb = 24, pt = 10;
    var end = new Date();
    var weeks = [];
    for (var i = 7; i >= 0; i--) {
      var e = S.addDays(end, -7 * i), s = S.addDays(e, -6);
      var a = S.dayKey(s), b = S.dayKey(e);
      var ls = state.logs.filter(function (l) { return l.date >= a && l.date <= b; });
      weeks.push({ label: fmtDate(a), km: ls.reduce(function (x, l) { return x + Number(l.km || 0); }, 0), load: ls.reduce(function (x, l) { return x + S.sessionLoad(l.minutes, l.rpe); }, 0) });
    }
    var maxKm = Math.max(20, Math.ceil(Math.max.apply(null, weeks.map(function (w) { return w.km; })) / 20) * 20);
    var maxLoad = Math.max(400, Math.ceil(Math.max.apply(null, weeks.map(function (w) { return w.load; })) / 400) * 400);
    var bw = (W - pl - pr) / weeks.length;
    var yk = function (v) { return pt + (H - pt - pb) * (1 - v / maxKm); };
    var yl = function (v) { return pt + (H - pt - pb) * (1 - v / maxLoad); };
    var svg = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Kilometer dan beban per minggu, 8 minggu terakhir">';
    for (var g = 0; g <= 4; g++) {
      var v = maxKm / 4 * g;
      svg += '<line class="grid" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + yk(v) + '" y2="' + yk(v) + '"/>' +
        '<text x="' + (pl - 6) + '" y="' + (yk(v) + 4) + '" text-anchor="end">' + Math.round(v) + '</text>' +
        '<text x="' + (W - pr + 6) + '" y="' + (yk(v) + 4) + '">' + Math.round(maxLoad / 4 * g) + '</text>';
    }
    var pts = [];
    weeks.forEach(function (w, i) {
      var x = pl + i * bw + 4;
      svg += '<rect x="' + x + '" y="' + yk(w.km) + '" width="' + (bw - 8) + '" height="' + (H - pb - yk(w.km)) + '" rx="3" fill="var(--track-soft)" stroke="var(--track)"><title>' + w.label + ': ' + num(w.km) + ' km, ' + w.load + ' AU</title></rect>';
      if (i % 2 === 1 || weeks.length < 6) svg += '<text x="' + (x + (bw - 8) / 2) + '" y="' + (H - 8) + '" text-anchor="middle">' + w.label + '</text>';
      pts.push([x + (bw - 8) / 2, yl(w.load)]);
    });
    svg += '<polyline fill="none" stroke="var(--hard)" stroke-width="2" points="' + pts.map(function (p) { return p.join(','); }).join(' ') + '"/>';
    var lp = pts[pts.length - 1];
    svg += '<circle cx="' + lp[0] + '" cy="' + lp[1] + '" r="4" fill="var(--hard)"/>';
    return svg + '</svg>';
  }

  function renderLog() {
    if (!$('l-date').value) $('l-date').value = TODAY;
    updateRpe();
    $('log-chart').innerHTML = logChart();
    var logs = state.logs.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; });
    $('log-count').textContent = logs.length + ' sesi';
    $('sc-log-meta').textContent = logs.length + ' sesi tercatat · ' + (ST && ST.supported() && ST.connected() ? 'Strava terhubung' : 'Strava belum terhubung');
    if (!logs.length) { $('log-table').innerHTML = '<tbody><tr><td class="muted">Belum ada sesi. Catat lari pertama Anda di formulir.</td></tr></tbody>'; return; }
    $('log-table').innerHTML = '<thead><tr><th>Tanggal</th><th>Jenis</th><th class="num">Km</th><th class="num">Menit</th><th class="num">Pace</th><th class="num">RPE</th><th class="num">Beban</th><th>Catatan</th><th></th></tr></thead><tbody>' +
      logs.slice(0, 120).map(function (l) {
        var pace = l.km > 0 ? S.fmtPace(l.minutes * 60 / l.km) : '–';
        var rc = l.rpe >= 7 ? 'red' : l.rpe >= 5 ? 'amber' : 'green';
        return '<tr><td>' + fmtDate(l.date) + '</td><td>' + esc(TYPE_LABEL[l.type] || l.type) + '</td><td class="num mono">' + num(l.km) + '</td><td class="num mono">' + Math.round(l.minutes) + '</td><td class="num mono">' + pace + '</td>' +
          '<td class="num"><label class="rpe-edit ' + rc + '" title="' + (l.rpeEst ? 'RPE ditaksir dari ' + (l.hr ? 'HR' : 'pace') + '. Koreksi bila tidak sesuai.' : 'RPE sesi') + '">' + (l.rpeEst ? '≈' : '') +
          '<select data-rpe="' + esc(l.id) + '" aria-label="RPE sesi ' + fmtDate(l.date) + '">' + RPE_DESC.map(function (_, v) { return '<option' + (v === Number(l.rpe) ? ' selected' : '') + '>' + v + '</option>'; }).join('') + '</select></label></td>' +
          '<td class="num mono">' + S.sessionLoad(l.minutes, l.rpe) + '</td><td>' + (l.source ? '<span class="pill grey src">' + esc(SOURCE_LABEL[l.source] || l.source) + '</span> ' : '') + esc(l.notes || '') + '</td>' +
          '<td><button type="button" class="btn danger sm" data-del="' + esc(l.id) + '" aria-label="Hapus sesi ' + fmtDate(l.date) + '">Hapus</button></td></tr>';
      }).join('') + '</tbody>';
  }

  function onLogSubmit(e) {
    e.preventDefault();
    var sec = S.parseTime($('l-time').value);
    var minutes = sec ? Math.round(sec / 6) / 10 : Number($('l-min').value);
    if (!(minutes > 0)) { toast('Isi durasi (menit) atau waktu tepat.'); return; }
    var date = $('l-date').value;
    state.logs.push({
      id: uid(), date: date, type: $('l-type').value, km: Number($('l-km').value), minutes: minutes, seconds: sec || null,
      rpe: Number($('l-rpe').value), hr: $('l-hr').value ? Number($('l-hr').value) : null, notes: $('l-notes').value.trim()
    });
    leaveSample();
    var msg = 'Sesi tersimpan.';
    if (afterLogChange([date])) msg = 'Sesi tersimpan. Review minggu lalu diperbarui.';
    save(msg);
    $('l-km').value = ''; $('l-min').value = ''; $('l-time').value = ''; $('l-hr').value = ''; $('l-notes').value = '';
    renderAll();
  }

  /**
   * Setelah log berubah: bila ada tanggal di minggu lalu yang sudah direview, review ulang.
   * Lalu jalankan review normal (bila minggu baru belum direview). true bila review berubah.
   */
  function afterLogChange(dates) {
    var prevIdx = weekIdxOf(TODAY) - 1;
    var touched = state.plan && prevIdx >= 0 && (dates || []).some(function (d) { return d && weekIdxOf(d) === prevIdx; });
    var key = touched ? String(state.plan.weeks[prevIdx].index) : null;
    if (touched && state.plan.reviews && state.plan.reviews[key]) { runWeeklyReview(true); return true; }
    return !!runWeeklyReview(false);
  }

  // ---------- IMPOR & SINKRON ----------
  function importCtx() {
    var p = state.profile || {};
    return {
      profile: { age: p.age, rest: p.rest, max: p.max, vdot: profileVdot(p) },
      plannedTypeOn: function (date) { var h = findDay(date); return h ? h.day.type : null; },
      uid: uid,
      ignore: state.ignoredExt || []
    };
  }

  /** Gabungkan aktivitas mentah ke log, review ulang, simpan. Mengembalikan ringkasan teks. */
  function applyImport(raw, label) {
    if (state.sample) {
      // jangan campur aktivitas asli dengan data contoh
      state = emptyState();
    }
    var res = I.merge(state.logs, raw, importCtx());
    state.logs = res.logs;
    var reviewed = afterLogChange(res.added.map(function (l) { return l.date; }));
    var parts = [res.added.length + ' lari baru dari ' + label];
    if (res.duplicate) parts.push(res.duplicate + ' sudah ada');
    if (res.notRun) parts.push(res.notRun + ' bukan lari');
    if (res.invalid) parts.push(res.invalid + ' tidak valid');
    var msg = parts.join(' · ') + '.' + (reviewed ? ' Review mingguan diperbarui.' : '');
    save(msg);
    renderAll();
    return msg;
  }

  var syncing = false;
  async function syncStrava(manual) {
    if (syncing || !ST || !ST.connected()) return null;
    syncing = true;
    renderSync('Menyinkronkan Strava…');
    try {
      var last = ST.lastSync();
      // sinkron pertama: sejak awal rencana (atau 8 minggu); berikutnya mundur 2 hari untuk unggahan terlambat
      var since = last ? new Date(last).getTime() / 1000 - 2 * 86400
        : (state.plan && state.plan.weeks[0].days[0].date ? new Date(state.plan.weeks[0].days[0].date + 'T00:00:00').getTime() / 1000 : Date.now() / 1000 - 56 * 86400);
      var acts = await ST.fetchActivities(since);
      ST.setLastSync(new Date().toISOString());
      var msg = applyImport(acts.map(I.fromStravaApi), 'Strava');
      renderSync(msg);
      return msg;
    } catch (err) {
      var m = /Failed to fetch|NetworkError|Load failed/i.test(err.message)
        ? 'Tidak bisa menghubungi Strava dari halaman ini (jaringan atau halaman tidak di-host). Gunakan versi GitHub Pages, atau impor file.'
        : err.message;
      renderSync(m, true);
      if (manual) toast(m);
      return null;
    } finally {
      syncing = false;
    }
  }

  function renderSync(status, isErr) {
    var box = $('strava-box');
    if (!box || !ST) return;
    if (!ST.supported()) {
      box.innerHTML = '<p class="muted small">Sinkron Strava butuh halaman yang di-host (GitHub Pages atau localhost), bukan file yang dibuka langsung. Untuk sekarang gunakan impor file di sebelah.</p>';
      return;
    }
    if (!ST.connected()) {
      box.innerHTML =
        '<ol class="steps small">' +
        '<li>Buka <a href="https://www.strava.com/settings/api" target="_blank" rel="noopener">strava.com/settings/api</a> dan buat aplikasi (nama bebas, mis. "Weekly Schedule Run pribadi").</li>' +
        '<li>Isi <b>Authorization Callback Domain</b> dengan <code>' + esc(location.hostname) + '</code>.</li>' +
        '<li>Salin <b>Client ID</b> dan <b>Client Secret</b> ke sini, lalu hubungkan.</li></ol>' +
        '<form id="strava-form" class="fields">' +
        '<label class="field"><span>Client ID</span><input id="s-id" inputmode="numeric" required value="' + esc(ST.clientId()) + '"></label>' +
        '<label class="field"><span>Client Secret</span><input id="s-secret" type="password" autocomplete="off" required></label>' +
        '<button class="btn" type="submit">Hubungkan Strava</button></form>' +
        '<p class="hint">Secret disimpan hanya di browser ini dan hanya dipakai untuk menukar token dengan Strava. Aplikasi Strava baru hanya bisa mengakses akun pemiliknya.</p>' +
        (status ? '<p class="small ' + (isErr ? 'err' : 'muted') + '">' + esc(status) + '</p>' : '');
      $('strava-form').addEventListener('submit', function (e) {
        e.preventDefault();
        ST.authorize($('s-id').value, $('s-secret').value);
      });
      return;
    }
    var a = ST.athlete(), last = ST.lastSync();
    box.innerHTML = '<div class="row"><span class="pill green">Terhubung</span><span class="small">' + esc(a && a.name ? a.name : 'Akun Strava') + '</span></div>' +
      '<p class="small muted">Sinkron otomatis setiap aplikasi dibuka. Terakhir: ' + (last ? fmtDate(S.dayKey(new Date(last))) + ', ' + ('0' + new Date(last).getHours()).slice(-2) + ':' + ('0' + new Date(last).getMinutes()).slice(-2) : 'belum pernah') + '.</p>' +
      (status ? '<p class="small ' + (isErr ? 'err' : '') + '">' + esc(status) + '</p>' : '') +
      '<div class="row"><button type="button" class="btn sm" id="strava-sync"' + (syncing ? ' disabled' : '') + '>Sinkron sekarang</button>' +
      '<button type="button" class="btn ghost sm" id="strava-off">Putuskan</button></div>';
    $('strava-sync').addEventListener('click', function () { syncStrava(true).then(function (m) { if (m) toast(m); }); });
    $('strava-off').addEventListener('click', function () { ST.disconnect(); renderSync('Strava diputus. Log yang sudah diimpor tetap ada.'); });
  }

  function onImportFiles(files) {
    var list = Array.prototype.slice.call(files || []);
    if (!list.length) return;
    var raw = [], errors = [];
    var pending = list.length;
    list.forEach(function (f) {
      var fr = new FileReader();
      fr.onload = function () {
        try { raw = raw.concat(I.parseFile(f.name, String(fr.result), { miles: $('imp-miles').checked })); }
        catch (err) { errors.push(err.message); }
        if (--pending === 0) {
          var msg = raw.length ? applyImport(raw, list.length === 1 ? list[0].name : list.length + ' file') : 'Tidak ada aktivitas yang terbaca.';
          $('import-msg').textContent = msg + (errors.length ? ' ' + errors.join(' ') : '');
          toast(msg);
          $('import-files').value = '';
        }
      };
      fr.onerror = function () { errors.push('Gagal membaca ' + f.name); if (--pending === 0) $('import-msg').textContent = errors.join(' '); };
      fr.readAsText(f);
    });
  }

  // ---------- PROFIL ----------
  function renderProfile() {
    var p = state.profile;
    if (p) {
      $('f-name').value = p.name || ''; $('f-age').value = p.age; $('f-rest').value = p.rest; $('f-max').value = p.max || '';
      $('f-dist').value = p.dist; $('f-time').value = p.time;
    }
    var vd = profileVdot(p);
    if (!vd) {
      $('vdot-block').innerHTML = '<p class="muted">Isi data pelari untuk melihat VDOT, pace latihan, zona HR, dan prediksi lomba.</p>';
      ['pace-table', 'hr-table', 'pred-table'].forEach(function (id) { $(id).innerHTML = ''; });
      $('hr-meta').textContent = '';
      return;
    }
    var pc = S.trainingPaces(vd);
    $('vdot-block').innerHTML = '<div class="score"><b>' + num(vd) + '</b><span class="muted">' + (p.vdotOverride ? 'VDOT dari lomba/time trial di log (otomatis)' : 'VDOT dari ' + esc(S.DISTANCES[p.dist].label) + ' ' + esc(p.time)) + '</span></div>';
    var per400 = function (secKm) { return S.fmtTime(secKm * 0.4); };
    $('pace-table').innerHTML = '<thead><tr><th>Zona</th><th class="num">Pace /km</th><th class="num">/400 m</th><th>Tujuan</th></tr></thead><tbody>' + [
      ['E · Easy', S.fmtPace(pc.E.fast) + '–' + S.fmtPace(pc.E.slow), '–', 'Fondasi aerobik, pemulihan, long run'],
      ['M · Marathon', S.fmtPace(pc.M.pace), per400(pc.M.pace), 'Ritme & bahan bakar lomba marathon'],
      ['T · Threshold', S.fmtPace(pc.T.pace), per400(pc.T.pace), 'Menaikkan ambang laktat'],
      ['I · Interval', S.fmtPace(pc.I.pace), per400(pc.I.pace), 'Menaikkan VO2max (rep 3–5 mnt)'],
      ['R · Repetisi', S.fmtPace(pc.R.pace), per400(pc.R.pace), 'Kecepatan & running economy']
    ].map(function (r) { return '<tr><td><b>' + r[0] + '</b></td><td class="num mono">' + r[1] + '</td><td class="num mono">' + r[2] + '</td><td class="small">' + r[3] + '</td></tr>'; }).join('') + '</tbody>';

    var hrMax = p.max || S.hrMaxTanaka(p.age);
    $('hr-meta').textContent = 'HRmax ' + hrMax + (p.max ? ' (terukur)' : ' (Tanaka)') + ' · istirahat ' + p.rest;
    var zc = ['var(--rest)', 'var(--easy)', 'var(--easy)', 'var(--mod)', 'var(--hard)'];
    $('hr-table').innerHTML = '<thead><tr><th>Zona</th><th class="num">% HRR</th><th class="num">BPM</th><th>Setara</th></tr></thead><tbody>' +
      S.hrZones(hrMax, p.rest).map(function (z, i) {
        return '<tr><td><span class="zone-chip" style="background:' + zc[i] + '"></span><b>Z' + z.z + '</b> ' + z.name + '</td><td class="num mono">' + Math.round(z.lo * 100) + '–' + Math.round(z.hi * 100) + '</td><td class="num mono">' + z.bpmLo + '–' + z.bpmHi + '</td><td class="small">Daniels ' + z.daniels + ' · Seiler Z' + z.seiler + '</td></tr>';
      }).join('') + '</tbody>';

    var src = S.DISTANCES[p.dist], srcSec = S.parseTime(p.time);
    $('pred-table').innerHTML = '<thead><tr><th>Jarak</th><th class="num">VDOT</th><th class="num">Riegel</th><th class="num">Pace (VDOT)</th></tr></thead><tbody>' +
      ['5k', '10k', 'half', 'marathon'].map(function (k) {
        var d = S.DISTANCES[k], t = S.predictTime(vd, d.m), rg = S.riegel(srcSec, src.m, d.m);
        return '<tr><td>' + d.label + '</td><td class="num mono">' + S.fmtTime(t) + '</td><td class="num mono">' + S.fmtTime(rg) + '</td><td class="num mono">' + S.fmtPace(t / (d.m / 1000)) + '/km</td></tr>';
      }).join('') + '</tbody>';
  }

  function onProfileSubmit(e) {
    e.preventDefault();
    var p = {
      name: $('f-name').value.trim(), age: Number($('f-age').value), rest: Number($('f-rest').value),
      max: $('f-max').value ? Number($('f-max').value) : null, dist: $('f-dist').value, time: $('f-time').value.trim()
    };
    var sec = S.parseTime(p.time);
    var d = S.DISTANCES[p.dist];
    var vd = sec ? S.vdot(d.m, sec) : null;
    if (!vd || vd < 15 || vd > 90) {
      $('profile-msg').textContent = 'Waktu tidak terbaca atau tidak masuk akal. Tulis seperti 25:30 atau 1:52:10.';
      return;
    }
    state.profile = p;
    leaveSample();
    // perbarui pace di rencana yang ada tanpa mengubah strukturnya
    // hanya minggu ini dan seterusnya; minggu yang sudah lewat & penyesuaian sebelumnya tetap
    if (state.plan) {
      var from = Math.max(0, weekIdxOf(TODAY));
      if (TODAY > state.plan.weeks[state.plan.weeks.length - 1].days[6].date) from = state.plan.weeks.length;
      if (from < state.plan.weeks.length) state.plan = Object.assign({}, state.plan, P.adaptPlan(state.plan, from, { vdot: vd }), { reviews: state.plan.reviews, adaptations: state.plan.adaptations, snapshot: state.plan.snapshot, createdAt: state.plan.createdAt });
    }
    save('Profil tersimpan.');
    $('profile-msg').textContent = 'Tersimpan. VDOT ' + num(vd) + (state.plan ? '; pace di rencana sudah diperbarui.' : '.');
    renderAll();
  }

  // ---------- PUSTAKA ----------
  function topicCard(t, hit) {
    var ev = { Kuat: 'green', Sedang: 'blue', Praktik: 'amber' }[t.evidence];
    return '<article class="topic' + (hit ? ' hit' : '') + '" id="topic-' + t.id + '">' +
      '<div class="topic-meta"><span class="pill grey">' + esc(t.cat) + '</span><span class="pill ' + ev + '">Bukti: ' + esc(t.evidence) + '</span></div>' +
      '<h3>' + esc(t.title) + '</h3><p>' + esc(t.summary) + '</p>' +
      '<details' + (hit ? ' open' : '') + '><summary>Poin kunci &amp; praktik</summary><ul>' + t.points.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' +
      '<p class="label" style="margin-top:12px">Terapkan</p><ul>' + t.practice.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></details>' +
      '<details><summary>Referensi (' + t.refs.length + ')</summary><ul class="refs">' + t.refs.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></details></article>';
  }

  function renderLibrary(hits) {
    var ids = (hits || []).map(function (h) { return h.topic.id; });
    $('topics').innerHTML = K.TOPICS.map(function (t) { return topicCard(t, ids.indexOf(t.id) >= 0); }).join('');
  }

  function onAsk(e) {
    e.preventDefault();
    var q = $('ask-q').value.trim();
    if (!q) return;
    var hits = K.search(q, 3);
    var out = $('answer');
    if (!hits.length) {
      out.innerHTML = '<p class="muted">Belum ada materi yang cocok. Coba kata kunci lain, misalnya: zona 2, taper, cedera, carb loading, cadence, panas.</p>';
      renderLibrary([]);
      return;
    }
    out.innerHTML = '<p class="small muted">Jawaban disusun dari pustaka di bawah (pencocokan kata kunci, bukan AI generatif).</p>' + hits.map(function (h, i) {
      var t = h.topic;
      return '<div class="insight ' + (i === 0 ? 'info' : 'good') + '"><b>' + esc(t.title) + '</b><span>' + esc(t.summary) + '</span>' +
        '<span class="small"><b>Praktik:</b> ' + esc(t.practice[0]) + ' <a href="#topic-' + t.id + '" data-topic="' + t.id + '">Baca selengkapnya</a></span></div>';
    }).join('');
    renderLibrary(hits);
  }

  // ---------- Data ----------
  function leaveSample() {
    if (state.sample) { state.sample = false; $('sample-banner').hidden = true; }
  }

  function exportData() {
    var blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'lintasan-' + TODAY + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    $('data-msg').textContent = 'File ekspor dibuat.';
  }

  function importData(file) {
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var d = JSON.parse(fr.result);
        if (!d || !Array.isArray(d.logs)) throw new Error('format');
        state = Object.assign(emptyState(), d, { sample: false });
        save(); renderAll();
        $('data-msg').textContent = 'Data berhasil diimpor: ' + state.logs.length + ' sesi.';
      } catch (err) {
        $('data-msg').textContent = 'File tidak dikenali. Gunakan file hasil "Ekspor JSON" dari Weekly Schedule Run.';
      }
    };
    fr.readAsText(file);
  }

  // ---------- Init ----------
  function renderAll() {
    viewCache = {};
    $('sample-banner').hidden = !state.sample;
    renderSaveState();
    renderToday();
    renderSchedule();
    renderPlan();
    renderLog();
    renderHistory();
    renderAnalysis();
    renderProfile();
  }

  /**
   * Urutan startup: (1) balasan login Strava, (2) sinkron Strava bila jatuh tempo,
   * (3) review mingguan dengan data terlengkap.
   */
  async function startup(hasCallback, stravaOn) {
    var justConnected = false;
    if (hasCallback) {
      try {
        var r = await ST.handleCallback();
        if (r) { toast(r.msg); renderSync(r.ok ? null : r.msg, !r.ok); justConnected = r.ok; }
      } catch (err) { renderSync(err.message, true); toast(err.message); }
    }
    if (ST && ST.supported() && ST.connected()) {
      var last = ST.lastSync();
      var due = justConnected || !last || Date.now() - new Date(last).getTime() > 30 * 60 * 1000;
      if (due) await syncStrava(justConnected);
    }
    if (runWeeklyReview(false)) { save('Minggu baru: program minggu ini sudah disesuaikan dengan latihan Anda minggu lalu.'); renderAll(); }
  }

  // ---------- Tema terang / gelap ----------
  function applyTheme(dark) {
    var root = document.documentElement;
    if (dark) root.setAttribute('data-theme', 'dark'); else root.removeAttribute('data-theme');
    var b = $('theme-btn');
    if (b) { b.setAttribute('aria-pressed', dark ? 'true' : 'false'); b.setAttribute('aria-label', dark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'); }
    var m = document.querySelector('meta[name=theme-color]');
    if (m) m.setAttribute('content', dark ? '#070b1a' : '#f4f7ff');
  }
  function bindTheme() {
    applyTheme(document.documentElement.getAttribute('data-theme') === 'dark');
    $('theme-btn').addEventListener('click', function () {
      var dark = document.documentElement.getAttribute('data-theme') !== 'dark';
      applyTheme(dark);
      try { localStorage.setItem('wsr.theme', dark ? 'dark' : 'light'); } catch (e) { /* abaikan */ }
    });
  }

  /**
   * Rencana yang dibuat generator versi lama diperbarui otomatis: minggu berjalan dan sesudahnya
   * disusun ulang dengan program campuran terbaru. Minggu yang sudah lewat, volume, review, dan
   * riwayat penyesuaian tidak berubah.
   */
  function upgradePlan() {
    var plan = state.plan;
    if (!plan || state.sample || plan.genVersion === P.GEN_VERSION) return false;
    var last = plan.weeks[plan.weeks.length - 1].days[6].date;
    if (last < TODAY) return false;
    var from = Math.max(0, weekIdxOf(TODAY));
    var vd = profileVdot(state.profile);
    var changes = { style: 'mix' };
    if (vd) changes.vdot = vd;
    state.plan = Object.assign(P.adaptPlan(plan, from, changes), { reviews: plan.reviews, adaptations: plan.adaptations, snapshot: plan.snapshot, createdAt: plan.createdAt });
    return true;
  }

  /**
   * Halaman HTML bisa ter-cache di browser (GitHub Pages ±10 menit). Saat dibuka, cek versi terbaru
   * di server tanpa cache; bila berbeda, muat ulang sekali (dijaga sessionStorage agar tidak berulang).
   */
  function checkForUpdate() {
    var meta = document.querySelector('meta[name=app-version]');
    if (!meta || !window.fetch || !/^https?:$/.test(location.protocol)) return;
    var mine = meta.getAttribute('content');
    fetch(location.pathname + '?_=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.text() : ''; }).then(function (html) {
      var m = /<meta name="app-version" content="([^"]+)"/.exec(html || '');
      if (!m || m[1] === mine) return;
      var key = 'wsr.reloadedFor';
      try { if (sessionStorage.getItem(key) === m[1]) return; sessionStorage.setItem(key, m[1]); } catch (e) { return; }
      location.reload();
    }).catch(function () { /* offline: abaikan */ });
  }

  function init() {
    state = load() || sampleState();
    var upgraded = upgradePlan();
    var stravaOn = ST && ST.supported() && ST.connected();
    var hasCallback = ST && ST.supported() && /[?&](code|error)=/.test(location.search);
    // review mingguan berjalan di akhir startup(), setelah data akun & Strava masuk

    document.querySelectorAll('.tab').forEach(function (t) { t.addEventListener('click', function () { show(t.dataset.view); }); });
    document.addEventListener('click', function (e) {
      var go = e.target.closest('[data-go]');
      if (go) show(go.dataset.go);
      var tp = e.target.closest('[data-topic]');
      if (tp) { e.preventDefault(); var el = $('topic-' + tp.dataset.topic); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    });

    $('clear-sample').addEventListener('click', function () { state = emptyState(); save(); renderAll(); show('profile'); });

    $('ready-form').addEventListener('submit', function (e) {
      e.preventDefault();
      state.readiness[TODAY] = {
        sleepH: Number($('r-sleepH').value), sleepQ: Number($('r-sleepQ').value), soreness: Number($('r-sore').value),
        stress: Number($('r-stress').value), mood: Number($('r-mood').value), rhrDelta: Number($('r-rhr').value),
        pain: document.querySelector('input[name="r-pain"]:checked').value,
        illness: document.querySelector('input[name="r-ill"]:checked').value
      };
      save('Cek kesiapan tersimpan.'); renderToday(); renderSchedule();
    });
    [['r-sleepQ', 'v-sleepQ'], ['r-sore', 'v-sore'], ['r-stress', 'v-stress'], ['r-mood', 'v-mood']].forEach(function (x) {
      $(x[0]).addEventListener('input', function () { $(x[1]).textContent = $(x[0]).value; });
    });

    bindSchedule();
    bindTheme();
    document.querySelectorAll('input[name="hist-u"]').forEach(function (x) { x.addEventListener('change', function () { histUnit = x.value; renderHistory(); }); });
    document.querySelectorAll('input[name="hist-p"]').forEach(function (x) { x.addEventListener('change', function () { histPeriod = Number(x.value); renderHistory(); }); });
    $('plan-form').addEventListener('submit', onPlanSubmit);
    document.querySelectorAll('input[name="p-run"]').forEach(function (x) { x.addEventListener('change', function () { syncLongOptions(); }); });
    $('p-long').addEventListener('change', function () { syncLongOptions(); });
    ['p-date', 'p-goal'].forEach(function (id) { ['change', 'input'].forEach(function (ev) { $(id).addEventListener(ev, renderPlanWindow); }); });
    $('plan-delete').addEventListener('click', function () { state.plan = null; save(); renderAll(); });
    $('log-form').addEventListener('submit', onLogSubmit);
    $('l-rpe').addEventListener('input', updateRpe);
    $('log-table').addEventListener('click', function (e) {
      var b = e.target.closest('[data-del]');
      if (!b) return;
      var gone = state.logs.find(function (l) { return l.id === b.dataset.del; });
      if (gone && gone.extId) state.ignoredExt = (state.ignoredExt || []).concat(gone.extId);
      if (gone) state.deletedLogIds = (state.deletedLogIds || []).concat(gone.id); // agar tidak hidup lagi saat sinkron akun
      state.logs = state.logs.filter(function (l) { return l.id !== b.dataset.del; });
      afterLogChange([gone && gone.date]);
      save('Sesi dihapus.'); renderAll();
    });
    $('log-table').addEventListener('change', function (e) {
      var sel = e.target.closest('[data-rpe]');
      if (!sel) return;
      var l = state.logs.find(function (x) { return x.id === sel.dataset.rpe; });
      if (!l) return;
      l.rpe = Number(sel.value); l.rpeEst = false;
      afterLogChange([l.date]);
      save('RPE diperbarui.'); renderAll();
    });
    $('profile-form').addEventListener('submit', onProfileSubmit);
    $('ask-form').addEventListener('submit', onAsk);
    $('export-btn').addEventListener('click', exportData);
    $('import-file').addEventListener('change', function (e) { if (e.target.files[0]) importData(e.target.files[0]); });
    $('reset-btn').addEventListener('click', function () { $('reset-confirm').hidden = false; });
    $('reset-no').addEventListener('click', function () { $('reset-confirm').hidden = true; });
    $('reset-yes').addEventListener('click', function () {
      state = emptyState(); save(); $('reset-confirm').hidden = true; renderAll();
      $('data-msg').textContent = 'Semua data dihapus.';
    });

    $('import-files').addEventListener('change', function (e) { onImportFiles(e.target.files); });
    var drop = $('import-drop');
    ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function () { drop.classList.remove('over'); }); });
    drop.addEventListener('drop', function (e) { e.preventDefault(); onImportFiles(e.dataTransfer.files); });

    renderAll();
    renderSync();
    checkForUpdate();
    if (upgraded) save('Program diperbarui ke versi terbaru: lebih variatif & ada speed tiap minggu. Minggu yang sudah lewat tidak diubah.');
    startup(hasCallback, stravaOn);
    renderLibrary([]);
    show((location.hash || '#today').slice(1));
  }

  init();
})();
