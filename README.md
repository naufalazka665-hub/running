# Weekly Schedule Run: jadwal lari mingguan pribadi

Website statis (HTML/CSS/JS murni, tanpa build dan tanpa server) untuk **merencanakan latihan lari** dengan tampilan **blok mingguan**. Dipakai pribadi: tanpa akun, data tersimpan di browser. Semua saran diturunkan dari literatur sport science dan bisa ditelusuri ke referensinya.

**Online:** <https://naufalazka665-hub.github.io/running/>

Situs disajikan GitHub Pages dari branch `gh-pages`. Setelah mengubah `main`, perbarui situs dengan `git push origin main:gh-pages`.

**Saat merilis perubahan:**
- Naikkan `?v=` pada tag CSS/JS **dan** `<meta name="app-version">` di `index.html`. Situs mengecek versi itu saat dibuka; bila HTML di browser masih versi lama, halaman dimuat ulang sekali otomatis.
- Bila isi sesi atau generator berubah, naikkan juga `GEN_VERSION` di `js/plan.js`. Rencana tersimpan di browser pengguna lalu otomatis disusun ulang mulai minggu berjalan, sedangkan minggu lampau, volume, review, dan log tidak berubah.

## Fitur

| Bagian | Isi | Dasar ilmiah |
|---|---|---|
| **Minggu ini** (halaman utama) | Blok Senin–Minggu per minggu (geser ‹ ›): jenis sesi berwarna, km, perkiraan durasi, zona & RPE, status (selesai/dipindah/terlewat). Detail sesi, ringkasan minggu, laporan mingguan, cek kesiapan pagi (sesi hari ini disesuaikan), ekspor .ics ke Google Calendar | Daniels 2014, Seiler 2010, Hooper 1995, Meeusen 2013 |
| **Riwayat** | Rekap lari terakhir. **Performa per periode (mingguan/bulanan):** kartu periode lengkap terakhir vs sebelumnya; grafik km + garis pace; tabel km, lari, waktu, pace (Δ), HR, EF aerobik, beban sRPE, distribusi intensitas, lari terpanjang, pace terbaik ≥5 km. Juga performa terbaik 5K–marathon, tren VDOT per bulan, analisis beban, dan rekap per minggu dengan blok harian | Daniels & Gilbert 1979, Foster 2001, Seiler 2010 |
| **Rencana** | Generator periodisasi Base → Build → Peak → Taper untuk 5K/10K/HM/marathon, 3–6 hari/minggu; durasi otomatis dari tanggal lomba (minggu ini s.d. minggu lomba, maks 24 minggu, peringatan bila terlalu singkat) | Issurin 2010, Mujika 2018, Seiler 2010, Bosquet 2007, Daniels 2014 |
| **Log** (dibuka dari Profil) | Sinkron Strava, impor file, catat sesi dengan session-RPE; grafik km & beban 8 minggu; tabel semua sesi | Foster 2001 |
| **Profil & zona** | VDOT, pace E/M/T/I/R, zona HR Karvonen, prediksi lomba (VDOT & Riegel) | Daniels & Gilbert 1979, Tanaka 2001, Karvonen 1957, Riegel 1981 |
| **Pustaka sains** (dibuka dari Profil) | 16 topik (fisiologi, 80/20, model latihan Kenya, taper, cedera, kekuatan, nutrisi, panas tropis, pacing, dll.) dengan tingkat bukti & referensi jurnal, plus pencarian | lihat `js/knowledge.js` |

### Speed setiap minggu
Setiap minggu dijamin punya unsur kecepatan di luar pemanasan: strides, sprint tanjakan, rep 100–400 m, 30/30, atau 1 mnt all-out. Bila sesi minggu itu belum memuatnya, satu easy run (bukan hari setelah atau sebelum sesi berat) diberi tambahan bergiliran: strides, 8×200 m, sprint tanjakan, atau 6×150 m. Tambahan ini tetap menghormati batas intensitas 25%; bila sudah mepet, yang dipakai strides.

### Program campuran otomatis
Tidak ada pilihan gaya: setiap rencana baru otomatis mencampur tiga sumber, bergiliran per minggu sesuai fase:
- **Pustaka standar** (Daniels/Seiler)
- **Format klub pelatih:** track tempo + 1 mnt all-out, 2×4 km + 1,2 km, long run dengan 6–8×1 km tempo
- **Sesi ala Kenya:** fartlek 1/1, track pace lomba dengan pemulihan pendek, tempo, progression, long run progresif, recovery "pole pole"

Ada satu hari strength & teknik bila tersedia ≥2 hari tanpa lari; bila tidak, latihan ini jadi catatan di recovery run. Porsi intensitas ≤25%, dan dua sesi kunci dalam seminggu tidak pernah dari keluarga yang sama. Rencana lama bergaya standar, Kenya, atau klub tetap berjalan sesuai gayanya.

### Program variatif
Generator memakai pustaka ±40 format sesi yang dirotasi tiap minggu (tanpa acak, jadi rencana tetap konsisten saat diadaptasi):
- **VO2max:** 1 km, 800 m, 1,2 km, piramida, tanjakan 90 dtk.
- **Threshold:** cruise 1 km, 2–3 km rep, 2×4 km + cutdown, tempo kontinu, cutdown 4-3-2-1, tempo negative split.
- **Spesifik lomba** per jarak, misalnya 3×5 km @HM, 2×6 km @HM, simulasi pacing HM, 5×2 km @10K, 2×8 km @M.
- **Kecepatan:** 200/300/400 m.
- **Base**, kecepatan bertahap:
  - Base awal: sprint tanjakan, 8–10×200 m, strides 10×100 m, 6–8×45 dtk tanjakan.
  - Base lanjut: fartlek 2-1-30, Mona fartlek, 12–20×30/30, fartlek piramida, 6×400 m, fartlek Kenya, tempo pendek 15–20 mnt.
  - Minggu ringan memakai format ringan saja.
- **Aerobik:** progression run, steady state.
- **Long run:** santai, progresif, fast finish, surges, selang-seling, blok M/HM.

Format sesi diskalakan dengan volume mingguan. Porsi intensitas dijaga ≤25%: bila lewat, sesi kunci kedua lalu long run diturunkan. Easy run mencantumkan batas atas pace agar tidak masuk zona abu-abu.

### Gaya klub (format pelatih)
Pilihan ketiga di **Rencana → Gaya latihan** meniru format program klub (contoh: HM JRF 2026). Kerangka mingguannya:
- **Track session**, satu per minggu, dengan format berganti:
  - Build: 2×3,2 km + 1 mnt all-out, 3×3 km, 5 + 3 + 2 km, 2×4 km + 1,2/2 km
  - Peak: tempo 7 km, 2×4 km, 3×3 km race pace
  - Taper: 3×1,6 km, 4×1 km race pace + strides
- **Strength & teknik** di hari tanpa lari: drills, kekuatan, dan core.
- **Recovery run** dan **easy run**.
- **Long run berstruktur**: easy + 6–8×1 km tempo, blok 6–10 km tempo, MAX LR, dan 6 km tempo/race pace + 2 km all-out saat taper.

Setiap sesi memakai WU 20 mnt jogging + drills dan CD flexibility. Skala Grup A/B/C mengikuti level (lanjut/menengah/pemula). Program ≤12 minggu langsung masuk format build. Porsi intensitas maksimal 32%; bila lewat, long run dibuat santai.

### Hari lari pilihan pelari
Pelari mencentang 3–6 hari yang bisa dipakai lari (mis. Sen, Rab, Jum, Min) dan memilih hari long run di antaranya. Coach membagi peran secara otomatis: long run di hari pilihan, 1–2 sesi kualitas ditempatkan sejauh mungkin dari long run dan satu sama lain (hindari sehari setelah long run, ≥48 jam antar sesi keras), sisanya easy.

**Belajar dari kebiasaan pelari:** saat review awal minggu, coach membaca hari-hari yang benar-benar dipakai lari minggu lalu. Kalau berbeda dari jadwal (mis. jadwal Sen, Rab, Kam, Sab, Min tetapi pelari lari Sel, Kam, Jum, Sab, Min), minggu ini dan seterusnya disusun ulang di hari pelari. Long run pindah ke hari lari terpanjang. Volume, fase, dan tanggal lomba tidak berubah. Minggu dengan <3 hari lari tidak dipakai sebagai pola, dan pelari yang lari 7 hari tetap disisakan 1 hari istirahat.

### Jadwal minggu berjalan mengikuti log
Setiap kali log berubah, minggu ini disusun ulang (rencana tersimpan tidak diubah, jadi menghapus/mengoreksi log ikut mengembalikan jadwal):
- Log dicocokkan ke sesi: hari & jenis sama → jenis sama ±2 hari → hari sama; selebihnya "lari tambahan". Sesi yang dikerjakan di hari lain tampil di hari dikerjakannya.
- Long run & sesi kualitas yang terlewat dijadwalkan ulang ke hari lari yang masih kosong; easy yang terlewat **tidak** ditumpuk.
- Penempatan dicari menyeluruh dengan biaya: membuang sesi (long > kualitas > easy), dua hari keras berturut-turut yang tidak ada di rencana awal (lebih mahal daripada membuang satu sesi kualitas), dan perpindahan dari jadwal semula.
- Minggu lomba tidak disusun ulang.
- Setiap perubahan dijelaskan di panel "Program minggu ini" (mis. "Threshold dipindah dari Selasa ke Kamis").

### Rencana adaptif (update otomatis tiap minggu)
Semua data tersimpan otomatis (indikator "Tersimpan otomatis" di kanan atas). Saat Anda membuka aplikasi di minggu baru, coach me-review minggu sebelumnya lalu menyusun ulang minggu ini dan sisa rencana:

| Kondisi minggu lalu | Keputusan | Minggu ini |
|---|---|---|
| Kepatuhan ≥85%, RPE easy ≤4, readiness baik | **Lanjut** | sesuai rencana |
| Kepatuhan 60–85%, RPE easy ≥5, ≥3 hari kuning, atau sempat sakit | **Tahan** | min(rencana, maks(km terlaksana, 85% target)) |
| Kepatuhan <60%, ≥2 hari merah, atau nyeri tajam | **Turunkan** | min(rencana, maks(km terlaksana, 60% target) × 1,1) |
| Lomba/time trial tercatat dengan waktu lebih cepat | **VDOT naik** | semua pace diperbarui |

Sisa rencana dihitung ulang dari volume baru (naik maks 10%/minggu, fase & minggu ringan tetap, tanggal lomba tetap). Minggu yang sudah lewat tidak diubah. Bila Anda baru mencatat sesi minggu lalu setelah review berjalan, review diulang otomatis. Program tiap minggu bisa disalin sebagai teks (catatan/WhatsApp).

### Impor otomatis Strava & Garmin
- **Strava (otomatis):** hubungkan sekali di tab Log, lalu setiap kali aplikasi dibuka, lari baru disinkronkan sebelum review mingguan berjalan. Garmin, Coros, Suunto, dan Apple Watch ikut masuk bila jamnya tersinkron ke Strava.
  1. Buat aplikasi di <https://www.strava.com/settings/api>.
  2. Isi *Authorization Callback Domain* dengan domain tempat Weekly Schedule Run di-host (mis. `username.github.io` atau `localhost`).
  3. Masukkan Client ID & Client Secret di tab Log → Hubungkan Strava.
  - Tanpa server, Client Secret disimpan di browser Anda. Ini wajar untuk pemakaian pribadi; untuk aplikasi multi-pengguna, pindahkan penukaran token ke server.
  - Hanya berjalan di halaman yang di-host (GitHub Pages/localhost), tidak dari file yang dibuka langsung.
- **Garmin:** API resmi Garmin Connect hanya untuk mitra bisnis. Jalur yang tersedia: sambungkan Garmin Connect ke Strava (otomatis), atau impor *Activities.csv*, TCX, atau GPX dari Garmin Connect.
- **Impor file:** Garmin Activities.csv, Strava activities.csv (ekspor akun), GPX, TCX. File .FIT belum didukung.
- Hanya aktivitas lari yang diimpor. Duplikat (impor ulang, lari yang sama dari dua sumber, atau sudah dicatat manual) dilewati, dan aktivitas yang Anda hapus tidak diimpor ulang.
- RPE ditaksir dari HR rata-rata (%HRR) atau pace terhadap zona VDOT, ditandai ≈, dan bisa dikoreksi langsung di tabel.

### Data & privasi
Tidak ada akun dan tidak ada server: profil, rencana, log, dan cek kesiapan tersimpan di `localStorage` browser yang dipakai. Konsekuensinya, data **tidak otomatis pindah** ke HP/laptop lain. Pakai **Profil → Ekspor JSON** untuk cadangan rutin, lalu **Impor JSON** di perangkat lain bila perlu. Token Strava juga disimpan per browser.

### Aturan coach yang diterapkan
- Volume naik maks ~10%/minggu, minggu ringan (−20%) tiap minggu ke-4.
- Sesi keras dibatasi: T ≤10%, I ≤8%, R ≤5% volume mingguan (Daniels).
- ±80% volume di intensitas rendah; easy run tidak pernah lebih panjang dari long run.
- Taper 1–3 minggu (sesuai jarak), volume turun 40–60%, intensitas dipertahankan.
- Tidak ada sesi kualitas 3 hari sebelum lomba.
- Peringatan: lonjakan volume >30% (Nielsen 2014), monotony >2 (Foster 1998), ACWR >1,5 (dengan catatan kritik Impellizzeri 2020), terlalu banyak intensitas sedang, tanpa hari istirahat, dua sesi keras berturut-turut.
- Tanda bahaya: nyeri tajam/terlokalisasi atau gejala sakit di bawah leher → istirahat.

## Menjalankan

Buka `index.html` langsung di browser, atau:

```bash
npm start            # http://localhost:8080 (perlu untuk sinkron Strava lokal)
npm test             # unit test: rumus VDOT, generator rencana (standar & gaya Kenya), durasi dari tanggal lomba, hari lari, penyesuaian jadwal dari log, rencana adaptif, coach, importer, jadwal/.ics, pustaka
```

Situs statis tanpa build: GitHub Pages menyajikan branch `gh-pages` apa adanya (lihat alamat di atas).

Data disimpan di `localStorage` browser; gunakan Ekspor/Impor JSON di tab Profil untuk cadangan. Saat pertama dibuka, aplikasi memuat **data contoh** yang bisa dihapus dengan satu klik.

## Struktur

```
index.html          kerangka halaman
css/style.css       tema terang
js/science.js       rumus murni: VDOT, pace, HR, sRPE, monotony, ACWR
js/plan.js          generator rencana berperiodisasi
js/coach.js         readiness, penyesuaian sesi, analisis log
js/knowledge.js     pustaka materi + pencarian
js/schedule.js      jadwal mingguan: perkiraan durasi, ringkasan minggu, ekspor kalender .ics
js/history.js       riwayat & performa: ringkasan periode, rekap mingguan, best effort, tren VDOT
js/importers.js     parser Strava/Garmin CSV, Strava API, GPX, TCX + taksiran RPE & dedup
js/strava.js        OAuth & sinkron Strava dari browser
js/app.js           UI & penyimpanan
tests/              node:test
```

## Batasan

Weekly Schedule Run adalah alat edukasi, bukan pengganti dokter, fisioterapis, atau pelatih bersertifikat. Rumus HRmax berbasis usia meleset ±10 bpm; ACWR bukan prediktor cedera yang valid; pencarian pustaka memakai kata kunci, bukan AI generatif.
