# JUHUDMANAGER V2 — SYUKBAH MANAGEMENT

**Document ID:** JMV2-003  
**Version:** 1.3 — Consolidated Requirements Baseline  
**Status:** REQUIREMENTS BASELINE — FOR REVIEW  
**Last Updated:** 1 December 2026  
**Repository Path:** `v2/docs/JMV2-003-SYUKBAH-MANAGEMENT.md`

---

## 1. Tujuan

Dokumen ini menetapkan keperluan pengurusan Syukbah dalam JuhudManager V2, termasuk identiti, konfigurasi, pengaktifan, pentadbiran, pelantikan, tugasan, perbincangan, laporan dan audit.

Syukbah ialah struktur fungsi dan pentadbiran yang berasingan daripada hierarki organisasi utama.

Dokumen ini menjadi rujukan khusus bagi modul Syukbah. Ia tidak menggantikan:

- Struktur organisasi dan tadbir urus dalam JMV2-002.
- Authorization dan skop akses dalam UAC Matrix.
- Pengurusan profil Ahbab dalam JMV2-001.
- Pengurusan Takaza dalam JMV2-004.
- Dasar audit dan notifikasi dalam dokumen berkaitan.

Keperluan dalam dokumen ini tidak membuktikan bahawa fungsi telah dilaksanakan.

## 2. Prinsip Asas

1. Syukbah bukan peringkat hierarki organisasi.
2. Syukbah tidak menggantikan struktur Markaz.
3. Senarai asas Syukbah dikendalikan pada peringkat global.
4. Tidak semua Syukbah wajib diaktifkan pada setiap negara atau peringkat organisasi.
5. Negara boleh menggunakan Syukbah yang dibenarkan mengikut proses dan kuasa yang sah.
6. Syukbah tambahan negara mesti melalui proses kelulusan yang ditetapkan.
7. Setiap Syukbah mempunyai identiti dan rekod tersendiri.
8. Admin Syukbah mempunyai kuasa dalam Syukbah dan skop yang diluluskan sahaja.
9. Admin Syukbah bukan secara automatik Admin Markaz atau Admin Takaza.
10. System role, jawatan organisasi, appointment dan delegation ialah konsep yang berasingan.
11. Semua perubahan pentadbiran dan akses mesti boleh diaudit.
12. Sejarah Syukbah mesti dikekalkan walaupun Syukbah dinyahaktifkan atau bersara.

Sistem tidak boleh menganggap semua negara mempunyai hierarki organisasi atau konfigurasi Syukbah yang sama.

## 3. Kategori Syukbah

### 3.1 Global Baseline Syukbah

Global Baseline Syukbah ialah senarai asas Syukbah yang diurus pada peringkat global.

Keperluan:

- `SUPER_ADMIN` mengurus senarai asas global.
- Baseline yang sama menjadi sumber rujukan bagi semua negara.
- Negara tidak boleh mengubah Global Baseline secara unilateral.
- Pengaktifan pada satu negara tidak secara automatik mengaktifkannya di negara lain.
- Tidak semua Syukbah perlu aktif pada setiap negara atau peringkat organisasi.
- Pengurusan baseline global tidak bermaksud `SUPER_ADMIN` menjadi pengurus operasi harian setiap Syukbah negara.

Senarai lengkap, kod rasmi, kategori dan peraturan perubahan Global Baseline masih memerlukan pengesahan.

### 3.2 Additional Country Syukbah

Additional Country Syukbah ialah Syukbah tambahan yang dicadangkan khusus untuk sesebuah negara.

Keperluan:

- Skopnya terhad kepada negara berkenaan selepas kelulusan yang sah.
- Negara lain tidak secara automatik menerima Syukbah tersebut.
- Identiti, tujuan dan skopnya mesti jelas.
- Ia tidak boleh bercanggah dengan Global Baseline tanpa keputusan yang diluluskan.
- Kuasa mencadangkan, menyemak, meluluskan, menggantung dan menamatkannya mesti ditentukan secara rasmi.

**Status: OPEN — ODR-003**

Sistem tidak boleh menyediakan proses penciptaan atau pengaktifan Additional Country Syukbah seolah-olah kuasa kelulusannya telah dimuktamadkan.

## 4. Identiti dan Rekod Syukbah

Setiap Syukbah perlu mempunyai:

- ID unik.
- Kod rasmi.
- Nama rasmi.
- Kategori Syukbah.
- Skop.
- Negara berkaitan, jika berkenaan.
- Peringkat organisasi, jika berkenaan.
- Status.
- Maklumat bahasa.
- Tarikh penciptaan.
- Sejarah perubahan.

### 4.1 Peraturan Identiti

- ID Syukbah tidak boleh digunakan semula selepas penamatan.
- Kod rasmi tidak boleh digunakan semula selepas persaraan.
- Perubahan nama atau kod mesti mempunyai rekod sejarah.
- Perubahan skop tidak boleh menyebabkan rekod lama kehilangan pautan kepada Syukbah asal.
- Syukbah yang tidak lagi digunakan tidak boleh dipadam sehingga kehilangan sejarahnya.
- Perubahan identiti tidak boleh memindahkan rekod sejarah operasi secara automatik.

### 4.2 Sokongan Bahasa

Bahasa asas sistem yang dikenal pasti:

- English (EN)
- Japanese (JP)
- Arabic (AR)
- Malay (MY)
- Indonesian (ID)
- Urdu (UR)

Keperluan:

- Terjemahan disimpan sebagai maklumat bahasa bagi identiti Syukbah yang sama.
- Perbezaan bahasa tidak boleh menghasilkan rekod Syukbah berganda.
- Perubahan terjemahan tidak menghasilkan identiti baharu.
- Nama dan kod rasmi mesti kekal boleh dikenal pasti merentas bahasa.

## 5. Status dan Pengaktifan Syukbah

Syukbah boleh diwujudkan tanpa terus diaktifkan.

Baseline status yang dicadangkan:

- `INACTIVE`
- `ACTIVE`
- `RETIRED`

Status ini perlu diselaraskan dengan reka bentuk database dan keputusan rasmi sebelum pelaksanaan.

### 5.1 Maksud Status

**INACTIVE**

- Syukbah belum digunakan atau sedang tidak digunakan.
- Operasi biasa Syukbah tidak tersedia.
- Pengaktifan kemudian hanya boleh dilakukan oleh pihak yang mempunyai kuasa sah.

**ACTIVE**

- Syukbah tersedia untuk operasi yang dibenarkan.
- Pelantikan pentadbiran boleh dibuat mengikut proses yang diluluskan.
- Semua operasi tertakluk kepada UAC dan skop yang sah.

**RETIRED**

- Syukbah telah bersara.
- Operasi baharu tidak dibenarkan.
- Rekod sejarah dikekalkan.
- Pengaktifan semula memerlukan proses dan keputusan khusus.

### 5.2 Peraturan Pengaktifan

- Pengaktifan dan penyahaktifan mesti direkodkan.
- Pelaku, tarikh dan masa perubahan mesti direkodkan.
- Sebab perubahan direkodkan apabila diperlukan.
- Penyahaktifan tidak memadam sejarah pelantikan atau operasi.
- Syukbah `INACTIVE` tidak boleh menjalankan operasi biasa.
- Syukbah `RETIRED` tidak boleh menerima operasi baharu.
- Pengaktifan semula `RETIRED` tidak boleh dianggap sebagai pengaktifan biasa.

### 5.3 Kesan kepada Pelantikan

Apabila Syukbah dinyahaktifkan atau bersara:

- Operasi baharu yang tidak dibenarkan mesti disekat.
- Sejarah pelantikan Admin dan Deputy dikekalkan.
- Status pelantikan semasa perlu diselesaikan melalui proses yang sah.
- Akses operasi mesti dinilai semula berdasarkan status Syukbah.
- Sejarah tugasan, keputusan dan perbincangan dikekalkan.

Sistem tidak boleh memadam atau mengubah sejarah pelantikan secara automatik tanpa rekod tindakan yang sah.

## 6. Struktur Pentadbiran Syukbah

Setiap Syukbah aktif yang memerlukan pentadbiran mempunyai seorang Admin Syukbah.

Deputy Admin tidak diwajibkan. Seorang atau lebih Deputy boleh dilantik mengikut keperluan dan proses yang diluluskan.

Tidak boleh terdapat dua Admin Syukbah aktif bagi Syukbah dan skop yang sama pada masa yang sama.

Rekod pelantikan perlu mengandungi:

- Individu yang dilantik.
- Syukbah dan skop pelantikan.
- Peringkat organisasi.
- Pihak yang melantik.
- Tarikh mula dan tamat, jika berkenaan.
- Status pelantikan.
- Sebab pelantikan atau penamatan, jika diperlukan.

### 6.1 Admin Syukbah

Admin Syukbah bertanggungjawab:

- Mengurus operasi Syukbah.
- Melaksanakan keputusan yang telah disahkan.
- Menentukan kaedah pelaksanaan yang selaras dengan keputusan.
- Membahagikan tugasan dalam skop yang dibenarkan.
- Memantau tugasan dan kemajuan.
- Menyediakan laporan Syukbah.
- Mengurus perbincangan Syukbah.
- Mengurus Moderator tambahan dalam perbincangan Syukbah sendiri.
- Memastikan rekod dan aktiviti dikendalikan mengikut peraturan.

Admin Syukbah:

- Tidak boleh mengubah keputusan rasmi tanpa proses pindaan yang sah.
- Tidak memperoleh kuasa Admin Markaz atau Admin Takaza secara automatik.
- Tidak boleh melangkaui skop Syukbah yang ditugaskan.
- Tidak boleh melantik dirinya sendiri kepada jawatan atau skop lain.
- Mesti mematuhi UAC Matrix.

### 6.2 Deputy Admin Syukbah

Deputy Admin:

- Membantu Admin Syukbah.
- Menerima tugasan dalam skop yang diberikan.
- Tidak memperoleh semua kuasa Admin secara automatik.
- Tidak boleh menggunakan kuasa di luar skop delegation yang sah.

Mekanisme delegation dan pemangkuan mesti membezakan:

1. Pembahagian tugasan biasa.
2. Delegation kuasa tertentu.
3. Pemangkuan jawatan Admin.

Ketiga-tiganya tidak boleh dianggap sebagai perkara yang sama.

**Status: OPEN — ODR-011**

Sehingga ODR-011 dimuktamadkan, sistem tidak boleh menganggap Deputy mempunyai kuasa acting Admin secara automatik.

### 6.3 Pembahagian Tugasan

Admin Syukbah boleh membahagikan tugasan biasa kepada Deputy dalam skop Syukbah sendiri.

Keperluan:

- Tugasan mempunyai skop yang jelas.
- Tugasan direkodkan.
- Tugasan tidak mengubah jawatan rasmi.
- Tugasan tidak memberikan akses melebihi kuasa pemberi tugasan.
- Tugasan sementara mempunyai tempoh atau syarat penamatan.
- Tugasan tidak boleh digunakan untuk memintas UAC atau kuasa pelantikan.

Pembahagian tugasan biasa tidak sama dengan delegation kuasa rasmi.

## 7. Pelantikan Admin Syukbah

### 7.1 Kelayakan Calon

Baseline kelayakan yang dikenal pasti:

- Calon mestilah Ahbab.
- Calon memenuhi kriteria jawatan yang diluluskan.
- TAFAKUT digunakan jika diwajibkan oleh kriteria yang diluluskan.
- Keputusan TAFAKUT tidak secara automatik menggantikan keputusan pelantikan.

Kriteria terperinci mesti diselaraskan dengan keputusan rasmi.

**Status: OPEN — ODR-012**

### 7.2 Kuasa Pelantikan

Kuasa mencalonkan, menyemak, meluluskan dan menamatkan pelantikan mesti ditentukan melalui struktur tadbir urus dan UAC yang diluluskan.

Perkara yang belum dimuktamadkan:

- Pihak yang boleh mencalonkan.
- Pihak yang menyemak kelayakan.
- Pihak yang meluluskan.
- Pihak yang menamatkan pelantikan.
- Kriteria TAFAKUT yang terpakai.
- Proses penggantian Admin.
- Keperluan persetujuan calon.
- Tempoh dan pembaharuan pelantikan.

Jangan menganggap Local Chief Admin mempunyai kuasa mutlak terhadap semua pelantikan Admin Syukbah tanpa asas kuasa yang disahkan.

### 7.3 Seorang Ahbab Memegang Beberapa Jawatan Admin Syukbah

Seorang Ahbab boleh memegang beberapa pelantikan Admin Syukbah jika setiap pelantikan diluluskan secara berasingan.

Keperluan:

- Setiap pelantikan mempunyai rekod sendiri.
- Pelantikan bagi satu Syukbah tidak secara automatik menamatkan pelantikan di Syukbah lain.
- Penggantian Admin bagi satu Syukbah hanya memberi kesan kepada pelantikan tersebut.
- Setiap pelantikan mempunyai skop kuasa tersendiri.
- Kuasa daripada satu pelantikan tidak boleh digunakan dalam Syukbah lain tanpa authorization yang sah.

## 8. Tugasan Merentas Syukbah

Admin Syukbah boleh diarahkan membantu Syukbah lain oleh pihak yang mempunyai kuasa berkaitan.

Tugasan merentas Syukbah bukan pelantikan Admin baharu.

Keperluan:

- Arahan tugasan dikenal pasti.
- Skop kerja ditetapkan.
- Tempoh tugasan direkodkan.
- Pihak yang memberikan arahan direkodkan.
- Akses tambahan dihadkan kepada keperluan tugasan.
- Akses sementara tamat apabila tugasan atau tempoh berakhir.
- Semua tindakan berkaitan direkodkan.

Tugasan merentas Syukbah mesti dibezakan daripada pelantikan Admin, delegation kuasa rasmi dan bantuan silang organisasi.

## 9. Bantuan Silang Antara Organisasi

Bantuan silang membolehkan Admin Syukbah daripada satu organisasi membantu organisasi lain melalui proses yang sah.

Bantuan silang bukan pertukaran jawatan atau pelantikan Admin kekal dalam organisasi penerima.

### 9.1 Syarat Bantuan Silang

Baseline proses yang ditetapkan:

1. Chief Admin organisasi pemberi bantuan bersetuju.
2. Chief Admin organisasi penerima bantuan bersetuju.
3. Skop dan tempoh bantuan direkodkan.
4. Tugasan dikenal pasti.
5. Akses data dihadkan kepada keperluan tugasan.
6. Akses kepada data sensitif memerlukan justifikasi.
7. Akses sementara tamat apabila tempoh atau tugasan berakhir.
8. Persetujuan dan tindakan direkodkan.

Jika persetujuan yang diwajibkan tiada, bantuan silang tidak boleh diaktifkan.

### 9.2 Rekod Bantuan Silang

Rekod perlu mengandungi:

- Organisasi pemberi bantuan.
- Organisasi penerima bantuan.
- Negara yang terlibat.
- Individu dan Syukbah berkaitan.
- Tugasan dan skop.
- Tempoh bantuan.
- Persetujuan kedua-dua Chief Admin.
- Pihak yang memberikan akses.
- Akses yang diberikan.
- Tarikh mula dan tamat.
- Sejarah perubahan.
- Sebab penamatan, jika berkaitan.

### 9.3 Penamatan

- Akses sementara mesti tamat apabila tempoh atau tugasan berakhir.
- Akses boleh ditamatkan lebih awal oleh pihak yang mempunyai kuasa.
- Penamatan mesti direkodkan.
- Akses tidak boleh kekal selepas tempoh sah.
- Bantuan silang tidak boleh memintas pengasingan data negara.
- Bantuan silang tidak memberikan jawatan Admin kekal dalam organisasi penerima.

## 10. Hubungan dengan Chief Admin

Chief Admin menyelaras hubungan pentadbiran antara Admin Markaz dan Admin Syukbah mengikut skop kuasa yang sah.

Prinsip:

- Chief Admin boleh memberikan arahan tugasan mengikut kuasa yang diluluskan.
- Chief Admin memantau pelaksanaan keputusan.
- Tugasan sementara tidak secara automatik mengubah pelantikan Admin Syukbah.
- Chief Admin tidak secara automatik mengambil alih semua kuasa operasi dalaman Syukbah.
- Admin Syukbah kekal bertanggungjawab terhadap operasi Syukbah dalam skop pelantikannya.
- Semua arahan dan delegation mesti mempunyai skop yang jelas.

Jawatan Chief Admin dan Admin Syukbah kekal berasingan.

## 11. Proses Keputusan dan Pelaksanaan

Proses keputusan Syukbah mesti mengikut struktur tadbir urus yang diluluskan.

Aliran asas:

1. Cadangan dikemukakan kepada pihak berkuasa berkaitan.
2. Cadangan direkodkan.
3. Pandangan atau nasihat diberikan jika berkenaan dan jika struktur tersebut telah diluluskan.
4. Pihak yang mempunyai kuasa membuat keputusan akhir.
5. Keputusan direkodkan.
6. Admin Syukbah menerima notifikasi yang berkaitan.
7. Admin Syukbah menentukan kaedah pelaksanaan dalam skop yang diberikan.
8. Pelaksanaan dan kemajuan direkodkan.

Sistem mesti membezakan:

- Keputusan dasar.
- Arahan pelaksanaan.
- Tugasan operasi.
- Laporan kemajuan.

Admin Syukbah tidak boleh mengubah keputusan dasar melalui tindakan operasi biasa.

### 11.1 Rekod Pelaksanaan

Rekod pelaksanaan perlu menyimpan:

- Keputusan asal.
- Pihak yang membuat keputusan.
- Tarikh keputusan.
- Arahan pelaksanaan.
- Admin yang bertanggungjawab.
- Tugasan berkaitan.
- Status pelaksanaan.
- Laporan kemajuan.
- Sejarah pindaan atau pembatalan.

Pindaan keputusan mesti melalui proses yang sah. Rekod keputusan asal tidak boleh dipadam atau ditulis semula.

## 12. Perbincangan Syukbah dan Moderator

Admin Syukbah secara automatik menjadi Moderator bagi ruang perbincangan Syukbah sendiri sepanjang pelantikan Admin itu aktif.

Admin Syukbah boleh menambah atau membuang Moderator tambahan bagi perbincangan Syukbah sendiri.

Moderator tambahan:

- Tidak semestinya Admin.
- Boleh terdiri daripada Ahbab.
- Tidak memerlukan pelantikan formal sebagai Admin.
- Hanya mempunyai kuasa perbincangan yang ditetapkan.
- Tidak memperoleh kuasa pentadbiran rekod Syukbah.

Pelantikan dan penamatan Moderator tambahan mesti direkodkan bersama pelaku dan masa tindakan.

### 12.1 Hak Moderator

Hak Moderator yang ditetapkan:

- Membuat komen.
- Memadam komen pengguna lain.

Moderator tidak boleh:

- Mengedit komen orang lain.
- Menyembunyikan komen.
- Pin komen.
- Unpin komen.

Pengguna boleh memadam komen sendiri.

Moderator tidak boleh menggunakan permission perbincangan untuk mengubah rekod operasi atau keputusan rasmi Syukbah.

### 12.2 Rekod Komen

- Komen yang dipadam menggunakan soft-delete.
- Rekod asal dan sejarah tindakan dikekalkan.
- Komen tidak boleh diedit selepas dihantar.
- Penulis boleh memadam komen sendiri.
- Moderator boleh memadam komen pengguna lain.
- Tindakan pemadaman mesti direkodkan.
- Audit mesti mengenal pasti pelaku, komen berkaitan dan masa tindakan.

### 12.3 Maklumat Rasmi dan CMS

Perbincangan Syukbah bukan CMS dan bukan saluran penerbitan rasmi.

Maklumat rasmi hendaklah disediakan melalui CMS atau paparan rasmi yang diluluskan.

CMS ialah modul berasingan yang akan diintegrasikan kemudian.

Dalam skop dokumen ini:

- Reka bentuk API boleh mengambil kira keperluan integrasi CMS.
- Pembangunan keseluruhan CMS tidak termasuk dalam skop.
- Kandungan perbincangan tidak boleh dianggap sebagai keputusan rasmi organisasi secara automatik.

## 13. Laporan Syukbah

Admin Syukbah bertanggungjawab menyediakan laporan operasi dalam skop pelantikannya.

Keperluan asas:

- Laporan terikat kepada Syukbah dan organisasi berkaitan.
- Tempoh laporan dikenal pasti.
- Tarikh penyediaan direkodkan.
- Pihak yang menyediakan laporan dikenal pasti.
- Pihak yang mengesahkan dikenal pasti jika proses pengesahan diwajibkan.
- Akses laporan mengikut UAC dan skop organisasi.
- Rekod laporan terdahulu dikekalkan.
- Perubahan struktur organisasi tidak memindahkan sejarah laporan secara automatik.
- Laporan negara berbeza tidak boleh digabungkan tanpa asas kuasa yang sah.

Perkara berikut masih memerlukan perincian:

- Jenis laporan.
- Kekerapan.
- Format dan kandungan.
- Pihak yang mengesahkan.
- Tempoh edit.
- Proses pembetulan.
- Hubungan laporan Syukbah dengan laporan Markaz.

Jangan menganggap workflow laporan yang belum diputuskan sebagai fungsi yang telah diluluskan.

## 14. Audit dan Sejarah

Sistem perlu merekodkan sekurang-kurangnya:

- Penciptaan Syukbah.
- Perubahan nama atau kod.
- Perubahan kategori dan skop.
- Pengaktifan dan penyahaktifan.
- Persaraan.
- Pelantikan dan penamatan Admin.
- Pelantikan Deputy.
- Delegation dan pemangkuan apabila diluluskan.
- Pembahagian tugasan.
- Pelantikan dan penamatan Moderator.
- Tugasan antara Syukbah.
- Bantuan silang organisasi.
- Perubahan akses.
- Arahan dan keputusan.
- Aktiviti pelaksanaan keputusan.
- Penyediaan dan pembetulan laporan.
- Pemadaman komen.

### 14.1 Kandungan Audit

Rekod audit sekurang-kurangnya mengandungi:

- Pelaku.
- Jenis tindakan.
- Rekod yang terlibat.
- Syukbah dan organisasi berkaitan.
- Negara berkaitan jika berkenaan.
- Nilai lama dan baharu jika berkaitan.
- Tarikh dan masa.
- Sebab atau justifikasi jika diperlukan.
- Pihak yang meluluskan jika berkaitan.
- Skop kuasa yang digunakan jika diperlukan.

### 14.2 Integriti Audit

- Rekod audit tidak boleh diubah atau dipadam melalui operasi biasa.
- Tindakan sensitif mesti mempunyai audit trail.
- Audit membezakan tindakan pengguna, Admin dan sistem.
- Permohonan belum diluluskan tidak boleh direkodkan seolah-olah keputusan telah dibuat.
- Sejarah pelantikan, delegation dan keputusan mesti kekal boleh dirujuk.
- Akses Audit Log mengikut UAC.

Perincian teknikal audit dan notifikasi tertakluk kepada `AUDIT-NOTIFICATION-SPEC.md`.

## 15. Authorization dan Skop Akses

Semua fungsi Syukbah mesti mematuhi UAC Matrix.

Prinsip:

- Authorization dikuatkuasakan di backend.
- Frontend bukan satu-satunya kawalan keselamatan.
- Role, negara, organisasi dan skop tidak boleh diterima daripada client sebagai bukti kuasa.
- Admin Syukbah hanya boleh mengurus Syukbah yang berada dalam skop pelantikannya.
- Moderator hanya boleh melaksanakan tindakan perbincangan yang dibenarkan.
- Deputy hanya boleh melaksanakan tindakan yang mempunyai asas kuasa sah.
- Bantuan silang tidak boleh memberikan akses melebihi skop yang diluluskan.
- Akses sementara mesti tamat apabila tempoh atau tugasan berakhir.
- Pelantikan Syukbah tidak memberikan akses Admin Markaz atau Admin Takaza secara automatik.

UAC Matrix menjadi rujukan autoritatif bagi permission dan skop akses.

## 16. Perkara Belum Dimuktamadkan

Perkara berikut mesti kekal terbuka sehingga keputusan rasmi direkodkan.

| Rujukan | Perkara | Status |
|---|---|---|
| ODR-003 | Kuasa dan proses Additional Country Syukbah | OPEN |
| ODR-011 | Delegation dan pemangkuan Deputy | OPEN |
| ODR-012 | Kelayakan dan kuasa pelantikan Admin Syukbah | OPEN |
| Perlu disahkan | Senarai lengkap Global Baseline Syukbah | NEEDS DEFINITION |
| Perlu disahkan | Status dan proses persaraan/pengaktifan semula | OPEN |
| Perlu disahkan | Jenis dan workflow laporan Syukbah | NEEDS DEFINITION |
| Perlu disahkan | CMS dan penerbitan rasmi | NEEDS DEFINITION |

Semua rujukan ODR mesti disemak terhadap `OPEN-DECISIONS-REGISTER.md` sebelum dokumen ini dimuktamadkan.

Dokumen ini tidak boleh mencipta keputusan baharu atau menutup ODR secara automatik.

## 17. Kriteria Penerimaan

Modul Syukbah hanya boleh dianggap memenuhi keperluan apabila perkara berkaitan telah dibuktikan melalui ujian.

Kriteria minimum:

1. Global Baseline dikenal pasti secara unik.
2. Pengaktifan Syukbah mengikut skop yang dibenarkan.
3. Additional Country Syukbah tidak boleh diaktifkan tanpa kelulusan yang sah.
4. Identiti dan sejarah Syukbah dikekalkan.
5. Status `INACTIVE`, `ACTIVE` dan `RETIRED` dikuatkuasakan mengikut polisi yang dimuktamadkan.
6. Tidak wujud dua Admin aktif bagi Syukbah dan skop yang sama.
7. Admin Syukbah tidak memperoleh kuasa Markaz atau Takaza secara automatik.
8. Deputy tidak memperoleh kuasa Admin secara automatik.
9. Tugasan biasa dibezakan daripada delegation dan pemangkuan.
10. Bantuan silang memerlukan persetujuan yang diwajibkan.
11. Akses bantuan silang dihadkan kepada skop dan tempoh sah.
12. Admin Syukbah menjadi Moderator bagi perbincangan Syukbah sendiri semasa pelantikan aktif.
13. Moderator tambahan hanya memperoleh hak perbincangan yang dibenarkan.
14. Moderator tidak boleh mengubah rekod operasi atau keputusan rasmi.
15. Komen yang dipadam mengekalkan sejarah yang diperlukan.
16. Laporan Syukbah mematuhi skop akses.
17. Tindakan pentadbiran mempunyai audit trail.
18. Backend menguatkuasakan authorization dan skop.
19. Kegagalan authorization tidak boleh menghasilkan akses separa yang tidak dibenarkan.
20. Semua perkara yang masih terbuka tidak dilaksanakan seolah-olah telah diluluskan.

Kriteria ini ialah keperluan penerimaan, bukan bukti bahawa ujian telah dijalankan atau lulus.

## 18. Status Pelaksanaan

**Implementation Status: NEEDS VERIFICATION**

Dokumen ini menetapkan keperluan. Ia tidak mengesahkan bahawa:

- Semua jadual database Syukbah telah tersedia.
- Semua endpoint API telah dibangunkan.
- Semua skrin UI telah tersedia.
- Semua permission telah dikuatkuasakan.
- Semua audit event telah direkodkan.
- Semua ujian penerimaan telah lulus.

Status pelaksanaan mesti disahkan melalui pemeriksaan kod, database schema, ujian backend, ujian frontend dan bukti deployment yang berkaitan.

Tiada perubahan kod, migrasi database atau deployment produksi dibenarkan hanya berdasarkan dokumen ini.

## 19. Working Rules

- Jangan anggap semua Syukbah mesti aktif di setiap negara.
- Jangan anggap Additional Country Syukbah boleh diwujudkan tanpa kelulusan.
- Jangan campurkan Admin Markaz, Admin Syukbah dan Admin Takaza.
- Jangan anggap Admin Syukbah mempunyai kuasa global atau kuasa Markaz.
- Jangan anggap Deputy mempunyai semua kuasa Admin secara automatik.
- Jangan aktifkan delegation atau pemangkuan sebelum kuasanya dimuktamadkan.
- Jangan anggap tugasan sementara sebagai pelantikan rasmi.
- Jangan berikan kuasa Moderator melebihi skop perbincangan.
- Jangan benarkan Moderator mengubah rekod operasi atau keputusan rasmi.
- Jangan aktifkan bantuan silang tanpa persetujuan yang diwajibkan.
- Jangan berikan akses silang organisasi melebihi skop yang diluluskan.
- Jangan biarkan akses sementara kekal selepas tempoh sah.
- Jangan gunakan frontend sebagai satu-satunya kawalan authorization.
- Jangan terima role, country atau organization scope daripada client sebagai bukti kuasa.
- Jangan padam sejarah Syukbah, pelantikan, tugasan atau keputusan.
- Jangan anggap perbincangan Syukbah sebagai CMS atau penerbitan rasmi.
- Jangan bangunkan keseluruhan CMS dalam skop dokumen ini.
- Jangan membina semula jadual database sedia ada tanpa audit schema.
- Jangan nyatakan fungsi sebagai IMPLEMENTED tanpa bukti kod dan ujian.
- Kekalkan semua perkara terbuka sebagai OPEN, PENDING, PROVISIONAL atau ON HOLD mengikut status sebenar.

## 20. Related Documents

Dokumen berkaitan:

- `MASTER-DECISION-REGISTER.md`
- `OPEN-DECISIONS-REGISTER.md`
- `JMV2-001-AHBAB-PROFILE-ACCOUNT-MANAGEMENT.md`
- `JMV2-002-ORGANIZATION-STRUCTURE-GOVERNANCE.md`
- `JMV2-004-TAKAZA-MANAGEMENT.md`
- `UAC-MATRIX.md`
- `AUDIT-NOTIFICATION-SPEC.md`
- `DASHBOARD-NAVIGATION-SPEC.md`
- `MODULE_REQUIREMENTS.md`
- `PROJECT-IMPLEMENTATION-STATUS.md`
- `REPOSITORY-DISPOSITION.md`

Jika terdapat percanggahan:

1. Master Decision Register menjadi rujukan keputusan yang telah disahkan.
2. Open Decisions Register menjadi rujukan perkara yang belum diputuskan.
3. UAC Matrix menentukan authorization dan skop akses.
4. JMV2-002 menentukan struktur organisasi dan tadbir urus.
5. Dokumen ini menentukan keperluan pengurusan Syukbah.
6. JMV2-004 menentukan keperluan pengurusan Takaza.
7. Dokumen berkaitan menentukan keperluan silang seperti audit, notifikasi dan dashboard.

Perkara yang masih terbuka tidak boleh dianggap sebagai keputusan muktamad.

---

**Document Status:** REQUIREMENTS BASELINE — FOR REVIEW  
**Version:** 1.3  
**Last Updated:** 1 December 2026  
**Next Review:** Global Baseline, Additional Country Syukbah Approval, Admin Appointment Authority, Deputy Delegation, Reporting Workflow and CMS Integration.

**Tamat — Syukbah Management**
