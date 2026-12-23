/**
 * Weekly Schedule Run · Jadwal mingguan
 * Helper murni (tanpa DOM): perkiraan durasi sesi, ringkasan minggu, dan ekspor kalender (.ics).
 */
(function (root) {
  'use strict';

  // Pace cadangan bila VDOT belum diisi (detik/km): easy ±6:30, bagian keras ±5:30.
  var FALLBACK = { easy: 390, hard: 330, race: 360 };

  function easyPace(paces) {
    return paces && paces.E ? (paces.E.slow + paces.E.fast) / 2 : FALLBACK.easy;
  }

  /** Pace lomba sesuai jarak (km) bila ada VDOT. */
  function racePace(km, paces) {
    if (!paces) return FALLBACK.race;
    if (km > 30) return paces.M.pace;
    if (km > 15) return paces.HM.pace;
    if (km > 7) return paces['10K'].pace;
    return paces['5K'].pace;
  }

  /**
   * Perkiraan durasi (menit) satu sesi rencana.
   * E/L: seluruh jarak di pace easy (bagian M di long run memakai pace maraton).
   * Q: bagian keras di pace threshold, sisanya (pemanasan, pendinginan, recovery) di pace easy.
   * Ini perkiraan untuk blok kalender, bukan target.
   */
  function estimateMinutes(day, paces) {
    if (!day || !(Number(day.km) > 0) || day.type === 'R') return 0;
    var km = Number(day.km), hard = Math.min(Number(day.hardKm) || 0, km);
    var e = easyPace(paces), sec;
    if (day.type === 'RACE') sec = km * racePace(km, paces);
    else if (day.type === 'Q') sec = (km - hard) * e + hard * (paces ? paces.T.pace : FALLBACK.hard);
    else if (day.type === 'L') sec = (km - hard) * e + hard * (paces ? paces.M.pace : FALLBACK.hard);
    else sec = km * e;
    return Math.round(sec / 60 / 5) * 5 || 5;
  }

  function fmtDuration(min) {
    if (!min) return '';
    var h = Math.floor(min / 60), m = min % 60;
    return h ? h + ' j' + (m ? ' ' + m + ' mnt' : '') : m + ' mnt';
  }

  /** Ringkasan satu minggu (pakai tampilan yang sudah disesuaikan log bila ada). */
  function summarize(week, paces) {
    var s = { runs: 0, quality: 0, longKm: 0, km: 0, minutes: 0 };
    week.days.forEach(function (d) {
      if (d.type === 'R' || !(Number(d.km) > 0)) return;
      if (d.status === 'rescheduled' || d.status === 'elsewhere' || d.status === 'missed') return;
      s.runs++;
      if (d.type === 'Q' || d.type === 'RACE') s.quality++;
      if (d.type === 'L') s.longKm = Math.max(s.longKm, Number(d.km));
      s.km += Number(d.km);
      s.minutes += estimateMinutes(d, paces);
    });
    s.km = Math.round(s.km * 10) / 10;
    return s;
  }

  // ---------- iCalendar (RFC 5545) ----------
  function icsEscape(s) {
    return String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  }
  /** Lipat baris > 75 oktet (UTF-8) sesuai RFC 5545 §3.1. */
  function fold(line) {
    var out = [], cur = '', bytes = 0;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      var code = line.charCodeAt(i);
      if (code >= 0xD800 && code <= 0xDBFF && i + 1 < line.length) { ch += line[++i]; }
      var b = unescape(encodeURIComponent(ch)).length;
      if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; }
      cur += ch; bytes += b;
    }
    out.push(cur);
    return out.join('\r\n ');
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function localStamp(dateKey, hhmm, addMin) {
    var p = hhmm.split(':');
    var d = new Date(Date.UTC(+dateKey.slice(0, 4), +dateKey.slice(5, 7) - 1, +dateKey.slice(8, 10), +p[0], +p[1] + (addMin || 0)));
    return d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + 'T' + pad(d.getUTCHours()) + pad(d.getUTCMinutes()) + '00';
  }
  function utcStamp(date) {
    return date.getUTCFullYear() + pad(date.getUTCMonth() + 1) + pad(date.getUTCDate()) + 'T' + pad(date.getUTCHours()) + pad(date.getUTCMinutes()) + pad(date.getUTCSeconds()) + 'Z';
  }

  /**
   * events: [{ date:'YYYY-MM-DD', minutes, title, desc }]
   * opts: { time:'05:30', now: Date, name }
   * Waktu ditulis "floating" (tanpa zona) sehingga mengikuti zona waktu kalender pengguna.
   * UID stabil per tanggal: impor ulang di kalender yang mendukung UID akan memperbarui, bukan menggandakan.
   */
  function buildICS(events, opts) {
    opts = opts || {};
    var time = /^\d{1,2}:\d{2}$/.test(opts.time || '') ? opts.time : '05:30';
    var stamp = utcStamp(opts.now || new Date());
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Weekly Schedule Run//ID', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
      'X-WR-CALNAME:' + icsEscape(opts.name || 'Weekly Schedule Run · latihan lari')];
    events.forEach(function (ev) {
      var dur = Math.max(15, ev.minutes || 30);
      lines.push('BEGIN:VEVENT',
        'UID:' + ev.date + '-lari@lintasan',
        'DTSTAMP:' + stamp,
        'DTSTART:' + localStamp(ev.date, time),
        'DTEND:' + localStamp(ev.date, time, dur),
        'SUMMARY:' + icsEscape(ev.title),
        'DESCRIPTION:' + icsEscape(ev.desc || ''),
        'CATEGORIES:Lari',
        'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.map(fold).join('\r\n') + '\r\n';
  }

  /** Ubah hari-hari rencana menjadi event kalender. Hari istirahat & sesi yang sudah lewat/terlaksana dilewati. */
  function toEvents(weeks, paces, fromDate) {
    var ev = [];
    weeks.forEach(function (w) {
      w.days.forEach(function (d) {
        if (!d.date || d.type === 'R' || d.type === 'X' || !(Number(d.km) > 0)) return;
        if (fromDate && d.date < fromDate) return;
        if (d.status && d.status !== 'pending') return;
        var min = estimateMinutes(d, paces);
        ev.push({
          date: d.date, minutes: min,
          title: '🏃 ' + d.title + ' · ' + String(d.km).replace('.', ',') + ' km',
          desc: (d.zone ? d.zone + (d.rpe ? ' · RPE ' + d.rpe : '') + '\n' : '') + (d.desc || '') + '\n\nMinggu ' + w.index + ' · perkiraan ' + fmtDuration(min) + '. Jadwal bisa berubah setelah review mingguan; unduh ulang dari Weekly Schedule Run bila perlu.'
        });
      });
    });
    return ev;
  }

  var api = { estimateMinutes: estimateMinutes, fmtDuration: fmtDuration, summarize: summarize, buildICS: buildICS, toEvents: toEvents, fold: fold, icsEscape: icsEscape };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Schedule = api;
})(typeof window !== 'undefined' ? window : this);
