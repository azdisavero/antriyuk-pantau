// Uji fungsi keputusan pemantau — tanpa jaringan, tanpa menunggu 30 menit.
//
// 🚨 Jalankan dengan reporter spec dan periksa $? TANPA pipa:
//   node --test --test-reporter=spec src/ ; echo $?
// Node 26 memakai laporan spec, bukan TAP — `grep "# pass"` menyaring NOL
// baris dan terbaca persis seperti lulus.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { putusan } from './index.js';

const MENIT = 60_000;
const T = 1_700_000_000_000;
const sehat = { bermasalah: false, kabarPada: 0, rusakSejak: 0 };
const sudahDikabari = { bermasalah: true, kabarPada: T, rusakSejak: T };

test('sehat dan belum pernah dikabari → diam', () => {
  assert.equal(putusan(sehat, false, T), null);
});

test('baru rusak → kirim 🔴', () => {
  assert.equal(putusan(sehat, true, T), 'rusak');
});

test('masih rusak, baru 5 menit → DIREDAM', () => {
  assert.equal(putusan(sudahDikabari, true, T + 5 * MENIT), null);
});

test('masih rusak, sudah 31 menit → ulang 🔴', () => {
  assert.equal(putusan(sudahDikabari, true, T + 31 * MENIT), 'rusak');
});

test('tepat di ambang 30 menit → ulang (ambang inklusif)', () => {
  assert.equal(putusan(sudahDikabari, true, T + 30 * MENIT), 'rusak');
});

test('sedetik sebelum ambang → masih diredam', () => {
  assert.equal(putusan(sudahDikabari, true, T + 30 * MENIT - 1000), null);
});

test('pulih SESUDAH 🔴 terkirim → kirim 🟢', () => {
  assert.equal(putusan(sudahDikabari, false, T + 10 * MENIT), 'pulih');
});

// 🚨 Aturan yang paling mudah hilang waktu kode dirapikan. "Normal lagi" tanpa
// pasangannya membuat yang membaca mengira ada peringatan yang terlewat —
// lalu mencari di HP-nya, tidak ketemu, dan berhenti mempercayai pengawasnya.
test('pulih TANPA 🔴 pernah terkirim → TIDAK mengirim 🟢 palsu', () => {
  assert.equal(putusan({ bermasalah: false, kabarPada: T, rusakSejak: T }, false, T + MENIT), null);
});

test('keadaan kosong / belum ada di KV → tidak meledak, rusak tetap berbunyi', () => {
  assert.equal(putusan(null, true, T), 'rusak');
  assert.equal(putusan(undefined, false, T), null);
  assert.equal(putusan({}, true, T), 'rusak');
});

// Kalau kirim 🔴 GAGAL, pemanggilnya sengaja TIDAK memajukan bermasalah —
// jadi jalan berikutnya harus mencoba lagi, bukan ikut diredam.
test('kirim gagal (bermasalah tetap false) → jalan berikutnya mencoba lagi', () => {
  assert.equal(putusan(sehat, true, T + 5 * MENIT), 'rusak');
});

test('ulangMenit bisa diatur — dipakai sabotase, bukan hiasan', () => {
  assert.equal(putusan(sudahDikabari, true, T + 2 * MENIT, 1), 'rusak');
  assert.equal(putusan(sudahDikabari, true, T + 2 * MENIT, 60), null);
});
