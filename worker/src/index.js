// Pemantau antriyuk.id — berjalan di Cloudflare Workers.
//
// Menggantikan jadwal cron GitHub Actions, yang sejak 17 Sep 2026 cuma
// menjalankan 0,9% dari yang diminta. Alasan lengkap ada di wrangler.toml.
//
// Dua jalur masuk:
//   scheduled() — cron '*/5', memeriksa situs lalu mengabari kalau perlu
//   fetch()     — titik keadaan untuk pengawas di VPS, dan tombol uji kirim

const SITUS = [
  // Memeriksa DUA hal sekaligus: peladennya menjawab, DAN halamannya
  // benar-benar tergambar. Kode 200 saja TIDAK cukup — padam total 17 Okt 2026
  // menjawab 200 dengan halaman rusak, jadi pemantau kode-status akan
  // melewatkan kerusakan terbesar yang pernah terjadi.
  { nama: 'Halaman depan', alamat: 'https://antriyuk.id/', penanda: 'Coba gratis' },
  { nama: 'Halaman masuk', alamat: 'https://antriyuk.id/masuk', penanda: 'Antri Yuk' },
];

const PERCOBAAN = 3;        // sebelum menyimpulkan mati
const JEDA_MS = 10_000;     // jeda antar percobaan
const ULANG_MENIT = 30;     // peredam: ulang 🔴 paling sering tiap 30 menit
const BATAS_MS = 20_000;    // batas satu permintaan
const KUNCI = 'keadaan';

const KOSONG = { bermasalah: false, kabarPada: 0, rusakSejak: 0, denyut: 0, jalan: 0 };

// ── waktu ──────────────────────────────────────────────────────────────────
// Dihitung tangan, bukan lewat Intl: Workers tidak menjamin basis data zona
// waktu yang lengkap, dan Indonesia tidak punya waktu musim panas — jadi
// +7 jam selalu benar dan tidak bisa gagal diam-diam.
function wib(ms) {
  const d = new Date(ms + 7 * 3600_000);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)} ${p(d.getUTCHours())}.${p(d.getUTCMinutes())} WIB`;
}

function lamanya(ms) {
  const m = Math.round(ms / 60_000);
  if (m < 60) return `${m} menit`;
  const j = Math.floor(m / 60);
  return `${j} jam ${m % 60} menit`;
}

// ── pengirim ───────────────────────────────────────────────────────────────
// 🚨 SATU fungsi, dipakai peringatan sungguhan DAN pesan percobaan. Tombol uji
// yang punya jalur kirimnya sendiri tidak membuktikan apa pun tentang jalur
// yang sebenarnya dipakai — ia membuktikan dirinya sendiri lalu memberi rasa
// aman yang keliru.
async function kabari(env, teks) {
  const token = env.TELEGRAM_TOKEN;
  const chat = env.TELEGRAM_CHAT;
  // Jalur uji setempat: menunjuk peladen Telegram palsu di localhost supaya
  // jalur 🔴 bisa dibuktikan ujung ke ujung tanpa mengirim alarm palsu ke HP.
  // 🚨 TIDAK pernah disetel di produksi — wrangler.toml tidak memuatnya, dan
  // satu-satunya cara ia terisi adalah lewat .dev.vars yang di-gitignore.
  const asal = env.TELEGRAM_ASAL || 'https://api.telegram.org';
  if (!token || !chat) {
    console.log('[kabar] TELEGRAM_TOKEN/TELEGRAM_CHAT belum disetel — tidak mengirim');
    return false;
  }
  // 🚨 Tanda pada id menentukan JENIS tujuan. Angka positif = japri, berawalan
  // minus = grup. Kabar pengawas SENGAJA ke japri: grup "Claude Azdi" itu
  // forum, dan pesan tanpa message_thread_id mendarat di topik General yang
  // tenggelam — terkirim, dilaporkan berhasil, tidak pernah dibaca siapa pun.
  if (String(chat).startsWith('-')) {
    console.log('[kabar] TELEGRAM_CHAT menunjuk grup — ditolak, pengawas hanya mengirim japri');
    return false;
  }
  try {
    const r = await fetch(`${asal}/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text: teks, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(BATAS_MS),
    });
    const j = await r.json();
    // Jawaban Telegram WAJIB diperiksa. Tanpa ini skrip tetap melapor
    // "terkirim" walau tokennya salah atau botnya belum pernah disapa — dan
    // kita baru sadar pemantauannya bisu pada malam pertama situsnya mati.
    if (j && j.ok === true) {
      console.log('[kabar] terkirim ke Telegram (japri ' + chat + ')');
      return true;
    }
    console.log('[kabar] GAGAL — jawaban Telegram: ' + JSON.stringify(j).slice(0, 300));
    return false;
  } catch (e) {
    console.log('[kabar] GAGAL mengirim: ' + e);
    return false;
  }
}

// ── pemeriksa ──────────────────────────────────────────────────────────────
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));

async function periksaSatu(situs) {
  let kode = '000';
  for (let i = 1; i <= PERCOBAAN; i++) {
    try {
      const r = await fetch(situs.alamat, {
        headers: { 'user-agent': 'pemantau-antriyuk/1.0' },
        // Jangan pernah dijawab dari singgahan: pemantau yang membaca salinan
        // lama akan melaporkan sehat atas peladen yang sudah mati.
        cf: { cacheTtl: 0, cacheEverything: false },
        signal: AbortSignal.timeout(BATAS_MS),
      });
      kode = String(r.status);
      if (r.status === 200) {
        const badan = await r.text();
        if (badan.includes(situs.penanda)) return { ok: true, kode };
        kode = '200 tanpa penanda';
      }
    } catch (e) {
      kode = String(e).includes('timeout') ? 'waktu habis' : '000';
    }
    // 🚨 Tiga percobaan sebelum menyimpulkan mati. Satu fetch gagal BUKAN bukti
    // situsnya mati. Peringatan palsu yang sering datang membuat orang berhenti
    // membacanya, dan itu lebih berbahaya daripada tidak punya pemantauan.
    if (i < PERCOBAAN) await tidur(JEDA_MS);
  }
  return { ok: false, kode };
}

// ── keputusan ──────────────────────────────────────────────────────────────
// Fungsi MURNI, dipisah supaya bisa diuji tanpa jaringan dan tanpa menunggu
// tiga puluh menit. Pola yang sama dipakai lib/pantauWa.ts dan terbukti
// menangkap sabotase satu per satu.
export function putusan(keadaan, adaRusak, sekarang, ulangMenit = ULANG_MENIT) {
  const k = { ...KOSONG, ...(keadaan || {}) };
  if (adaRusak) {
    if (!k.bermasalah) return 'rusak';                                  // pertama kali
    if (sekarang - k.kabarPada >= ulangMenit * 60_000) return 'rusak';  // ulang
    return null;                                                        // diredam
  }
  // 🚨 Kabar 🟢 cuma kalau 🔴-nya pernah TERKIRIM. "Normal lagi" tanpa
  // pasangannya membuat yang membaca mengira ada peringatan yang terlewat.
  return k.bermasalah ? 'pulih' : null;
}

// ── jalan terjadwal ────────────────────────────────────────────────────────
async function jalan(env) {
  const sekarang = Date.now();

  let keadaan = { ...KOSONG };
  let kvSehat = true;
  try {
    const tersimpan = await env.KEADAAN.get(KUNCI, 'json');
    if (tersimpan) keadaan = { ...KOSONG, ...tersimpan };
  } catch (e) {
    // 🚨 Kalau KV tak terbaca, peredamnya hilang dan situs mati bisa
    // menghasilkan satu pesan tiap 5 menit. Itu disengaja: diam selama
    // gangguan sungguhan jauh lebih mahal daripada pesan berlebih yang
    // kelihatan dan bisa dihentikan. Baris ini supaya sebabnya kelihatan.
    kvSehat = false;
    console.log('[kv] GAGAL membaca keadaan, memakai kosong: ' + e);
  }

  // Kedua halaman diperiksa BERSAMAAN, bukan berurutan: 3 percobaan berjeda
  // 10 detik per halaman kalau berurutan jadi ±60 detik, dan selama itu
  // peringatannya belum berangkat.
  const hasil = await Promise.all(SITUS.map((s) => periksaSatu(s)));
  const rusak = hasil
    .map((h, i) => (h.ok ? null : `• ${SITUS[i].nama} — ${h.kode}`))
    .filter(Boolean);

  const baru = { ...keadaan, denyut: sekarang, jalan: (keadaan.jalan || 0) + 1 };
  if (rusak.length) {
    if (!baru.rusakSejak) baru.rusakSejak = sekarang;
  } else {
    baru.rusakSejak = 0;
  }

  const apa = putusan(keadaan, rusak.length > 0, sekarang);

  if (apa === 'rusak') {
    const pesan = [
      '🔴 Antri Yuk tidak menjawab',
      '',
      ...rusak,
      '',
      `Diperiksa ${PERCOBAAN}x dengan jeda 10 detik, semuanya gagal.`,
      keadaan.bermasalah ? `Masih mati sejak ${wib(baru.rusakSejak)}.` : null,
      '',
      'Masuk ke VPS: ssh antriyuk-vps',
      'Lalu: systemctl status antriyuk',
      '',
      `Pemantau Cloudflare · ${wib(sekarang)}`,
    ].filter((b) => b !== null).join('\n');

    // 🚨 Jejak cuma maju kalau kirimnya BERHASIL. Jejak yang terlanjur maju =
    // peringatan hilang diam-diam, dan itu kegagalan yang paling mahal di
    // seluruh sistem ini.
    if (await kabari(env, pesan)) {
      baru.bermasalah = true;
      baru.kabarPada = sekarang;
    }
  } else if (apa === 'pulih') {
    const lama = keadaan.rusakSejak ? ` Sempat mati ${lamanya(sekarang - keadaan.rusakSejak)}.` : '';
    if (await kabari(env, `🟢 Antri Yuk menjawab lagi.${lama}\n\nPemantau Cloudflare · ${wib(sekarang)}`)) {
      baru.bermasalah = false;
      baru.kabarPada = 0;
    }
  }

  console.log(
    `[pantau] ${rusak.length ? 'RUSAK: ' + rusak.join(' ') : 'semua sehat'}` +
      ` · putusan=${apa || 'diam'} · bermasalah=${baru.bermasalah} · kv=${kvSehat ? 'ok' : 'GAGAL'}`
  );

  try {
    await env.KEADAAN.put(KUNCI, JSON.stringify(baru));
  } catch (e) {
    console.log('[kv] GAGAL menyimpan keadaan: ' + e);
  }
  return baru;
}

export default {
  async scheduled(event, env, ctx) {
    // Ditunggu, bukan waitUntil(): galat yang dilempar di sini menandai jalan
    // cron-nya GAGAL di Cron Events. waitUntil menelannya, dan pemantau yang
    // gagal diam-diam adalah persis bentuk kegagalan yang berkas ini cegah.
    await jalan(env);
  },

  // Titik keadaan. Dibaca pengawas di VPS untuk menjawab "pemantaunya sendiri
  // masih jalan?" — kebalikan dari yang diawasi pemantau. Tidak memulangkan
  // satu pun rahasia, jadi boleh terbuka.
  async fetch(req, env) {
    const url = new URL(req.url);
    const uji = url.searchParams.get('uji');

    if (uji !== null) {
      // 🚨 Tombol uji keluar SEBELUM pohon keputusan dan TIDAK menyentuh
      // keadaan. Versi awal jaga-pemantau.sh dulu ikut menulis bermasalah=1
      // dan kabarPada=sekarang — akibatnya jalan sehat berikutnya mengirim 🟢
      // atas kerusakan yang tidak pernah ada, dan peredamnya ikut terpasang
      // sehingga kerusakan SUNGGUHAN pada jam yang sama ikut dibungkam.
      // Tombol uji yang bisa membungkam alarmnya sendiri bukan tes, itu lubang.
      if (!env.RAHASIA_UJI || uji !== env.RAHASIA_UJI) {
        return new Response('tidak\n', { status: 403 });
      }
      const ok = await kabari(
        env,
        [
          '✅ Pesan percobaan dari pemantau antriyuk.id',
          '',
          'Ini pemantau baru di Cloudflare, pengganti cron GitHub.',
          'Jalur kabarnya jalan — kalau situsnya mati, peringatannya masuk ke sini.',
          '',
          `Pemantau Cloudflare · ${wib(Date.now())}`,
        ].join('\n')
      );
      return Response.json({ uji: true, terkirim: ok });
    }

    let k = { ...KOSONG };
    try {
      const t = await env.KEADAAN.get(KUNCI, 'json');
      if (t) k = { ...KOSONG, ...t };
    } catch (e) {
      return Response.json({ galat: 'kv tak terbaca' }, { status: 503 });
    }
    const sekarang = Date.now();
    return Response.json({
      denyut: k.denyut ? new Date(k.denyut).toISOString() : null,
      basiDetik: k.denyut ? Math.round((sekarang - k.denyut) / 1000) : null,
      bermasalah: k.bermasalah,
      rusakSejak: k.rusakSejak ? new Date(k.rusakSejak).toISOString() : null,
      jalan: k.jalan,
      sekarang: new Date(sekarang).toISOString(),
    });
  },
};
