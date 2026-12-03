# Pemantau antriyuk.id

Menyentuh [antriyuk.id](https://antriyuk.id) berkala dan mengirim pesan Telegram
kalau situsnya tidak menjawab.

Pemeriksanya jalan di **Cloudflare Workers** — [`worker/`](worker/).

Dari 12 Sep sampai 3 Des 2026 pekerjaan itu dipegang GitHub Actions. Keduanya
sempat jalan berdampingan selama 25 jam, dan hasilnya tidak perlu minggu
pengukuran yang semula direncanakan:

| | letak | diminta | diberi | |
|---|---|---|---|---|
| **sekarang** | Cloudflare Workers | 288/hari | **306 dari 306** | 100,0% |
| pensiun 3 Des 2026 | GitHub Actions | 288/hari | **1** | 0,33% |

Jendelanya sama persis: 2 Des 09.30Z – 3 Des 10.55Z. Workflow GitHub-nya
dimatikan hari itu juga (`state: disabled_manually`), berkasnya ditinggal utuh
sebagai riwayat dan cadangan yang bisa dihidupkan lagi.

## 🚨 Kenapa pindah: cron GitHub jalan 0,9% dari yang diminta

`*/5` meminta **288 jalan sehari**. Diukur dari seluruh riwayat yang masih
disimpan GitHub:

| Jendela | Jalan/hari |
|---|---|
| 12–16 Sep 2026 | 89,4 |
| 18 Sep – 4 Nov 2026 | 5,4 |
| 15 Okt – 5 Nov 2026 | 5,5 |
| 5 Nov – 26 Nov 2026 | 3,6 |
| 26 Nov – 3 Des 2026 | **2,7** |

Jarak tengah antar-jalan di akhir hidupnya beberapa jam. Jadi "tahu dalam 5
menit" tidak pernah benar untuk pemantau ini; yang benar "tahu dalam beberapa
jam, kadang sehari".

🚨 Dan rekor jarak terpanjangnya **pecah terus**, empat kali dalam sebulan:

```
10,0 jam  →  14,25 jam  →  21,2 jam  →  22,45 jam  →  24,54 jam
(18 Sep–4 Nov)  (5 Nov)    (1–2 Des)    (1–2 Des)    (2–3 Des)
```

Itulah sebabnya menaikkan ambang alarm pengawasnya adalah lomba yang kalah:
tiap angka yang diturunkan dari data terukur dilewati beberapa hari kemudian.

### Yang sudah dicoba dan TIDAK menolong: mendorong repo

Dugaan sampai 5 Nov 2026 adalah GitHub menurunkan prioritas jadwal di repo yang
diam. Percobaannya ditulis terlebih dulu: kalau frekuensinya pulih sesudah repo
didorong, dugaan itu benar.

**Tidak pulih. Justru turun terus** — 5,5 → 3,6 → 2,7 di tiga jendela yang
masing-masing dimulai dengan satu dorongan. Denyut otomatisnya sendiri bekerja
persis seperti dirancang (`pushed_at` 26 Nov 2026, tepat 21 hari sesudah yang
sebelumnya, didorong bot tanpa tangan).

🚨 Jadi ada **dua kerusakan terpisah**, dan denyut cuma menyembuhkan satu. Ia
mencegah jadwalnya **dimatikan**. Ia tidak berpengaruh sama sekali pada seberapa
sering jadwal itu **dijalankan**. Menggabungkan keduanya jadi satu dugaan adalah
kekeliruan yang bertahan hampir sebulan.

## 🚨 GitHub mematikan jadwal sesudah 60 hari repo diam

Terjadi **5 November 2026**: surel "workflow has been disabled" sesudah repo
tepat 61 hari tanpa dorongan. Pemantauannya berhenti tanpa satu pun peringatan —
bentuk kegagalan yang persis sama dengan yang ia ada untuk mencegahnya. Pemantau
yang bisu terlihat sama persis seperti situs yang sehat.

Sejak itu workflow-nya mendorong `denyut.txt` sendiri tiap 21 hari. **Berkas itu
tidak dibaca program mana pun** — ia ada semata supaya jam 60 hari tidak pernah
sampai. Jangan dihapus karena mengira sampah.

Sepanjang 49 hari ia setengah buta, produksi ternyata bersih: 0 kegagalan unit,
0 keluar tak bersih, 0 `connection refused`, 0 jawaban 5xx dari Caddy. Beruntung,
bukan aman.

## Yang diperiksa — sama di kedua pemeriksa

| Alamat | Syarat lulus |
|---|---|
| `antriyuk.id/` | HTTP 200 **dan** memuat "Coba gratis" |
| `antriyuk.id/masuk` | HTTP 200 **dan** memuat "Antri Yuk" |

Memeriksa **isinya**, bukan cuma kode 200. Padam total 17 Okt 2026 menjawab 200
dengan halaman rusak — pemantau kode-status akan melewatkan kerusakan terbesar
yang pernah terjadi. Kalau suatu hari pemantau ini diganti layanan uptime siap
pakai, penanda isi itu wajib ikut pindah.

Tiga percobaan berjeda 10 detik sebelum menyimpulkan mati, supaya satu gangguan
jaringan tidak jadi peringatan palsu. Peringatan palsu yang sering datang membuat
orang berhenti membacanya, dan itu lebih berbahaya daripada tidak punya
pemantauan sama sekali.

## Pemeriksa baru: Cloudflare Workers

Kode dan alasan tiap keputusan ada di [`worker/`](worker/). Ringkasnya:

- cron `*/5` UTC, dan berbeda dengan GitHub ia memang dijalankan;
- keadaan antar-jalan di Workers KV — 288 tulisan/hari, batas gratisnya 1.000;
- **peredam**, yang versi GitHub sama sekali tidak punya. Pada 5 menit sekali,
  pemantau tanpa peredam mengirim 288 pesan sehari selama gangguan, dan yang
  terjadi berikutnya adalah orangnya mematikan notifikasi bot itu.

| Aturan peredam | Kenapa |
|---|---|
| 🔴 diulang paling sering 30 menit | lihat di atas |
| 🟢 cuma kalau 🔴 pernah **terkirim** | "normal lagi" tanpa pasangannya bikin yang baca mencari peringatan yang tidak pernah ada |
| kirim gagal → jejak **tidak maju** | jejak yang terlanjur maju = peringatan hilang diam-diam |
| id grup ditolak mentah | grup "Claude Azdi" itu forum; pesan tanpa `message_thread_id` mendarat di topik General dan tidak pernah dibaca |

Keputusannya dipisah jadi fungsi murni `putusan()` supaya bisa diuji tanpa
jaringan dan tanpa menunggu 30 menit: 11 uji, dan tiap aturan di tabel itu
disabotase satu per satu untuk membuktikan ujinya menggigit.

```
cd worker && npm run uji
```

### Titik keadaan, dan siapa yang mengawasi pengawasnya

`GET /` di Worker-nya memulangkan kapan ia terakhir berdenyut. Itu bukan hiasan:
**pemantau yang berhenti jalan terlihat persis sama seperti situs yang sehat**,
dan itu sudah terjadi dua kali di proyek ini.

```json
{"denyut":"2026-12-03T11:00:25.336Z","basiDetik":58,"bermasalah":false,
 "rusakSejak":null,"jalan":307,"sekarang":"2026-12-03T11:01:23.541Z"}
```

Yang membacanya: `jaga-pemantau.sh` di VPS (sumbernya di repo `antriyuk`,
`deploy/`), tiap 15 menit. Diam lebih dari 30 menit pada dua pemeriksaan
berturut → japri Telegram. Jadi pemantau yang mati ketahuan dalam ~45–60 menit;
waktu ia masih mengawasi jadwal GitHub, angka itu 20–21 jam.

🚨 Skrip itu menghitung umur denyut dari **jam VPS sendiri**, bukan dari
`basiDetik` yang dikirim Worker. Alasannya satu dan tidak boleh dibalik:
jawaban yang dilayani dari cache membekukan `denyut` **dan** `sekarang`
berbarengan, jadi `basiDetik` buatan Worker tetap terlihat kecil selamanya.
Diuji dengan sengaja — jawaban beku 40 menit yang mengaku `basiDetik: 0` tetap
memicu alarm, lengkap dengan catatan "jawabannya mungkin dari cache".

⚠️ Yang masih terbuka: kalau Worker-nya hidup tapi **pengirimannya** yang rusak
(token dicabut, bot diblokir), titik ini tetap bilang sehat — `bermasalah` cuma
maju kalau kirimnya berhasil. Belum ada yang menutup itu.

Tidak ada rahasia di jawabannya, jadi titik itu boleh terbuka.

### Tombol uji

`GET /?uji=<rahasia>` mengirim satu pesan percobaan lewat **fungsi pengirim yang
sama persis** dengan jalur peringatan. Tombol uji yang punya jalur kirim sendiri
tidak membuktikan apa pun tentang jalur yang sebenarnya dipakai.

🚨 Ia keluar **sebelum** pohon keputusan dan tidak menyentuh keadaan sama sekali.
Versi awal `jaga-pemantau.sh` dulu ikut menulis — akibatnya jalan sehat
berikutnya mengirim 🟢 atas kerusakan yang tidak pernah ada, dan peredamnya ikut
terpasang sehingga kerusakan sungguhan pada jam yang sama ikut dibungkam. Tombol
uji yang bisa membungkam alarmnya sendiri bukan tes, itu lubang.

Rahasianya ada supaya titik itu tidak bisa dipakai orang asing membanjiri
Telegram. Setel ulang kapan saja:

```
openssl rand -hex 16 | npx wrangler secret put RAHASIA_UJI
```

## Kenapa repo ini terpisah, dan kenapa publik

**Terpisah** karena pemantau tidak boleh tinggal di mesin yang dipantau. Kalau ia
jalan di VPS Antri Yuk, ia mati bersama VPS itu dan diam persis ketika paling
dibutuhkan. Alasan itu tidak berubah waktu pindah ke Cloudflare.

**Publik** awalnya karena GitHub Actions di repo privat memakai kuota 2.000
menit/bulan, sementara pemeriksaan tiap 5 menit menghabiskan sekitar 8.600
menit/bulan. Itu tetap cara menghitung yang benar: kuota harus muat untuk jadwal
yang **diminta**, bukan untuk pembatasan yang kebetulan sedang diberikan dan bisa
dicabut kapan saja.

Sejak pindah ke Cloudflare alasan itu hilang — Worker tidak memakai kuota
Actions. Repo ini tetap publik karena tidak ada untungnya diprivatkan, bukan
karena masih harus.

Repo ini sengaja **tidak berisi apa pun selain pemantau**. Tidak ada kode
aplikasi, tidak ada catatan usaha, tidak ada data pelanggan.

## Rahasianya aman

Token bot Telegram dan id chat tersimpan terenkripsi — GitHub Secret untuk
workflow, Workers Secret untuk Worker — dan tidak terlihat di repo ini walau
siapa pun bisa membaca berkasnya. `worker/.gitignore` menahan `.rahasia-uji.txt`
supaya tidak pernah ikut terdorong.

🚨 Pemicu workflow sengaja **hanya** `schedule` dan `workflow_dispatch`. Jangan
pernah menambahkan `pull_request` — pemicu itu membuat orang asing bisa
menjalankan workflow lewat fork, dengan token yang sekarang bisa menulis, dan di
situlah rahasia repo publik biasanya bocor.
