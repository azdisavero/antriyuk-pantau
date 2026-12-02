# Pemantau antriyuk.id

Menyentuh [antriyuk.id](https://antriyuk.id) berkala dan mengirim pesan Telegram
kalau situsnya tidak menjawab.

Sejak **2 Desember 2026 ada dua pemeriksa yang jalan berdampingan**, sengaja,
selama satu minggu pengukuran:

| | letak | jadwal diminta | jadwal diberi |
|---|---|---|---|
| **baru** | Cloudflare Workers — [`worker/`](worker/) | tiap 5 menit | sedang diukur |
| lama | GitHub Actions — [`.github/workflows/pantau.yml`](.github/workflows/pantau.yml) | tiap 5 menit | **2,7 kali sehari** |

Yang kalah dimatikan pada akhir minggu itu. Keduanya mengirim ke japri Telegram
yang sama, jadi selama minggu itu satu gangguan menghasilkan dua pesan.

## 🚨 Kenapa pindah: cron GitHub jalan 0,9% dari yang diminta

`*/5` meminta **288 jalan sehari**. Diukur dari seluruh riwayat yang masih
disimpan GitHub:

| Jendela | Jalan/hari |
|---|---|
| 12–16 Sep 2026 | 89,4 |
| 18 Sep – 4 Nov 2026 | 5,4 |
| 15 Okt – 5 Nov 2026 | 5,5 |
| 5 Nov – 26 Nov 2026 | 3,6 |
| 26 Nov – 2 Des 2026 | **2,7** |

Jarak tengah antar-jalan sekarang beberapa jam, dan jarak terpanjang yang pernah
tercatat **21,2 jam** (1–2 Des 2026). Jadi "tahu dalam 5 menit" tidak pernah
benar untuk pemantau ini; yang benar "tahu dalam beberapa jam, kadang sehari".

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

`GET /` di Worker-nya memulangkan kapan ia terakhir jalan. Itu bukan hiasan:
**pemantau yang berhenti jalan terlihat persis sama seperti situs yang sehat**,
dan itu sudah terjadi dua kali di proyek ini.

⚠️ Per 2 Des 2026 titik ini **belum ada yang membacanya**.
`jaga-pemantau.sh` di VPS masih bertanya ke API GitHub, bukan ke sini — dan itu
disengaja selama minggu pengukuran, supaya yang lama tetap terjaga sampai
diputuskan. Begitu Worker-nya menang, skrip itu diarahkan ke sini dan jalur
GitHub-nya dimatikan sekalian.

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

**Publik** karena GitHub Actions di repo privat memakai kuota 2.000 menit/bulan,
sementara pemeriksaan tiap 5 menit menghabiskan sekitar 8.600 menit/bulan. Itu
tetap cara menghitung yang benar: kuota harus muat untuk jadwal yang **diminta**,
bukan untuk pembatasan yang kebetulan sedang diberikan dan bisa dicabut kapan
saja.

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
