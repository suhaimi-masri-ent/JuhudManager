# JUHUDMANAGER V2 — TAKAZA MANAGEMENT

**Document ID:** JMV2-004
**Version:** 1.3 — Consolidated Requirements Baseline
**Status:** REQUIREMENTS BASELINE — FOR REVIEW
**Last Updated:** 1 December 2026

---

## 1. Tujuan dan Skop

Dokumen ini menetapkan keperluan pengurusan Takaza dalam JuhudManager V2.

Istilah Takaza digunakan bagi konsep Project dan Takaza. Kedua-duanya merujuk kepada entiti operasi yang sama dalam sistem ini.

Skop dokumen:

- Main Takaza dan Sub Takaza.
- Penciptaan, pengaktifan dan lifecycle Takaza.
- Hubungan Takaza dengan Jemaah.
- Kaedah penyertaan dan pengurusan peserta.
- Pelantikan Amer dan Supervisor.
- KAWAIF.
- TAFAKUT.
- Penarikan diri, penyingkiran, rayuan dan penyertaan semula.
- Aktiviti dan kehadiran.
- Percha.
- Kharguzari.
- Laporan penuh Amer.
- Penyelesaian dan pembatalan Takaza.
- Arkib tahunan dan Annual Summary.
- Juhud Reports.
- Notifikasi, authorization dan audit.

Dokumen ini menetapkan keperluan. Ia bukan bukti bahawa fungsi telah dilaksanakan.

## 2. Prinsip Asas

1. Takaza ialah entiti operasi yang mempunyai identiti dan lifecycle tersendiri.
2. Hanya dua jenis Takaza dibenarkan: Main Takaza dan Sub Takaza.
3. Hubungan Main/Sub menentukan hierarki sahaja.
4. Main Takaza dan Sub Takaza mempunyai lifecycle masing-masing.
5. Jemaah Membership dan Takaza Participation ialah rekod berasingan.
6. Keahlian Jemaah tidak secara automatik menjadikan seseorang peserta Takaza yang disahkan.
7. Setiap Takaza mempunyai rekod peserta tersendiri.
8. Setiap Main Takaza dan Sub Takaza mempunyai Amer masing-masing.
9. Keputusan TAFAKUT bukan secara automatik keputusan pelantikan atau penyertaan.
10. KAWAIF ialah rujukan kelayakan dan pengalaman, bukan keputusan TAFAKUT.
11. Penarikan diri dan penyingkiran ialah dua keadaan berbeza.
12. Sejarah penyertaan, penilaian, pelantikan dan laporan mesti dikekalkan.
13. Semua tindakan pentadbiran mesti mematuhi UAC dan skop kuasa.
14. Semua keputusan dan perubahan penting mesti mempunyai audit trail.
15. Perkara yang belum dimuktamadkan tidak boleh dianggap sebagai keputusan yang telah diluluskan.

Takaza tidak boleh dipadam secara fizikal sehingga kehilangan rekod sejarahnya.

## 3. Struktur Takaza

### 3.1 Main Takaza

Main Takaza ialah Takaza utama yang boleh mempunyai satu atau lebih Sub Takaza.

Main Takaza:

- Dikaitkan dengan Jemaah.
- Mempunyai peserta dan rekod penyertaan sendiri.
- Mempunyai Amer sendiri.
- Mempunyai lifecycle sendiri.
- Boleh mempunyai Sub Takaza.
- Boleh diselesaikan atau dibatalkan secara berasingan daripada Sub Takaza.

### 3.2 Sub Takaza

Sub Takaza ialah Takaza yang berada di bawah satu Main Takaza.

Peraturan:

- Sub Takaza mesti mempunyai satu Main Takaza sebagai parent.
- Sub Takaza tidak boleh mempunyai anak atau Sub Takaza lain.
- Maksimum dua tahap hierarki sahaja.
- Main dan Sub Takaza mesti berada dalam negara yang sama dalam baseline semasa.
- Sub Takaza boleh mempunyai Jemaah sendiri.
- Sub Takaza mempunyai peserta, Amer dan pengurusan tersendiri.
- Sub Takaza mempunyai lifecycle sendiri.
- Ahbab tidak semestinya menjadi peserta Main Takaza untuk dipertimbangkan bagi Sub Takaza.

### 3.3 Hubungan Parent dan Child

Hubungan Main/Sub menentukan hierarki sahaja. Ia tidak menjadikan lifecycle kedua-duanya saling bergantung.

Oleh itu:

- Status Main Takaza tidak secara automatik mengubah status Sub Takaza.
- Status Sub Takaza tidak secara automatik mengubah status Main Takaza.
- Tarikh Main dan Sub Takaza tidak saling berubah secara automatik.
- Penamatan Main Takaza tidak secara automatik menamatkan Sub Takaza.
- Pembatalan Main Takaza tidak secara automatik membatalkan Sub Takaza.
- Penyelesaian Main Takaza tidak secara automatik menyelesaikan Sub Takaza.

Setiap perubahan mesti dibuat melalui proses yang sah bagi Takaza berkenaan.

## 4. Penciptaan, Pengaktifan dan Lifecycle

Admin yang mempunyai kuasa boleh:

- Mencipta Main Takaza.
- Mencipta Sub Takaza.
- Mengubah konfigurasi dalam skop yang dibenarkan.
- Mengesahkan Takaza.
- Mengaktifkan Takaza.
- Menukar status mengikut kuasa dan proses yang sah.

Penciptaan, pengesahan dan pengaktifan tidak memerlukan kelulusan `SUPER_ADMIN` jika tindakan tersebut berada dalam kuasa Admin berkaitan.

Takaza boleh diaktifkan walaupun:

- Pelantikan Amer belum lengkap.
- Pelantikan Supervisor belum dibuat.
- Semua peserta belum disahkan.
- Sebahagian konfigurasi operasi belum lengkap.

Sistem mesti memaparkan setup yang belum lengkap. Setup yang belum lengkap tidak semestinya menghalang pengaktifan, kecuali terdapat syarat khusus yang telah diluluskan.

### 4.1 Status Takaza

Status:

- `DRAFT`
- `RELEASED`
- `ACTIVE`
- `ON_HOLD`
- `COMPLETED`
- `CANCELLED`

**DRAFT**
- Takaza sedang disediakan.
- Konfigurasi masih boleh dilengkapkan.
- Belum dilepaskan untuk operasi biasa.

**RELEASED**
- Takaza telah dilepaskan untuk proses penyertaan atau persediaan.
- Permohonan dan pencalonan boleh diproses mengikut konfigurasi.

**ACTIVE**
- Takaza sedang berjalan.
- Operasi dan aktiviti boleh dilaksanakan.

**ON_HOLD**
- Operasi atau keputusan tertentu ditangguhkan.
- Takaza belum dianggap selesai atau dibatalkan.
- Sebab dan skop penangguhan mesti direkodkan.

**COMPLETED**
- Semua syarat penyelesaian yang diwajibkan telah dipenuhi.
- Laporan penuh Amer telah diterima.
- Penyelesaian telah disahkan mengikut proses yang diluluskan.

**CANCELLED**
- Takaza dibatalkan oleh Admin yang mempunyai kuasa.
- Sebab pembatalan mesti direkodkan.
- Kesan kepada setiap peserta diurus secara berasingan.

### 4.2 Perubahan Status

Setiap perubahan mesti merekodkan:

- Status asal dan baharu.
- Pelaku.
- Tarikh dan masa.
- Sebab atau justifikasi jika diperlukan.
- Kelulusan berkaitan jika diperlukan.

Sistem tidak boleh membuat cascade status antara Main Takaza dan Sub Takaza.

Sistem tidak boleh menukar Takaza kepada `COMPLETED` hanya kerana tarikh tamat telah berlalu.

## 5. Tarikh Takaza

Admin menetapkan:

- Tarikh cadangan mula.
- Tarikh cadangan tamat.
- Tarikh rasmi mula selepas pengesahan.
- Tarikh rasmi tamat.

### 5.1 Tarikh Cadangan Mula

1. Admin menetapkan tarikh cadangan mula.
2. Tarikh cadangan belum menjadi tarikh rasmi yang dikunci.
3. Amer Jemaah menyemak tarikh cadangan.
4. Amer boleh bersetuju atau mencadangkan tarikh baharu.
5. Selepas persetujuan Amer, Admin mengesahkan dan mengunci tarikh rasmi.

Tarikh rasmi hanya dikunci selepas proses persetujuan dan pengesahan selesai.

### 5.2 Pindaan Tarikh

Selepas tarikh dikunci:

- Amer tidak boleh mengubah tarikh melalui proses biasa.
- Pindaan memerlukan tindakan Admin yang mempunyai kuasa.
- Sebab pindaan mesti direkodkan.
- Tarikh asal mesti dikekalkan.
- Tarikh baharu direkodkan sebagai perubahan.
- Pihak berkaitan dimaklumkan.

### 5.3 Tarikh Tamat

- Admin boleh menetapkan dan meminda tarikh tamat.
- Pindaan mesti mempunyai sebab dan sejarah.
- Admin boleh menamatkan Takaza lebih awal melalui tindakan yang dibenarkan.
- Pindaan tarikh tamat tidak secara automatik mengubah tempoh pelantikan Amer atau Supervisor.
- Perubahan tempoh pelantikan mesti diproses secara berasingan.

## 6. Hubungan Takaza dengan Jemaah

Jemaah Membership dan Takaza Participation ialah dua rekod berasingan.

Peraturan:

- Main Takaza dikaitkan dengan Jemaah.
- Ahbab yang menjadi ahli Jemaah boleh dikenal pasti sebagai calon penyertaan Main Takaza.
- Calon perlu melalui proses penyertaan yang dikonfigurasi.
- Admin mengesahkan penyertaan sebelum status peserta diberikan.
- Keahlian Jemaah tidak secara automatik menjadikan seseorang peserta Sub Takaza.
- Ahbab daripada Jemaah lain boleh dipertimbangkan untuk Sub Takaza melalui kaedah yang dibenarkan.
- Setiap penyertaan Takaza mempunyai rekod tersendiri.
- Seseorang boleh mempunyai rekod penyertaan berasingan bagi beberapa Takaza.

Tiada entiti V2 berasingan bernama `Project Member` diperlukan. Rekod Takaza Participation digunakan untuk tujuan ini.

## 7. Kaedah Penyertaan

Sistem menyokong kaedah penyertaan yang boleh dikonfigurasi:

1. `AUTOMATIC_INCLUSION`
2. `VOLUNTARY_APPLICATION`
3. `ADMIN_NOMINATION`
4. `DIRECT_ASSIGNMENT`

Kaedah boleh digunakan secara berasingan atau digabungkan mengikut konfigurasi Takaza.

### 7.1 AUTOMATIC_INCLUSION

- Sistem mengenal pasti Ahbab yang memenuhi kriteria.
- Sistem mewujudkan rekod calon dengan status `PENDING_ADMIN_CONFIRMATION`.
- Admin mengesahkan calon sebelum status peserta diberikan.
- Ahbab yang sudah menjadi ahli Jemaah ketika Main Takaza dibentuk tetap memerlukan pengesahan Admin.
- Ahbab yang menyertai Jemaah selepas Takaza berstatus `ACTIVE` boleh dikenal pasti sebagai calon tambahan.
- Keahlian Jemaah tidak secara automatik menjadikan Ahbab peserta Takaza.

### 7.2 VOLUNTARY_APPLICATION

- Ahbab boleh memohon untuk menyertai Takaza.
- Permohonan bebas antara satu Takaza dengan Takaza lain.
- Ahbab memberikan persetujuan.
- Admin menilai permohonan.
- TAFAKUT dijalankan jika diwajibkan oleh kriteria.
- Keputusan akhir dibuat oleh Admin yang mempunyai kuasa.
- Permohonan dan keputusan direkodkan.

### 7.3 ADMIN_NOMINATION

- Admin boleh mencalonkan Ahbab.
- Ahbab mesti memberikan persetujuan.
- Admin menilai pencalonan.
- TAFAKUT dijalankan jika diwajibkan.
- Keputusan akhir dibuat oleh Admin yang mempunyai kuasa.
- Pencalonan, persetujuan dan keputusan direkodkan.

### 7.4 DIRECT_ASSIGNMENT

`DIRECT_ASSIGNMENT` disokong sebagai pilihan konfigurasi.

Perkara yang belum dimuktamadkan:

- Sama ada persetujuan Ahbab wajib.
- Sama ada TAFAKUT wajib.
- Syarat kelayakan khusus.
- Sama ada Admin boleh membuat penugasan tanpa permohonan berasingan.
- Keperluan notifikasi atau pengakuan penerimaan.
- Pengendalian penolakan atau tiada respons.
- Perbezaan syarat Main dan Sub Takaza.

**Status: OPEN DECISION — ODR-005**

Jangan menganggap `DIRECT_ASSIGNMENT` secara automatik mengetepikan persetujuan, TAFAKUT atau syarat kelayakan.

### 7.5 Perubahan Konfigurasi

Jika konfigurasi penyertaan diubah selepas Takaza berstatus `RELEASED` atau `ACTIVE`:

- Perubahan digunakan kepada penyertaan baharu.
- Perubahan boleh digunakan kepada permohonan yang belum diputuskan.
- Rekod peserta sedia ada tidak berubah secara automatik.
- Sejarah konfigurasi lama dikekalkan.
- Perubahan mempunyai audit trail.

## 8. Pengurusan Peserta

Setiap Takaza mempunyai rekod peserta tersendiri.

Rekod sekurang-kurangnya mengandungi:

- Ahbab.
- Takaza.
- Jemaah berkaitan jika ada.
- Kaedah penyertaan.
- Tarikh permohonan atau pencalonan.
- Tarikh persetujuan.
- Tarikh pengesahan Admin.
- Status penyertaan.
- Sejarah perubahan.
- Rekod TAFAKUT berkaitan jika diperlukan.

### 8.1 Status Penyertaan

Status yang dikenal pasti:

- `PENDING_ADMIN_CONFIRMATION`
- `PENDING_CONSENT`
- `PENDING_TAFAKUT`
- `ACTIVE`
- `WITHDRAWAL_REQUESTED`
- `WITHDRAWN`
- `REMOVED`

Status TAFAKUT seperti `SUSPEND` dan `ON_HOLD` tidak boleh disamakan dengan status akaun pengguna, keahlian Jemaah atau lifecycle Takaza.

### 8.2 Penyertaan Main Takaza

- Ahli Jemaah boleh dikenal pasti sebagai calon.
- Sistem menyediakan rekod calon melalui kaedah yang dikonfigurasi.
- Admin mengesahkan penyertaan.
- Hanya selepas pengesahan, rekod menjadi penyertaan peserta yang disahkan.
- Ahbab yang menyertai Jemaah kemudian boleh dikenal pasti sebagai calon mengikut konfigurasi dan keputusan Admin.

### 8.3 Penyertaan Sub Takaza

- Sub Takaza boleh menggunakan mana-mana kaedah penyertaan yang dibenarkan.
- Ahbab tidak semestinya peserta Main Takaza.
- Permohonan atau pencalonan diproses secara berasingan.
- Persetujuan Ahbab diperlukan bagi `VOLUNTARY_APPLICATION` dan `ADMIN_NOMINATION`.
- TAFAKUT dilaksanakan jika diwajibkan.
- Admin membuat keputusan akhir.

### 8.4 Kapasiti Peserta

- Admin menentukan kapasiti peserta.
- Admin boleh mengubah kapasiti selepas Takaza berstatus `RELEASED` atau `ACTIVE`.
- Semua perubahan direkodkan.
- Jika kapasiti diturunkan di bawah bilangan peserta sedia ada, peserta sedia ada kekal.
- Sistem tidak boleh menyingkirkan peserta secara automatik.
- Sistem memaparkan amaran kapasiti melebihi had.
- Had baharu digunakan untuk penyertaan akan datang.
- Tiada waiting list automatik dalam baseline ini.
- Admin boleh mencadangkan Takaza alternatif.

Pemindahan peserta ke Takaza alternatif memerlukan persetujuan pihak berkaitan, TAFAKUT baharu bagi Takaza penerima, keputusan Admin dan rekod penyertaan baharu. Rekod asal mesti dikekalkan.

## 9. Pelantikan Amer

Setiap Main Takaza dan setiap Sub Takaza mempunyai Amer sendiri.

Setiap Takaza hanya mempunyai satu pelantikan Amer aktif pada satu-satu masa.

### 9.1 Syarat Pelantikan

- Amer mesti menjadi peserta yang telah disahkan dalam Takaza berkenaan.
- Jika calon belum menjadi peserta, proses penyertaan mesti diselesaikan dahulu.
- Admin dan calon mesti bersetuju dengan pelantikan.
- Pelantikan boleh dibuat sebelum tarikh rasmi mula Takaza.
- Takaza tidak perlu menunggu status `ACTIVE` untuk melantik Amer.
- Pelantikan tidak boleh berkuat kuasa sebelum syarat peserta disahkan dipenuhi.

Calon yang belum menjadi peserta tidak boleh dilantik sebagai Amer aktif.

### 9.2 TAFAKUT bagi Amer

- TAFAKUT berasingan tidak diperlukan jika calon mempunyai keputusan TAFAKUT terdahulu yang sah untuk tujuan berkenaan.
- Kesesuaian sebagai Amer boleh dimasukkan dalam pusingan TAFAKUT seterusnya jika diperlukan.
- Keputusan TAFAKUT tidak secara automatik melantik calon sebagai Amer.
- Pelantikan memerlukan keputusan Admin dan persetujuan calon.

### 9.3 Tempoh dan Rekod

Rekod pelantikan mengandungi:

- Amer.
- Takaza.
- Tarikh mula dan tamat.
- Pihak yang melantik.
- Persetujuan.
- Sebab pelantikan.
- Status pelantikan.
- Sejarah perubahan.

Tempoh pelantikan biasanya mengikut tempoh Takaza.

Admin boleh memendekkan, melanjutkan, menamatkan atau menggantikan Amer. Semua tindakan direkodkan.

Perubahan pelantikan Amer tidak secara automatik mengubah tarikh atau status Takaza.

### 9.4 Penggantian Amer

Admin boleh menggantikan Amer sebelum tempoh pelantikan tamat.

Syarat:

- Sebab penggantian direkodkan.
- Justifikasi daripada sekurang-kurangnya seorang Admin lain diperlukan.
- Admin kedua memberikan justifikasi, bukan kuasa veto.
- Admin yang mengurus Takaza membuat keputusan akhir.
- Sejarah pelantikan terdahulu tidak dipadam.
- Amer terdahulu boleh kekal sebagai peserta jika penyertaannya masih sah.

Rekod mesti membezakan pelantikan terdahulu, justifikasi Admin kedua, keputusan Managing Admin dan pelantikan baharu.

### 9.5 Penamatan Pelantikan

Penamatan boleh dibuat oleh Admin mengikut kuasa yang sah atau melalui permintaan Amer.

Penamatan jawatan Amer tidak secara automatik menamatkan penyertaan individu tersebut.

Jika tempoh Amer tamat ketika Takaza masih `ACTIVE`:

- Pelantikan Amer tamat.
- Sistem memaklumkan Admin.
- Takaza kekal dalam status semasa.
- Admin menentukan tindakan pelantikan seterusnya.

Sistem tidak boleh membatalkan atau menyelesaikan Takaza secara automatik hanya kerana pelantikan Amer tamat.

## 10. Pelantikan Supervisor

Supervisor ialah pelantikan berasingan daripada Amer dan peserta.

### 10.1 Baseline Pelantikan

- Supervisor dilantik oleh Admin.
- Pelantikan memerlukan persetujuan Admin dan individu yang dipilih.
- Takaza boleh diaktifkan walaupun Supervisor belum dilantik.
- Status, tempoh dan sejarah pelantikan direkodkan.
- Admin boleh memendekkan, melanjutkan atau menamatkan pelantikan lebih awal.
- Perubahan tidak mengubah tarikh atau status Takaza secara automatik.

### 10.2 Kelayakan dan Kuasa

Perkara berikut belum dimuktamadkan:

- Sama ada Supervisor wajib menjadi peserta.
- Skop tugas dan tanggungjawab.
- Kuasa membuat keputusan.
- Hubungan dengan Amer dan Admin.
- Sama ada Supervisor boleh meluluskan atau menolak keputusan operasi.
- Akses kepada rekod peserta atau laporan.
- Sama ada Supervisor boleh bertindak bagi pihak Amer atau Admin.
- Keperluan TAFAKUT khusus.
- Kelayakan tambahan.

**Status: PROVISIONAL / OPEN DECISION — ODR-004**

Jangan memberikan Supervisor kuasa khas yang belum diluluskan.

### 10.3 Perubahan Pelantikan

- Perubahan tempoh dan penamatan mesti direkodkan.
- Penggantian tidak memadam sejarah pelantikan terdahulu.
- Kuasa Supervisor tidak boleh diperluas melalui gelaran jawatan sahaja.

## 11. KAWAIF

KAWAIF ialah rekod kelayakan, kemahiran dan pengalaman Ahbab dalam profil.

KAWAIF berasingan daripada borang dan proses temu duga TAFAKUT.

### 11.1 Pengurusan

- Ahbab boleh mengemukakan KAWAIF sendiri.
- Ahbab boleh mengemas kini rekod yang belum disahkan.
- Rekod yang dikemukakan menunggu pengesahan Admin.
- Admin boleh menambah atau mengemas kini rekod jika tiada atau lapuk.
- Admin merekodkan sumber atau asas perubahan.
- Rekod lama dan baharu dikekalkan.
- Pelaku dan masa direkodkan.
- Maklumat belum disahkan mesti dibezakan daripada maklumat yang telah disahkan.

### 11.2 Kuasa Pentadbiran

Admin pada skop lebih tinggi atau lebih luas mengurus:

- Kategori KAWAIF.
- Kriteria.
- Skor jika digunakan.
- Kelayakan.
- Struktur rujukan.

Admin Takaza menggunakan KAWAIF sebagai rujukan pemilihan, bukan sebagai keputusan TAFAKUT.

### 11.3 Prinsip

- KAWAIF bukan keputusan automatik penyertaan.
- KAWAIF tidak menggantikan TAFAKUT.
- Pengesahan KAWAIF boleh dibuat oleh Admin yang berbeza daripada penilai TAFAKUT.
- KAWAIF belum disahkan tidak boleh dianggap sebagai fakta yang disahkan.
- Perubahan KAWAIF mesti mengekalkan sejarah.

Struktur kategori, kriteria dan skor KAWAIF masih memerlukan perincian lanjut.

## 12. Proses TAFAKUT

TAFAKUT ialah proses penilaian bagi kelayakan Takaza apabila diwajibkan. Ia bukan secara automatik keputusan pelantikan atau penyertaan.

### 12.1 Dua Admin Penilai

Setiap pusingan TAFAKUT memerlukan tepat dua Admin Markaz sebagai penilai bebas.

- Kedua-duanya menilai secara berasingan.
- Penilai tidak boleh melihat jawapan atau keputusan penilai lain sebelum kedua-duanya menghantar penilaian.
- Penilaian setiap penilai disimpan secara berasingan.
- Penilaian yang telah dihantar tidak boleh diubah.
- Sistem memaparkan maklumat mengikut kebenaran selepas kedua-dua penilaian dihantar.

Keputusan awal:

| Penilai 1 | Penilai 2 | Hasil |
|---|---|---|
| PASS | PASS | PASS |
| FAIL | FAIL | FAIL |
| PASS | FAIL | Penilai ketiga diperlukan |
| FAIL | PASS | Penilai ketiga diperlukan |

### 12.2 Penilai Ketiga bagi Percanggahan

Jika dua penilai pertama tidak sependapat:

- Seorang Admin ketiga dilantik.
- Penilai ketiga memberikan penilaian bebas.
- Ketiga-tiga penilaian dikekalkan.
- Penilaian asal tidak boleh ditulis ganti.
- Identiti dan penilaian penilai ketiga direkodkan.

Keputusan akhir tetap tertakluk kepada kuasa Managing Admin yang mengurus Takaza.

Penilai ketiga bagi percanggahan bukan pusingan TAFAKUT tambahan.

### 12.3 Pusingan TAFAKUT Tambahan

- Bilangan pusingan tambahan tidak dihadkan.
- Setiap pusingan tambahan menggunakan dua penilai baharu.
- Penilai baharu tidak boleh pernah menilai calon tersebut dalam proses berkenaan.
- Penilai tambahan dilantik oleh Admin dengan skop kuasa lebih tinggi atau lebih luas.
- Semua penilaian terdahulu dikekalkan.
- Pusingan tambahan menghasilkan rekod penilaian baharu.

Dua penilai baharu bagi pusingan tambahan berbeza daripada penilai ketiga yang menyelesaikan percanggahan dalam satu pusingan.

### 12.4 Penggantian Penilai

Jika penilai tidak dapat menyelesaikan tugas:

- Penilai boleh digantikan oleh Admin yang mempunyai kuasa.
- Kerja yang telah diselesaikan dan masih sah dikekalkan.
- Proses tidak perlu dimulakan semula sepenuhnya.
- Penggantian dan sebabnya direkodkan.
- Rekod penilai asal tidak dipadam.
- Penilaian yang telah dihantar kekal tidak berubah.

### 12.5 Integriti Penilaian

Sistem mengekalkan:

- Identiti penilai.
- Pusingan penilaian.
- Tarikh dan masa penghantaran.
- Keputusan.
- Komen dan justifikasi.
- Rekod penggantian.
- Rekod penilai ketiga.
- Rekod penilaian semula.
- Keputusan akhir Managing Admin.

Penilaian yang telah dihantar adalah immutable. Penilaian semula mesti menghasilkan rekod baharu.

### 12.6 Keputusan Akhir Managing Admin

Managing Admin boleh membuat keputusan akhir yang berbeza daripada keputusan majoriti penilai.

Syarat:

- Managing Admin mempunyai kuasa dalam skop Takaza berkenaan.
- Keputusan akhir direkodkan secara jelas.
- Justifikasi wajib diberikan jika keputusan berbeza daripada majoriti.
- Identiti Managing Admin direkodkan.
- Tarikh dan masa direkodkan.
- Keputusan dipautkan kepada pusingan dan rekod penilaian.
- Penilaian asal kekal immutable.
- Keputusan Managing Admin tidak boleh ditulis seolah-olah ia keputusan sebulat suara atau majoriti penilai.
- Perubahan keputusan kemudian menghasilkan rekod sejarah baharu.

Sistem membezakan penilaian individu, hasil penilaian pusingan dan keputusan akhir Managing Admin.

### 12.7 Status TAFAKUT

Status:

- `PASS`
- `FAIL`
- `SUSPEND`
- `ON_HOLD`

**PASS:** Penilaian memenuhi kriteria.

**FAIL:** Penilaian tidak memenuhi kriteria.

**SUSPEND:** Kelayakan penyertaan digantung.

**ON_HOLD:** Proses atau keputusan ditangguhkan.

`SUSPEND` dan `ON_HOLD` tidak mengubah:

- Status login.
- Status akaun.
- Profil Ahbab.
- Sejarah penyertaan.
- Rekod Jemaah.

Keputusan `FAIL` bukan larangan kekal. Tiada had percubaan atau tempoh menunggu wajib dalam baseline ini.

### 12.8 Borang dan Template TAFAKUT

Jenis borang yang dikenal pasti termasuk Type A, Type B dan Type C.

Admin pada skop lebih tinggi atau lebih luas mengurus:

- Jenis borang.
- Template dan versi template.
- Kriteria.
- Soalan dan susunan.
- Jenis input.
- Soalan tambahan.
- Konfigurasi borang.

Admin Takaza memilih jenis dan pusingan yang diluluskan tetapi tidak boleh mengubah template induk.

Setiap perubahan template menghasilkan versi baharu. Versi lama dikekalkan dan dipautkan kepada rekod penilaian yang menggunakannya.

### 12.9 Sumber Data Borang

Borang boleh mengandungi:

1. Data automatik daripada profil, aktiviti atau sistem.
2. Data yang dimasukkan Ahbab.
3. Data penilaian yang dimasukkan penilai.

Ahbab boleh menyemak data automatik dan memohon pembetulan. Ahbab tidak boleh mengubah terus sumber data asal yang belum disahkan.

Pembetulan melalui pengesahan Admin dan mengekalkan sejarah. Pengesah data tidak semestinya penilai TAFAKUT.

### 12.10 Borang Ahbab

- Ahbab boleh menyimpan borang sebagai `DRAFT`.
- Ahbab boleh menyambung pengisian kemudian.
- Ahbab boleh mengedit sebelum dihantar.
- Selepas dihantar, borang dikunci.
- Pembetulan selepas penghantaran dibuat melalui Admin.
- Versi asal dan pembetulan dikekalkan.

### 12.11 Borang Penilai

- Penilai bertanggungjawab menghantar penilaiannya.
- Penilaian yang telah dihantar tidak boleh diubah.
- Penilaian semula menghasilkan rekod baharu.
- Admin boleh memulangkan borang yang telah dibuka tetapi belum dihantar kepada `DRAFT` dengan sebab direkodkan.
- Penilaian yang telah dihantar tidak boleh dikembalikan kepada `DRAFT`.
- Borang yang telah dibuka tetapi belum dihantar tidak boleh dibatalkan melalui operasi biasa dalam baseline ini.

### 12.12 Maklumat Keputusan dan Notifikasi

- Ahbab dimaklumkan apabila borang dibuka.
- Ahbab dimaklumkan apabila keputusan selesai.
- Ahbab boleh melihat komen dan keputusan akhir selepas proses selesai.
- Ahbab tidak mempunyai fungsi balasan atau maklum balas dalam rekod keputusan TAFAKUT pada baseline ini.
- Penilai menerima notifikasi apabila dilantik.
- Notifikasi menggunakan bahasa pilihan pengguna.
- Tiada peringatan automatik atau tarikh akhir mandatori dalam baseline ini.

## 13. Penarikan Diri Peserta

Penarikan diri ialah hak Ahbab.

### 13.1 Permintaan

- Ahbab boleh meminta untuk menarik diri daripada Takaza.
- Permintaan mesti direkodkan.
- Admin mengesahkan dan merekodkan permintaan yang sah.
- Admin mesti memproses permintaan yang sah.
- Admin tidak boleh menghalang, memveto atau sewenang-wenangnya menolak penarikan diri yang sah.
- Status menjadi `WITHDRAWN` selepas Admin mengesahkan rekod penarikan diri.
- Pengesahan Admin ialah langkah pentadbiran, bukan kuasa budi bicara untuk menafikan hak Ahbab.

### 13.2 Rekod

Sistem merekodkan:

- Ahbab.
- Takaza.
- Rekod penyertaan.
- Tarikh dan masa permintaan.
- Tarikh dan masa pengesahan.
- Admin yang mengesahkan.
- Catatan pentadbiran jika berkenaan.

Permintaan asal mesti dikekalkan. Permintaan belum disahkan tidak boleh dipaparkan seolah-olah penarikan diri telah selesai.

### 13.3 Kesan

- Rekod penyertaan tidak dipadam.
- Sejarah penyertaan kekal.
- Penarikan diri tidak mengubah status akaun Ahbab.
- Penarikan diri tidak secara automatik mengubah keahlian Jemaah.
- Penarikan diri tidak mengubah rekod penyertaan dalam Takaza lain.

## 14. Penyingkiran Peserta

Admin yang mempunyai kuasa boleh menyingkirkan peserta mengikut peraturan yang diluluskan.

### 14.1 Syarat

- Justifikasi daripada sekurang-kurangnya seorang Admin lain diperlukan.
- Admin kedua memberikan justifikasi, bukan kuasa veto.
- Managing Admin membuat keputusan akhir.
- Sebab penyingkiran direkodkan.
- Justifikasi Admin kedua dikekalkan secara berasingan.
- Ahbab dimaklumkan tentang penyingkiran dan sebabnya.
- Status penyingkiran ialah `REMOVED`.

### 14.2 Rekod

Sistem merekodkan:

- Ahbab dan Takaza.
- Rekod penyertaan.
- Sebab penyingkiran.
- Justifikasi Admin kedua.
- Managing Admin yang membuat keputusan.
- Tarikh dan masa.
- Notifikasi kepada Ahbab.
- Sejarah perubahan status.

Rekod penyertaan asal tidak boleh dipadam.

### 14.3 Withdrawal dan Removal

`WITHDRAWN` dan `REMOVED` ialah dua keadaan berbeza.

- `WITHDRAWN`: Ahbab meminta untuk menarik diri.
- `REMOVED`: Admin membuat keputusan menyingkirkan Ahbab.

Kedua-duanya tidak boleh dianggap sama atau ditukar antara satu sama lain tanpa proses dan rekod yang sah.

## 15. Rayuan dan Penyertaan Semula

### 15.1 Rayuan

Ahbab boleh membuat rayuan terhadap keputusan penyingkiran.

- Rayuan diputuskan oleh Admin dengan skop lebih tinggi atau lebih luas.
- Admin yang membuat keputusan penyingkiran asal tidak boleh menjadi penyemak rayuan.
- Rayuan tidak secara automatik mengubah status penyertaan.
- Jika rayuan diluluskan, keputusan penyingkiran boleh dibatalkan.
- Penyertaan boleh dipulihkan tanpa proses penyertaan baharu, tertakluk kepada keputusan rayuan.
- Rekod penyingkiran asal mesti kekal.
- Jika rayuan ditolak, Ahbab boleh memohon semula melalui proses penyertaan biasa dan TAFAKUT jika diperlukan.

### 15.2 Rekod Rayuan

Rekod mesti mengandungi:

- Keputusan penyingkiran asal.
- Permohonan rayuan.
- Tarikh rayuan.
- Admin penyemak.
- Tarikh keputusan.
- Keputusan rayuan.
- Justifikasi.
- Perubahan status penyertaan jika ada.

### 15.3 Penyertaan Semula

Jika Ahbab mahu menyertai semula Takaza yang sama atau Takaza lain:

- Rekod penyertaan baharu diwujudkan.
- Rekod lama dikekalkan.
- Rekod baharu dipautkan kepada sejarah terdahulu.
- Persetujuan dan TAFAKUT ditentukan oleh kaedah serta kriteria semasa.
- Penyertaan baharu tidak boleh menulis ganti rekod lama.

Perincian edge case penyertaan semula kekal tertakluk kepada ODR-010.

## 16. Pemindahan Peserta

Pemindahan peserta ke Takaza lain bukan perubahan biasa pada rekod penyertaan asal.

Pemindahan memerlukan:

1. Persetujuan pihak berkaitan.
2. TAFAKUT baharu bagi Takaza penerima.
3. Keputusan Admin.
4. Rekod penyertaan baharu.
5. Rekod penyertaan asal dikekalkan.

Takaza penerima menggunakan syarat kelayakan sendiri. Pemindahan tidak boleh dilakukan secara senyap.

## 17. Aktiviti dan Kehadiran

Aktiviti Takaza tidak dihadkan kepada tiga aktiviti tetap. Admin menentukan aktiviti yang diperlukan mengikut Takaza.

Aktiviti boleh berlaku pada peringkat:

- Pra-permulaan.
- Hari permulaan.
- Sepanjang Takaza.
- Sebelum tarikh tamat.
- Hari tarikh tamat.

Senarai ini bukan bilangan atau urutan aktiviti yang wajib.

### 17.1 Sumber Aktiviti

Admin boleh:

- Memilih rekod Aktiviti Khidmat sedia ada.
- Mencipta aktiviti baharu untuk Takaza.

Jika aktiviti sedia ada dipilih, sistem menggunakan semula maklumat aktiviti asal yang berkaitan. Hubungan aktiviti dengan Takaza direkodkan.

### 17.2 Pengesahan Aktiviti

- Admin merekodkan pengesahan aktiviti.
- Amer merekodkan pengesahan yang berkaitan.
- Kehadiran dan catatan disimpan berasingan daripada status lifecycle Takaza.
- Ketidakhadiran seseorang tidak secara automatik membatalkan Takaza.
- Aktiviti boleh mempunyai rekod peserta, kehadiran dan catatan.
- Perubahan aktiviti mempunyai sejarah.

Template aktiviti boleh dikembangkan kemudian.

**Status: OPEN — ODR-014**

## 18. Aliran Pembentukan dan Pengurusan Takaza

Aliran operasi baseline:

1. Admin mencipta dan mengkonfigurasi Takaza.
2. Admin menentukan kaedah penyertaan dan kriteria.
3. KAWAIF disediakan atau dikemas kini jika diperlukan.
4. Admin mengaitkan Takaza dengan Jemaah yang berkenaan.
5. Sistem mengenal pasti calon melalui kaedah yang dikonfigurasi.
6. Ahbab memberikan persetujuan apabila diwajibkan.
7. TAFAKUT dijalankan jika diwajibkan.
8. Admin mengesahkan peserta selepas proses berkaitan selesai.
9. Admin melantik Amer selepas calon menjadi peserta yang disahkan.
10. Admin melantik Supervisor jika diperlukan.
11. Aktiviti pra-permulaan ditetapkan.
12. Amer Jemaah menyemak tarikh cadangan mula dan bersetuju atau mencadangkan tarikh baharu.
13. Admin mengesahkan dan mengunci tarikh rasmi.
14. Takaza menjalankan aktiviti mengikut jadual.
15. Bayan Hidayat dijalankan pada tarikh mula.
16. Selepas Bayan Hidayat, sistem menjana Percha secara automatik.
17. Aktiviti Wapsi dan aktiviti tarikh tamat dijalankan.
18. Admin mengesahkan aktiviti tarikh tamat selesai.
19. Amer menyediakan dan menghantar laporan penuh Takaza.
20. Admin mengesahkan semua syarat penyelesaian dipenuhi.
21. Takaza ditukar kepada `COMPLETED`.

Langkah tertentu boleh berlaku mengikut konfigurasi dan keadaan Takaza. Syarat penyelesaian yang diwajibkan tidak boleh dilangkau.

## 19. Percha

Percha dijana secara automatik selepas Bayan Hidayat.

Maklumat Percha:

- Nombor Percha.
- Jemaah.
- Tempat atau lokasi pembentukan.
- Halqah.
- Laluan atau route.
- Destinasi.
- Tarikh Bayan Hidayat.
- Kharguzari.
- Tarikh Bayan Wapsi.
- Aktiviti pada tarikh tamat Takaza.

Percha mesti dikaitkan dengan Takaza yang berkenaan.

### 19.1 Pindaan Percha

- Admin boleh mencadangkan pindaan.
- Pindaan memerlukan kelulusan Admin kedua yang berbeza daripada Admin yang mencadangkan.
- Admin yang mencadangkan pindaan tidak boleh meluluskan pindaan sendiri.
- Jika diluluskan, pindaan direkodkan sebagai versi baharu.
- Jika ditolak, rekod asal kekal tidak berubah.
- Admin boleh mengemukakan semula pindaan.
- Semua versi, keputusan dan sejarah mesti dikekalkan.

### 19.2 Rekod Pindaan

Sistem merekodkan:

- Versi Percha asal.
- Cadangan pindaan.
- Admin yang mencadangkan.
- Tarikh dan masa cadangan.
- Admin yang menyemak.
- Keputusan kelulusan atau penolakan.
- Tarikh dan masa keputusan.
- Sebab atau komen jika berkaitan.
- Versi Percha selepas kelulusan.

Percha asal tidak boleh ditulis ganti sehingga kehilangan sejarah.

## 20. Kharguzari

Kharguzari ialah rekod laporan individu semasa aktiviti berkaitan.

Kharguzari individu perlu dihantar satu hari sebelum Bayan Wapsi.

### 20.1 Pihak yang Boleh Merekod

- Ahbab untuk rekod sendiri.
- Admin dalam skop kuasa yang dibenarkan.

Amer boleh mengakses rekod yang dibenarkan untuk menyediakan laporan penuh Takaza.

### 20.2 Integriti

- Kharguzari asal tidak boleh diubah selepas dihantar.
- Susulan atau komen dibuat sebagai rekod berasingan.
- Penulis boleh mengedit komen sendiri.
- Laporan asal kekal sebagai rekod sejarah.
- Admin tidak boleh mengubah laporan asal secara senyap.
- Pembetulan selepas penghantaran mesti menjadi rekod pembetulan berasingan.
- Rekod pembetulan menyimpan nilai asal, nilai pembetulan, pelaku, masa dan sebab.

### 20.3 Akses

- Ahbab hanya boleh melihat Kharguzari sendiri.
- Admin boleh melihat rekod dalam skop yang dibenarkan.
- Amer boleh mengakses rekod yang diperlukan untuk laporan penuh Takaza.
- Pengguna tidak boleh melihat rekod di luar skop kebenaran.

## 21. Laporan Penuh Takaza oleh Amer

Amer wajib menyediakan dan menghantar laporan penuh Takaza.

Laporan penuh Amer ialah syarat wajib sebelum Takaza boleh berstatus `COMPLETED`.

### 21.1 Kandungan dan Tanggungjawab

- Amer bertanggungjawab menyediakan laporan penuh.
- Laporan mesti berkaitan dengan Takaza yang diurus.
- Amer boleh menggunakan Kharguzari dan rekod aktiviti yang dibenarkan.
- Laporan dihantar melalui rekod rasmi sistem.
- Laporan asal tidak boleh diubah selepas dihantar.
- Komen atau susulan disimpan sebagai rekod berasingan.

Akses laporan tertakluk kepada UAC dan skop yang diluluskan.

### 21.2 Laporan Lewat

Jika aktiviti tarikh tamat selesai tetapi laporan belum diterima:

- Status laporan menjadi `OVERDUE` apabila tarikh akhir yang ditetapkan telah berlalu.
- Takaza tidak boleh bertukar kepada `COMPLETED`.
- Amer kekal bertanggungjawab menghantar laporan.
- Admin boleh melanjutkan tarikh akhir dengan sebab.
- Tarikh akhir asal mesti dikekalkan.
- Setiap lanjutan direkodkan.
- Pelanjutan tidak secara automatik menyelesaikan laporan.
- Laporan kekal `OVERDUE` sehingga dihantar.

### 21.3 Rekod Lanjutan

Sistem mengekalkan:

- Tarikh akhir asal.
- Tarikh akhir semasa.
- Permintaan atau tindakan lanjutan.
- Admin yang memberikan lanjutan.
- Sebab lanjutan.
- Tarikh dan masa perubahan.
- Tarikh dan masa penghantaran laporan.

## 22. Penyelesaian Takaza

Takaza hanya boleh berstatus `COMPLETED` apabila semua syarat penyelesaian yang diwajibkan telah dipenuhi.

Syarat baseline:

1. Admin mengesahkan aktiviti tarikh tamat selesai.
2. Amer menghantar laporan penuh Takaza.
3. Semua syarat penyelesaian yang diwajibkan dipenuhi.
4. Pengesahan penyelesaian direkodkan.

Jika laporan belum diterima:

- Takaza tidak boleh `COMPLETED`.
- Laporan kekal tertunggak atau `OVERDUE`.
- Admin boleh melanjutkan tarikh akhir dengan sebab.
- Pelanjutan tidak secara automatik menyelesaikan Takaza.

Takaza tidak boleh auto-complete hanya kerana tarikh tamat telah berlalu.

### 22.1 Rekod Pengesahan

Sistem merekodkan:

- Takaza berkaitan.
- Aktiviti akhir yang disahkan.
- Laporan penuh Amer.
- Admin yang mengesahkan.
- Tarikh dan masa pengesahan.
- Status sebelum dan selepas.
- Syarat tambahan yang diwajibkan.

### 22.2 Perubahan Selepas COMPLETED

**Status: OPEN DECISION — ODR-008**

Jangan membenarkan pembukaan semula atau pindaan retrospektif secara automatik. Rekod penyelesaian asal mesti dikekalkan.

## 23. Pembatalan Takaza dan Requires Attention

Pembatalan Takaza secara automatik mewujudkan kes `Requires Attention`.

Kes tersebut mengenal pasti:

- Takaza yang dibatalkan.
- Jenis Main atau Sub Takaza.
- Main Takaza berkaitan jika berkenaan.
- Ahbab yang terjejas.
- Rekod penyertaan yang terlibat.
- Tindakan susulan yang diperlukan.

### 23.1 Kesan Pembatalan

- Pembatalan tidak secara automatik membatalkan semua penyertaan.
- Pembatalan tidak secara automatik menukar semua peserta kepada `CANCELLED`.
- Pembatalan tidak secara automatik menukar peserta kepada `WITHDRAWN`.
- Admin mengurus setiap peserta yang terjejas secara individu.
- Sejarah pembatalan dan keputusan individu mesti dikekalkan.

### 23.2 Case Management

Aliran penuh Case Management masih belum dimuktamadkan dan kekal `ON HOLD`.

Hanya proses minimum `Requires Attention` berkaitan pembatalan Takaza termasuk dalam baseline ini.

Jangan membangunkan workflow Case Management penuh atau menambah kategori kes lain tanpa keputusan yang diluluskan.

Rujukan: ODR-006.

## 24. Arkib Takaza Tahunan

Arkib tahunan ialah rekod sejarah Takaza dan bukan mekanisme pemadaman.

### 24.1 Akses

- Admin boleh melihat arkib mengikut skop kuasa.
- Ahbab boleh melihat arkib Takaza yang pernah disertainya, termasuk apabila akaunnya tidak lagi aktif, tertakluk kepada polisi akses dan keselamatan.
- Ahbab tidak boleh melihat rekod Takaza orang lain tanpa kebenaran.
- Akses arkib mesti menggunakan authorization server-side.

### 24.2 Maklumat Arkib

Arkib menyokong:

- Bilangan Main Takaza.
- Bilangan Sub Takaza.
- Bilangan peserta.
- Pecahan status penyertaan.
- Takaza mengikut tahun.
- Takaza mengikut status.
- Rekod sejarah.
- Laporan berkaitan.

Statistik mesti membezakan Main Takaza dan Sub Takaza.

### 24.3 Penapis

Penapis asas:

- Negara.
- Tahun.
- Status.

Penapis Main Takaza sebagai pilihan tambahan masih belum dimuktamadkan.

Rujukan: ODR-013.

### 24.4 Pembentukan dan Pembetulan

- Arkib dijana secara automatik sebagai baseline.
- Admin boleh menambah maklumat yang dibenarkan.
- Penambahan maklumat tidak boleh mengubah rekod operasi asal secara senyap.
- Pembetulan mempunyai sejarah dan audit.
- Polisi pembetulan mengikut jenis data dan skop Admin masih belum dimuktamadkan.
- Eksport PDF atau Excel tidak termasuk dalam baseline.

Rujukan: ODR-007.

## 25. Annual Summary

Annual Summary ialah rekod ringkasan yang berasingan daripada operasi harian Takaza.

Ringkasan boleh disediakan bagi:

- Keseluruhan negara.
- Setiap Main Takaza.
- Setiap Sub Takaza.

Ringkasan biasanya disediakan selepas Takaza selesai. Ringkasan interim boleh dibuat ketika Takaza masih aktif.

### 25.1 Status

- `DRAFT`
- `INTERIM`
- `FINAL`

Status ringkasan tidak mengubah status Takaza.

### 25.2 Kandungan

- Statistik.
- Catatan.
- Ulasan Admin.

Baseline kandungan ialah teks dan statistik. Lampiran fail tidak termasuk dalam skop semasa.

### 25.3 Integriti

- Annual Summary tidak menggantikan rekod operasi.
- Perubahan ringkasan tidak boleh mengubah rekod peserta atau laporan asal.
- Status ringkasan berasingan daripada status Takaza.
- Sejarah penyediaan dan perubahan dikekalkan.

## 26. Juhud Reports

Juhud Reports ialah modul penerbitan yang berasingan daripada:

- Laporan operasi Takaza.
- Laporan penuh Amer.
- Kharguzari individu.
- Arkib Takaza Tahunan.
- Annual Summary.

Peraturan penerbitan, editorial workflow dan access permission Juhud Reports ditentukan dalam dokumen modul berasingan.

Jangan mencampurkan fungsi penerbitan Juhud Reports dengan rekod operasi Takaza.

## 27. Komen dan Perbincangan Takaza

Komen boleh digunakan untuk perbincangan berkaitan laporan penuh Takaza.

Pihak yang dibenarkan boleh memberikan komen mengikut authorization:

- Amer.
- Admin.
- Peserta yang dibenarkan.

Peraturan:

- Penulis boleh mengedit komen sendiri mengikut peraturan yang diluluskan.
- Komen dan sejarah perubahan disimpan.
- Hak akses tertakluk kepada status penyertaan dan kebenaran pengguna.
- Komen tidak menggantikan laporan rasmi.
- Rekod laporan asal tidak boleh diubah melalui fungsi komen.
- Komen tidak boleh digunakan untuk memintas proses keputusan rasmi.

Perbincangan Takaza bukan CMS atau Juhud Reports.

## 28. Notifikasi

Notifikasi mesti menggunakan bahasa pilihan pengguna.

Peristiwa yang memerlukan notifikasi termasuk:

- Calon penyertaan dikenal pasti.
- Permohonan menyertai Takaza.
- Pencalonan Admin.
- Permintaan persetujuan Ahbab.
- Pengesahan peserta.
- Keputusan TAFAKUT.
- Pelantikan penilai dan penilai ketiga.
- Keputusan akhir Managing Admin.
- Pelantikan, penggantian dan penamatan Amer.
- Pelantikan dan perubahan pelantikan Supervisor.
- Permintaan dan pengesahan penarikan diri.
- Penyingkiran peserta.
- Keputusan rayuan.
- Perubahan kapasiti atau tarikh.
- Aktiviti Takaza.
- Penjanaan dan pindaan Percha.
- Kharguzari.
- Laporan penuh Amer.
- Laporan lewat dan lanjutan tarikh.
- Penyelesaian dan pembatalan Takaza.
- Penciptaan kes `Requires Attention`.

Tiada peringatan automatik atau tarikh akhir mandatori melainkan diluluskan secara khusus dalam keputusan atau konfigurasi kemudian.

Notifikasi tidak boleh mendedahkan maklumat di luar skop kebenaran penerima.

## 29. Audit dan Sejarah

Sistem mesti mengekalkan sejarah bagi:

- Penciptaan Main/Sub Takaza.
- Perubahan status dan tarikh.
- Hubungan Main/Sub dan Jemaah.
- Calon dan peserta.
- Kaedah penyertaan.
- Permohonan, pencalonan dan persetujuan.
- Pengesahan peserta dan perubahan kapasiti.
- KAWAIF dan pengesahannya.
- Pelantikan penilai TAFAKUT.
- Penilaian, penilai ketiga dan pusingan tambahan.
- Penggantian penilai.
- Keputusan akhir Managing Admin.
- Pelantikan, penggantian dan penamatan Amer.
- Pelantikan Supervisor.
- Penarikan diri, penyingkiran dan rayuan.
- Penyertaan semula dan pemindahan peserta.
- Aktiviti dan kehadiran.
- Percha dan pindaan Percha.
- Kharguzari dan pembetulan.
- Laporan penuh Amer dan lanjutan tarikh.
- Pengesahan penyelesaian.
- Pembatalan dan kes susulan.
- Arkib tahunan dan Annual Summary.
- Komen dan perubahan berkaitan.

### 29.1 Kandungan Audit

Rekod audit mengandungi, mengikut kesesuaian:

- Entiti dan ID rekod.
- Nilai lama dan baharu.
- Pelaku.
- Tarikh dan masa.
- Sebab atau justifikasi.
- Kelulusan berkaitan.
- Rekod penilaian atau keputusan.
- Rekod permohonan dan pengesahan.
- Skop kuasa yang digunakan.

### 29.2 Integriti Sejarah

- Rekod sejarah tidak boleh dipadam melalui operasi biasa.
- Penilaian TAFAKUT yang telah dihantar tidak boleh diubah.
- Keputusan Managing Admin disimpan berasingan daripada penilaian asal.
- Laporan asal tidak boleh diubah selepas dihantar.
- Rekod penyertaan asal mesti dikekalkan.
- Pindaan Percha mengekalkan semua versi.
- Pembetulan arkib mengekalkan sejarah.
- Tindakan sensitif mempunyai audit trail.

## 30. Authorization dan Dashboard

Setiap modul Takaza mesti menguatkuasakan authorization di backend.

Dashboard visibility bukan authorization. Menyembunyikan menu atau butang tidak menggantikan pemeriksaan permission di backend.

Authorization mengambil kira:

- Role.
- Country scope.
- Organization scope.
- Takaza scope.
- Record ownership atau relationship.
- Explicit delegation jika diluluskan.
- Status workflow.
- Status penyertaan.
- Status pelantikan.

UAC Matrix menentukan baseline permission. Dashboard and Navigation Specification menentukan paparan dan navigasi.

Pengguna tidak boleh memperoleh akses hanya kerana komponen frontend atau navigation item dipaparkan.

Backend tidak boleh menerima role, country atau Takaza scope daripada client sebagai bukti kuasa. Semua tindakan mesti disahkan berdasarkan identiti dan authorization sebenar.

## 31. Perkara Belum Dimuktamadkan

Perkara berikut mesti kekal terbuka sehingga disahkan melalui daftar keputusan rasmi.

### 31.1 Supervisor Authority and Eligibility

**Status: OPEN / PROVISIONAL — ODR-004**

Perlu dimuktamadkan:

- Sama ada Supervisor wajib menjadi peserta.
- Skop tugas dan tanggungjawab.
- Kuasa membuat keputusan.
- Akses kepada rekod peserta dan laporan.
- Hubungan dengan Amer dan Admin.
- Kuasa bertindak bagi pihak Amer atau Admin.
- Keperluan delegation.
- Kelayakan tambahan dan keperluan TAFAKUT.

### 31.2 DIRECT_ASSIGNMENT Participation Conditions

**Status: OPEN — ODR-005**

Perlu dimuktamadkan:

- Persetujuan Ahbab.
- Keperluan TAFAKUT.
- Syarat kelayakan.
- Proses penugasan.
- Penolakan atau tiada respons.
- Perbezaan syarat Main dan Sub Takaza.

### 31.3 KAWAIF Structure

**Status: NEEDS FURTHER DEFINITION**

Perlu dimuktamadkan:

- Kategori.
- Kriteria.
- Skor jika digunakan.
- Kelayakan.
- Struktur rujukan.
- Kuasa pengurusan dan pengesahan.

### 31.4 TAFAKUT Form and Criteria

**Status: NEEDS FURTHER DEFINITION**

Perlu dimuktamadkan:

- Jenis borang.
- Template Type A, Type B dan Type C.
- Kriteria setiap jenis.
- Soalan dan susunan.
- Input type.
- Versi template.
- Kriteria tambahan.

Peraturan asas penilai, penilai ketiga, pusingan tambahan dan keputusan akhir Managing Admin yang telah disahkan tidak boleh dianggap terbuka semula.

### 31.5 Annual Archive Correction Policy

**Status: OPEN — ODR-007**

Perlu dimuktamadkan:

- Jenis maklumat yang boleh dibetulkan.
- Skop Admin yang boleh membuat pembetulan.
- Keperluan justifikasi dan kelulusan kedua.
- Kesan kepada statistik dan ringkasan sejarah.
- Kaedah mengekalkan nilai asal.

### 31.6 Post-Completion Changes

**Status: OPEN — ODR-008**

Perlu dimuktamadkan:

- Sama ada Takaza boleh dibuka semula.
- Kuasa meluluskan pembukaan semula.
- Maklumat yang boleh dibetulkan.
- Kesan kepada laporan, kehadiran dan Percha.
- Kesan kepada Arkib dan Annual Summary.
- Keperluan audit.

### 31.7 Case Management

**Status: ON HOLD — ODR-006**

Perlu dimuktamadkan:

- Kategori kes.
- Pemilikan dan penugasan kes.
- Status dan workflow.
- Siasatan dan semakan.
- Escalation.
- Kuasa penutupan.
- Rayuan dan susulan.
- Notifikasi dan audit.

Hanya proses minimum `Requires Attention` akibat pembatalan Takaza termasuk dalam baseline.

### 31.8 Annual Archive Main Takaza Filter

**Status: OPEN — ODR-013**

Perlu dimuktamadkan:

- Sama ada filter Main Takaza diperlukan.
- Pengelompokan Sub Takaza.
- Paparan Admin dan Ahbab.
- Kesan kepada statistik.

### 31.9 Event Templates

**Status: OPEN — ODR-014**

Perlu dimuktamadkan:

- Keperluan template global.
- Template peringkat negara atau Takaza.
- Medan yang boleh diubah.
- Versioning.
- Penggunaan semula.
- Kuasa mencipta, mengubah dan mempersarakan template.

### 31.10 Rejoining and Reactivation Edge Cases

**Status: OPEN — LIMITED SCOPE — ODR-010**

Perlu dimuktamadkan:

- Keadaan khusus penyertaan semula.
- Kesahan keputusan TAFAKUT terdahulu dalam keadaan tertentu.
- Keperluan semakan tambahan.
- Hubungan dengan keahlian Jemaah.

Peraturan yang telah disahkan tidak boleh dibuka semula:

- `WITHDRAWN` dan `REMOVED` berbeza.
- Penyertaan semula menghasilkan rekod baharu yang dipautkan kepada sejarah lama.
- Rekod penyertaan lama mesti dikekalkan.
- Password Reset tidak mengaktifkan semula akaun `DISABLED` atau `SUSPENDED`.
- Account reactivation dan participation rejoining ialah dua proses berasingan.

## 32. Kriteria Penerimaan Fungsi

Keperluan Takaza hanya boleh dianggap memenuhi spesifikasi apabila:

1. Hanya Main Takaza dan Sub Takaza dibenarkan.
2. Sub Takaza tidak boleh mempunyai anak.
3. Main dan Sub Takaza mematuhi had dua tahap dan skop negara.
4. Lifecycle Main dan Sub Takaza berasingan.
5. Jemaah Membership tidak disamakan dengan Takaza Participation.
6. Peserta hanya disahkan selepas proses yang diwajibkan selesai.
7. Setiap Takaza mempunyai Amer sendiri.
8. Amer hanya dilantik selepas menjadi peserta yang disahkan.
9. TAFAKUT mematuhi peraturan dua penilai, penilai ketiga dan pusingan tambahan.
10. Penilaian yang dihantar kekal immutable.
11. Keputusan Managing Admin direkodkan berasingan daripada penilaian.
12. `WITHDRAWN` dan `REMOVED` kekal berbeza.
13. Kapasiti yang diturunkan tidak menyingkirkan peserta secara automatik.
14. Pemindahan peserta menghasilkan rekod penyertaan baharu.
15. Pindaan Percha memerlukan Admin kedua yang berbeza.
16. Kharguzari dan laporan asal tidak boleh diubah secara senyap.
17. Takaza tidak boleh `COMPLETED` tanpa laporan penuh Amer.
18. Pembatalan mewujudkan `Requires Attention`.
19. Arkib dan Annual Summary tidak mengubah rekod operasi asal.
20. Authorization dikuatkuasakan di backend.
21. Semua tindakan penting mempunyai audit trail.
22. Perkara terbuka tidak dilaksanakan seolah-olah telah diluluskan.

## 33. Status Pelaksanaan dan Working Rules

**Implementation Status: NEEDS VERIFICATION**

Dokumen ini menetapkan keperluan, bukan bukti pelaksanaan.

Status fungsi mesti disahkan melalui:

- Pemeriksaan kod frontend dan backend.
- Pemeriksaan schema dan migration.
- Ujian authorization.
- Ujian lifecycle dan workflow.
- Ujian audit trail.
- Ujian integrasi.
- Bukti pelaksanaan yang boleh diulang.

Peraturan pembangunan:

- Jangan bina cascade status, tarikh atau penamatan Main kepada Sub Takaza.
- Jangan benarkan Sub Takaza mempunyai anak.
- Jangan benarkan Main dan Sub Takaza berada dalam negara berbeza dalam baseline semasa.
- Jangan samakan Jemaah Membership dengan Takaza Participation.
- Jangan wujudkan entiti V2 berasingan bernama Project Member.
- Jangan melantik Amer sebelum calon menjadi peserta yang disahkan.
- Jangan anggap TAFAKUT PASS sebagai kelulusan penyertaan atau pelantikan automatik.
- Jangan anggap `DIRECT_ASSIGNMENT` mengetepikan persetujuan atau TAFAKUT.
- Jangan anggap Supervisor mempunyai kuasa yang belum diluluskan.
- Jangan gunakan semula penilai lama dalam pusingan TAFAKUT tambahan.
- Jangan benarkan penilai melihat penilaian penilai lain sebelum kedua-duanya menghantar.
- Jangan ubah penilaian TAFAKUT yang telah dihantar.
- Jangan campurkan penilai ketiga bagi percanggahan dengan dua penilai baharu bagi pusingan tambahan.
- Jangan tulis keputusan Managing Admin ke atas rekod penilai.
- Jangan abaikan justifikasi apabila keputusan akhir berbeza daripada majoriti penilai.
- Jangan sekat penarikan diri yang sah.
- Jangan samakan `WITHDRAWN` dengan `REMOVED`.
- Jangan padam sejarah penyertaan.
- Jangan auto-remove peserta apabila kapasiti dikurangkan.
- Jangan pindahkan peserta tanpa proses dan rekod penyertaan baharu.
- Jangan auto-complete Takaza apabila tarikh tamat berlalu.
- Jangan lengkapkan Takaza tanpa laporan penuh Amer.
- Jangan auto-cancel penyertaan apabila Takaza dibatalkan.
- Jangan membangunkan Case Management penuh ketika statusnya `ON HOLD`.
- Jangan benarkan Admin meluluskan pindaan Percha sendiri.
- Jangan ubah laporan asal atau Kharguzari asal secara senyap.
- Jangan benarkan pembetulan arkib menulis ganti rekod operasi asal.
- Jangan membangunkan eksport PDF atau Excel untuk Arkib dalam baseline ini.
- Jangan mencampurkan Juhud Reports dengan laporan operasi Takaza.
- Jangan menggunakan frontend sebagai satu-satunya kawalan authorization.
- Jangan menerima role, country atau Takaza scope daripada client sebagai bukti kuasa.
- Jangan membina semula jadual database sedia ada tanpa audit schema.
- Jangan menyatakan fungsi sebagai `IMPLEMENTED` tanpa bukti kod dan ujian.
- Semua tindakan penting mesti mengekalkan sejarah dan audit trail.
- Semua perkara belum diputuskan mesti kekal dengan status sebenar.

Tiada perubahan kod, migration atau production deployment dibenarkan berdasarkan dokumen ini sahaja.

## 34. Dokumen Berkaitan

Dokumen ini mesti dibaca bersama:

- `MASTER-DECISION-REGISTER.md`
- `OPEN-DECISIONS-REGISTER.md`
- `MODULE_REQUIREMENTS.md`
- `AUTH.md`
- `UAC-MATRIX.md`
- `JMV2-001-AHBAB-PROFILE-ACCOUNT-MANAGEMENT.md`
- `JMV2-002-ORGANIZATION-STRUCTURE-GOVERNANCE.md`
- `JMV2-003-SYUKBAH-MANAGEMENT.md`
- `REGISTRATION-TO-USER-LIFECYCLE-SPEC.md`
- `AUDIT-NOTIFICATION-SPEC.md`
- `DASHBOARD-NAVIGATION-SPEC.md`
- `PROJECT-IMPLEMENTATION-STATUS.md`
- `REPOSITORY-DISPOSITION.md`

Jika terdapat percanggahan:

1. Master Decision Register menjadi rujukan bagi keputusan yang telah disahkan.
2. Open Decisions Register menjadi rujukan bagi perkara yang belum diputuskan.
3. UAC Matrix menentukan authorization dan skop akses.
4. Dokumen organisasi menentukan struktur dan kuasa organisasi.
5. Dokumen ini menentukan pengurusan Takaza.
6. Dokumen modul berkaitan menentukan workflow operasi khusus.

Status `OPEN`, `PENDING`, `PROVISIONAL` atau `ON HOLD` mesti dikekalkan mengikut status sebenar.

---

**Document Status:** REQUIREMENTS BASELINE — FOR REVIEW
**Version:** 1.3
**Last Updated:** 1 December 2026
**Next Review:** Supervisor Authority, DIRECT_ASSIGNMENT Conditions, KAWAIF Structure, TAFAKUT Templates, Archive Correction Policy, Post-Completion Changes and Case Management.

**Tamat — Takaza Management**
