# JUHUDMANAGER V2 — SYUKBAH MANAGEMENT

**Document ID:** JMV2-003  
**Version:** 1.3 — Consolidated Requirements Baseline  
**Status:** REQUIREMENTS BASELINE — FOR REVIEW  
**Last Updated:** 1 December 2026

---

## 1. Tujuan

Dokumen ini menetapkan keperluan pengurusan Syukbah dalam JuhudManager V2, termasuk:

- Kategori dan identiti Syukbah.
- Global Baseline Syukbah.
- Additional Country Syukbah.
- Pengaktifan, penyahaktifan dan persaraan Syukbah.
- Struktur pentadbiran Syukbah.
- Pelantikan Admin dan Deputy Admin Syukbah.
- Pembahagian tugasan dan delegation.
- Perbincangan Syukbah dan Moderator.
- Tugasan merentas Syukbah.
- Bantuan silang antara organisasi.
- Proses keputusan dan pelaksanaan.
- Pelaporan, audit dan sejarah.

Dokumen ini ialah spesifikasi keperluan. Ia tidak membuktikan bahawa fungsi telah dilaksanakan.

## 2. Prinsip Asas

1. Syukbah ialah struktur kerja dan pentadbiran, bukan peringkat hierarki organisasi.
2. Syukbah tidak menggantikan struktur Markaz.
3. Senarai Global Baseline Syukbah menjadi rujukan bersama negara.
4. Tidak semua Syukbah wajib diaktifkan di setiap negara atau peringkat organisasi.
5. Syukbah boleh diaktifkan apabila diperlukan mengikut kuasa yang diluluskan.
6. Negara boleh mempunyai Syukbah tambahan tertakluk kepada proses kelulusan.
7. Setiap Syukbah mempunyai identiti dan rekod tersendiri.
8. Admin Syukbah hanya mempunyai kuasa dalam Syukbah dan skop pelantikan yang sah.
9. Pelantikan Admin Syukbah tidak secara automatik memberikan jawatan Admin Markaz atau Admin Takaza.
10. System role, jawatan organisasi, appointment dan delegation ialah konsep yang berasingan.
11. Semua tindakan pentadbiran, perubahan skop dan pelantikan mesti boleh diaudit.
12. Rekod sejarah mesti dikekalkan walaupun Syukbah tidak lagi aktif.

Konfigurasi Syukbah mesti menyokong perbezaan struktur organisasi antara negara. Sistem tidak boleh menganggap semua negara mempunyai peringkat organisasi yang sama.

## 3. Kategori Syukbah

### 3.1 Global Baseline Syukbah

Global Baseline Syukbah ialah senarai asas Syukbah yang diurus pada peringkat global.

Baseline:

- `SUPER_ADMIN` mengurus senarai Global Baseline.
- Senarai asas yang sama menjadi rujukan semua negara.
- Perubahan kepada baseline global dibuat melalui kuasa global yang sah.
- Negara tidak boleh mengubah Global Baseline secara unilateral.
- Negara boleh mengaktifkan Syukbah yang diperlukan mengikut kuasa dan proses yang diluluskan.
- Pengaktifan di satu negara tidak secara automatik mengaktifkan Syukbah di negara lain.
- Tidak semua Syukbah perlu aktif di semua negara atau peringkat organisasi.

Pengurusan baseline global tidak bermaksud `SUPER_ADMIN` menjadi pengurus operasi harian setiap Syukbah negara.

Senarai lengkap, kategori, kod dan peraturan perubahan Global Baseline masih memerlukan pengesahan dalam daftar keputusan rasmi.

### 3.2 Additional Country Syukbah

Additional Country Syukbah ialah Syukbah tambahan yang dicadangkan untuk kegunaan negara tertentu.

Prinsip:

- Skopnya terhad kepada negara yang diluluskan.
- Ia tidak secara automatik tersedia kepada negara lain.
- Ia mesti mempunyai identiti, tujuan dan skop yang jelas.
- Ia tidak boleh bercanggah dengan keputusan global yang telah diluluskan.
- Pengwujudan atau pengaktifannya memerlukan proses kelulusan yang sah.

**Status: OPEN DECISION**

Kuasa mencadangkan, menyemak, meluluskan, menggantung dan menamatkan Additional Country Syukbah perlu diselaraskan dengan `OPEN-DECISIONS-REGISTER.md`.

Rujukan keputusan: ODR-003.

Sistem tidak boleh membenarkan penciptaan atau pengaktifan Additional Country Syukbah seolah-olah kelulusannya telah diberikan secara automatik.

## 4. Identiti dan Rekod Syukbah

Setiap Syukbah perlu mempunyai sekurang-kurangnya:

- ID unik.
- Kod rasmi.
- Nama rasmi.
- Kategori.
- Skop.
- Negara berkaitan, jika berkenaan.
- Peringkat organisasi, jika berkenaan.
- Status.
- Maklumat bahasa.
- Tarikh penciptaan.
- Sejarah perubahan.

### 4.1 Peraturan Identiti

- ID Syukbah tidak boleh digunakan semula selepas persaraan.
- Kod rasmi tidak boleh digunakan semula selepas persaraan, kecuali keputusan khusus membenarkannya.
- Nama dan kod boleh berubah mengikut kuasa yang sah.
- Sejarah nama, kod, skop dan status mesti dikekalkan.
- Syukbah yang tidak lagi digunakan tidak boleh dipadam sehingga kehilangan sejarahnya.
- Perubahan identiti tidak boleh memutuskan pautan rekod lama kepada Syukbah asal.
- Perubahan skop tidak boleh secara automatik memindahkan rekod sejarah operasi.

### 4.2 Sokongan Multibahasa

Bahasa asas sistem:

- English (EN)
- Japanese (JP)
- Arabic (AR)
- Malay (MY)
- Indonesian (ID)
- Urdu (UR)

Bahasa tambahan boleh disediakan kemudian.

Prinsip:

- Perbezaan bahasa tidak menghasilkan identiti Syukbah baharu.
- Terjemahan disimpan sebagai maklumat bahasa bagi identiti Syukbah yang sama.
- Perubahan terjemahan tidak mengubah ID Syukbah.
- Nama rasmi dan kod mesti kekal boleh dikenal pasti merentas bahasa.

## 5. Pengaktifan dan Status Syukbah

Syukbah boleh diwujudkan tanpa terus diaktifkan.

Pengaktifan mesti mengikut kuasa dan proses yang diluluskan bagi kategori serta skop Syukbah tersebut.

### 5.1 Status

Status baseline yang dicadangkan:

- `INACTIVE`
- `ACTIVE`
- `RETIRED`

Status ini perlu disahkan sebagai set status rasmi sebelum pelaksanaan.

**INACTIVE**

- Syukbah belum digunakan atau sedang tidak digunakan.
- Operasi biasa tidak tersedia.
- Syukbah boleh diaktifkan kemudian melalui kuasa yang sah.

**ACTIVE**

- Syukbah tersedia untuk operasi yang dibenarkan.
- Pelantikan Admin boleh dibuat mengikut proses yang sah.
- Operasi tertakluk kepada UAC dan skop yang diluluskan.

**RETIRED**

- Syukbah telah bersara.
- Operasi baharu tidak dibenarkan.
- Rekod sejarah dikekalkan.
- Pengaktifan semula memerlukan keputusan dan proses khusus.

### 5.2 Peraturan Perubahan Status

- Pengaktifan, penyahaktifan dan persaraan mesti direkodkan.
- Pelaku mesti mempunyai kuasa yang sah.
- Tarikh dan masa perubahan mesti direkodkan.
- Sebab perubahan direkodkan apabila diperlukan.
- Penyahaktifan tidak memadam pelantikan atau sejarah.
- `INACTIVE` tidak boleh menjalankan operasi biasa.
- `RETIRED` tidak boleh digunakan untuk operasi baharu.
- Pengaktifan semula `RETIRED` tidak boleh dianggap sama seperti pengaktifan biasa.

### 5.3 Kesan kepada Pelantikan

Apabila Syukbah dinyahaktifkan atau bersara:

- Sistem mesti menghalang operasi baharu yang tidak dibenarkan.
- Sejarah pelantikan Admin dan Deputy mesti dikekalkan.
- Status pelantikan semasa perlu disemak mengikut proses penamatan atau penggantungan yang sah.
- Akses operasi mesti dinilai semula berdasarkan status Syukbah.
- Sejarah tugasan, keputusan dan perbincangan mesti dikekalkan.

Sistem tidak boleh memadam atau mengubah sejarah pelantikan secara automatik tanpa rekod tindakan yang sah.

## 6. Struktur Pentadbiran Syukbah

Syukbah yang aktif dan memerlukan pentadbiran mempunyai:

- Seorang Admin Syukbah.
- Tiada Deputy Admin yang diwajibkan.
- Seorang atau lebih Deputy Admin boleh dilantik mengikut keperluan dan proses yang diluluskan.

Tidak boleh terdapat dua Admin Syukbah aktif bagi Syukbah dan skop yang sama pada masa yang sama.

Bilangan Deputy Admin tidak dihadkan kepada seorang, tertakluk kepada keputusan dan konfigurasi yang diluluskan.

Rekod pelantikan mesti mengandungi:

- Individu yang dilantik.
- Syukbah yang ditadbir.
- Peringkat organisasi.
- Skop kuasa.
- Pihak yang melantik.
- Tarikh mula.
- Tarikh tamat, jika berkenaan.
- Status pelantikan.
- Sebab pelantikan atau penamatan, jika diperlukan.

### 6.1 Admin Syukbah

Admin Syukbah bertanggungjawab:

- Mengurus operasi Syukbah.
- Melaksanakan keputusan rasmi dalam skop yang diberikan.
- Menentukan kaedah pelaksanaan yang selaras dengan keputusan.
- Membahagikan tugasan kepada Deputy Admin.
- Memantau tugasan dan kemajuan.
- Menyediakan laporan Syukbah.
- Mengurus perbincangan Syukbah.
- Menjadi Moderator secara automatik bagi perbincangan Syukbah sendiri sepanjang pelantikan aktif.
- Melantik dan menamatkan Moderator tambahan bagi perbincangan Syukbah sendiri.
- Memastikan rekod dan aktiviti Syukbah dikendalikan mengikut peraturan.

Admin Syukbah:

- Tidak boleh mengubah keputusan rasmi tanpa proses pindaan yang sah.
- Tidak mempunyai kuasa pentadbiran Markaz secara automatik.
- Tidak mempunyai kuasa Admin Takaza secara automatik.
- Tidak boleh melangkaui skop Syukbah yang ditugaskan.
- Tidak boleh melantik dirinya sendiri kepada jawatan atau skop lain.
- Mesti mematuhi UAC Matrix dan keputusan tadbir urus yang diluluskan.

### 6.2 Deputy Admin Syukbah

Deputy Admin:

- Membantu Admin Syukbah.
- Menerima tugasan daripada Admin Syukbah.
- Boleh menjalankan tugas sementara jika diberi kuasa melalui mekanisme yang sah.
- Tidak memperoleh semua kuasa Admin secara automatik.
- Tidak boleh menggunakan kuasa di luar skop delegation yang sah.

Pembahagian tugasan biasa mesti dibezakan daripada delegation kuasa rasmi dan pemangkuan jawatan.

**Status: OPEN DECISION**

Mekanisme delegation dan acting authority belum boleh dianggap sebagai kuasa yang telah dimuktamadkan.

Rujukan: ODR-011.

Tiada kuasa pemangkuan boleh dibina atau digunakan sebelum peraturan berkaitan diluluskan.

### 6.3 Pembahagian Tugasan

Admin Syukbah boleh membahagikan tugasan operasi kepada Deputy dalam skop Syukbah sendiri.

Prinsip:

- Tugasan biasa dalam skop Syukbah tidak memerlukan kelulusan Chief Admin.
- Tugasan mesti mempunyai skop yang jelas.
- Tugasan mesti direkodkan.
- Tugasan tidak mengubah jawatan rasmi seseorang.
- Tugasan tidak boleh memberikan akses melebihi kuasa Admin yang memberikannya.
- Tugasan sementara tamat mengikut tempoh atau arahan penamatan yang direkodkan.
- Tugasan tidak boleh digunakan untuk memintas UAC atau kuasa pelantikan.

## 7. Pelantikan Admin Syukbah

### 7.1 Kelayakan Calon

Baseline kelayakan calon:

- Calon mestilah Ahbab.
- Calon mesti memenuhi kriteria kelayakan jawatan yang diluluskan.
- TAFAKUT digunakan jika diwajibkan oleh kriteria yang diluluskan.
- Keputusan TAFAKUT tidak secara automatik menggantikan keputusan pelantikan.
- Pelantikan mesti direkodkan bersama pihak yang melantik, tarikh mula dan skop.

Kelayakan terperinci masih tertakluk kepada keputusan rasmi.

Rujukan: ODR-012.

### 7.2 Kuasa Pelantikan

Kuasa mencalonkan, meluluskan, melantik dan menamatkan Admin Syukbah mesti mengikut struktur tadbir urus serta UAC yang diluluskan.

Jangan menganggap Local Chief Admin mempunyai kuasa mutlak untuk melantik atau menamatkan semua Admin Syukbah tanpa merujuk kepada skop kuasa yang dipersetujui.

**Status: OPEN DECISION**

Perkara yang perlu dimuktamadkan:

- Pihak yang mencalonkan.
- Pihak yang menyemak kelayakan.
- Pihak yang meluluskan.
- Pihak yang melantik.
- Pihak yang boleh menamatkan pelantikan.
- Kriteria TAFAKUT yang terpakai.
- Proses penggantian Admin.
- Keperluan persetujuan calon.
- Tempoh dan pembaharuan pelantikan.

Sistem tidak boleh menganggap pelantikan telah diluluskan hanya kerana calon telah dicadangkan atau memenuhi syarat TAFAKUT.

### 7.3 Seorang Ahbab Memegang Beberapa Pelantikan Admin

Seorang Ahbab boleh menjadi Admin bagi beberapa Syukbah pada masa yang sama jika setiap pelantikan diluluskan secara berasingan.

Prinsip:

- Setiap pelantikan ialah rekod berasingan.
- Pelantikan bagi satu Syukbah tidak secara automatik menamatkan pelantikan di Syukbah lain.
- Penggantian Admin bagi satu Syukbah hanya menjejaskan pelantikan Syukbah tersebut.
- Sejarah setiap pelantikan dikekalkan.
- Setiap pelantikan mempunyai skop kuasa tersendiri.
- Kuasa satu pelantikan tidak boleh digunakan dalam Syukbah lain tanpa authorization yang sah.

## 8. Tugasan Merentas Syukbah

Admin Syukbah boleh diarahkan membantu Syukbah lain oleh pihak yang mempunyai kuasa berkaitan.

Tugasan merentas Syukbah dalam organisasi yang sama tidak semestinya memerlukan pertukaran pelantikan rasmi.

Peraturan:

- Arahan mesti jelas.
- Skop kerja mesti ditetapkan.
- Tempoh tugasan mesti direkodkan.
- Pihak yang memberikan arahan mesti direkodkan.
- Akses sistem hanya diberikan setakat yang diperlukan.
- Tugasan sementara tidak menjadikan individu Admin rasmi bagi Syukbah lain.
- Akses tambahan tamat apabila tugasan atau tempoh berakhir.
- Semua tindakan direkodkan.
- Tugasan tidak boleh memberikan kuasa melebihi skop pihak yang mengarahkannya.

Tugasan merentas Syukbah mesti dibezakan daripada:

- Pelantikan Admin baharu.
- Delegation kuasa rasmi.
- Bantuan silang antara organisasi.

## 9. Bantuan Silang Antara Organisasi

Admin Syukbah daripada organisasi lain boleh membantu organisasi penerima melalui proses bantuan silang yang sah.

Bantuan silang bukan pertukaran jawatan atau pelantikan Admin kekal dalam organisasi penerima.

### 9.1 Syarat Bantuan Silang

Baseline yang telah ditetapkan:

1. Chief Admin organisasi pemberi bantuan bersetuju.
2. Chief Admin organisasi penerima bantuan bersetuju.
3. Skop dan tempoh bantuan direkodkan.
4. Tugasan dikenal pasti dengan jelas.
5. Akses data dihadkan kepada keperluan tugasan.
6. Akses kepada data sensitif memerlukan justifikasi dan kuasa yang sah.
7. Akses sementara tamat apabila tempoh atau tugasan berakhir.
8. Persetujuan dan tindakan direkodkan.

Jika salah satu persetujuan Chief Admin yang diwajibkan tiada, bantuan silang tidak boleh diaktifkan.

### 9.2 Rekod Bantuan Silang

Rekod mesti mengandungi:

- Organisasi pemberi bantuan.
- Organisasi penerima bantuan.
- Negara yang terlibat.
- Admin yang terlibat.
- Syukbah berkaitan.
- Tugasan dan skop.
- Tempoh bantuan.
- Persetujuan kedua-dua Chief Admin.
- Pihak yang memberikan akses.
- Akses yang diberikan.
- Tarikh mula dan tamat.
- Sejarah perubahan.
- Sebab penamatan, jika berkaitan.

### 9.3 Penamatan

- Akses sementara tamat apabila tempoh atau tugasan berakhir.
- Akses boleh ditamatkan lebih awal oleh pihak yang mempunyai kuasa.
- Penamatan mesti direkodkan.
- Sistem mesti menghalang akses sementara daripada kekal selepas tempoh sah.
- Bantuan silang tidak boleh memberikan kuasa melebihi skop yang diluluskan.
- Bantuan silang tidak boleh digunakan untuk memintas pengasingan data negara.
- Bantuan silang tidak memberikan jawatan Admin kekal dalam organisasi penerima.

## 10. Hubungan dengan Chief Admin

Chief Admin menyelaras hubungan pentadbiran antara Admin Markaz dan Admin Syukbah mengikut skop kuasa yang sah.

Prinsip:

- Chief Admin boleh mengarahkan tugasan tertentu kepada Syukbah mengikut kuasa yang diluluskan.
- Chief Admin memantau pelaksanaan keputusan.
- Chief Admin boleh memberikan tugasan sementara kepada Admin Syukbah.
- Tugasan sementara tidak secara automatik mengubah pelantikan rasmi Admin Syukbah.
- Chief Admin tidak secara automatik mengambil alih semua kuasa operasi dalaman Syukbah.
- Admin Syukbah kekal bertanggungjawab terhadap operasi Syukbah dalam skop pelantikannya.
- Gelaran Chief Admin tidak membolehkan seseorang melangkaui UAC.
- Arahan dan delegation mesti mempunyai skop yang jelas.

Jawatan Chief Admin dan Admin Syukbah kekal berasingan.

## 11. Keputusan dan Pelaksanaan

Proses keputusan Syukbah mesti mengikuti struktur tadbir urus yang telah diluluskan.

Aliran asas:

1. Cadangan dikemukakan kepada pihak berkuasa berkaitan.
2. Cadangan direkodkan.
3. Ahli Syura memberikan pandangan atau nasihat jika berkenaan dan jika struktur tersebut telah diluluskan.
4. Pihak yang mempunyai kuasa membuat keputusan akhir.
5. Keputusan direkodkan.
6. Admin Syukbah berkaitan menerima notifikasi selepas keputusan disahkan.
7. Admin Syukbah menentukan kaedah pelaksanaan yang selaras dengan keputusan.
8. Pelaksanaan dan kemajuan direkodkan.

Admin Syukbah tidak menggantikan pihak yang mempunyai kuasa membuat keputusan rasmi.

Sistem mesti membezakan:

- Keputusan dasar.
- Arahan pelaksanaan.
- Tugasan operasi.
- Laporan kemajuan.

### 11.1 Rekod Pelaksanaan

Sistem perlu menyimpan:

- Keputusan asal.
- Pihak yang membuat keputusan.
- Tarikh keputusan.
- Arahan pelaksanaan.
- Admin yang bertanggungjawab.
- Tugasan yang diwujudkan.
- Status pelaksanaan.
- Laporan kemajuan.
- Sejarah pindaan atau pembatalan.

Pindaan keputusan mesti melalui proses yang sah. Rekod keputusan asal tidak boleh dipadam atau ditulis semula.

## 12. Perbincangan Syukbah dan Moderator

Admin Syukbah secara automatik menjadi Moderator bagi ruang perbincangan Syukbah sendiri sepanjang pelantikan Admin tersebut aktif.

Admin Syukbah boleh menambah atau membuang Moderator tambahan bagi ruang perbincangan Syukbah sendiri.

Moderator tambahan:

- Tidak semestinya Admin.
- Boleh terdiri daripada Ahbab.
- Tidak memerlukan pelantikan formal sebagai Admin.
- Hanya mempunyai kuasa dalam ruang perbincangan yang ditugaskan.
- Tidak memperoleh kuasa pentadbiran rekod Syukbah secara automatik.
- Tindakan pelantikan dan penamatan direkodkan.

Moderator bukan jawatan Admin Syukbah.

### 12.1 Hak Moderator

Moderator hanya boleh:

- Membuat komen.
- Memadam komen pengguna lain.

Moderator tidak boleh:

- Mengedit komen orang lain.
- Menyembunyikan komen.
- Pin komen.
- Unpin komen.

Pengguna boleh memadam komen sendiri. Moderator boleh memadam komen pengguna lain.

Moderator tidak boleh mengubah rekod operasi atau keputusan rasmi Syukbah melalui permission perbincangan.

### 12.2 Rekod Komen

- Komen yang dipadam menggunakan soft-delete.
- Rekod asal dan sejarah tindakan mesti dikekalkan.
- Komen tidak boleh diedit selepas dihantar.
- Penulis boleh memadam komen sendiri.
- Moderator boleh memadam komen pengguna lain.
- Tindakan pemadaman mesti direkodkan.
- Rekod komen yang dipadam tidak boleh hilang melalui operasi biasa.
- Audit mesti mengenal pasti pelaku, komen berkaitan dan masa tindakan.

### 12.3 Maklumat Rasmi dan CMS

Maklumat rasmi tidak bergantung kepada fungsi Pin atau Unpin.

Maklumat rasmi hendaklah disediakan melalui CMS atau paparan rasmi/dashboard.

CMS ialah modul berasingan yang akan diintegrasikan kemudian.

Dalam skop dokumen ini:

- Reka bentuk API boleh mengambil kira integrasi CMS.
- Keseluruhan CMS tidak termasuk dalam skop pembangunan Syukbah.
- Perbincangan Syukbah bukan CMS.
- Perbincangan Syukbah bukan saluran penerbitan rasmi.
- Kandungan perbincangan tidak boleh dianggap sebagai keputusan rasmi organisasi secara automatik.

## 13. Laporan Syukbah

Admin Syukbah bertanggungjawab menyediakan laporan berkaitan operasi Syukbah dalam skop pelantikannya.

Prinsip:

- Laporan terikat kepada Syukbah dan organisasi berkaitan.
- Laporan mempunyai tempoh dan tarikh yang jelas.
- Pihak yang menyediakan dan mengesahkan laporan dikenal pasti jika berkenaan.
- Akses laporan mengikut UAC dan skop organisasi.
- Rekod laporan terdahulu dikekalkan.
- Perubahan struktur organisasi tidak memindahkan sejarah laporan secara automatik.
- Laporan negara berlainan tidak boleh digabungkan tanpa asas kuasa yang sah.

Perkara yang masih memerlukan perincian:

- Jenis laporan.
- Kekerapan.
- Format dan kandungan.
- Pihak yang mengesahkan.
- Tempoh edit.
- Proses pembetulan.
- Hubungan laporan Syukbah dengan laporan Markaz.

Workflow yang belum diputuskan tidak boleh dianggap sebagai fungsi yang telah diluluskan.

## 14. Audit dan Sejarah

Sistem perlu merekodkan sekurang-kurangnya:

- Penciptaan Syukbah.
- Perubahan nama atau kod.
- Perubahan kategori atau skop.
- Pengaktifan dan penyahaktifan.
- Persaraan Syukbah.
- Pelantikan dan penamatan Admin.
- Pelantikan Deputy.
- Pemangkuan dan delegation yang diluluskan.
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
- Negara berkaitan, jika berkenaan.
- Nilai lama dan baharu, jika berkaitan.
- Tarikh dan masa.
- Sebab atau justifikasi, jika diperlukan.
- Pihak yang meluluskan, jika berkaitan.
- Skop kuasa yang digunakan, jika diperlukan.

### 14.2 Integriti Audit

- Rekod audit tidak boleh diubah atau dipadam melalui operasi biasa.
- Tindakan sensitif mesti mempunyai audit trail.
- Audit membezakan tindakan pengguna, Admin dan sistem.
- Permohonan belum diluluskan tidak boleh direkodkan seolah-olah keputusan telah dibuat.
- Sejarah pelantikan, delegation dan keputusan mesti kekal boleh dirujuk.
- Akses Audit Log mengikut UAC.

## 15. Perkara Belum Dimuktamadkan

Perkara berikut mesti kekal terbuka sehingga disahkan melalui daftar keputusan rasmi.

### 15.1 Global Baseline Syukbah

**Status: NEEDS FURTHER DEFINITION**

Perlu dimuktamadkan:

- Senarai lengkap Global Baseline.
- Kategori setiap Syukbah.
- Kod dan nama rasmi.
- Peraturan perubahan baseline.
- Mekanisme persaraan.

### 15.2 Additional Country Syukbah

**Status: OPEN**

Perlu dimuktamadkan:

- Pihak yang boleh mencadangkan.
- Pihak yang menyemak.
- Pihak yang meluluskan.
- Keperluan kelulusan sebelum pengaktifan.
- Kuasa menggantung atau menamatkan.
- Hubungan dengan Global Baseline.

Rujukan: ODR-003.

### 15.3 Pelantikan Admin Syukbah

**Status: OPEN**

Perlu dimuktamadkan:

- Pihak yang mencalonkan.
- Pihak yang menyemak kelayakan.
- Pihak yang meluluskan dan melantik.
- Pihak yang menamatkan pelantikan.
- Kelayakan calon.
- Persetujuan calon.
- Keperluan TAFAKUT.
- Tempoh dan pembaharuan pelantikan.

Rujukan: ODR-012.

### 15.4 Delegation dan Pemangkuan Deputy

**Status: OPEN**

Perlu dimuktamadkan:

- Skop tugasan yang boleh didelegasikan.
- Kuasa yang boleh dipangku.
- Kuasa yang tidak boleh dipangku.
- Pihak yang memberi kuasa.
- Keadaan Admin dianggap tidak tersedia.
- Tempoh delegation.
- Penamatan kuasa.
- Audit tindakan Deputy.
- Kuasa Deputy terhadap Moderator.

Rujukan: ODR-011.

### 15.5 Laporan Syukbah

**Status: NEEDS FURTHER DEFINITION**

Perlu dimuktamadkan:

- Jenis laporan.
- Format dan kandungan.
- Kekerapan.
- Pengesahan.
- Tempoh edit.
- Pembetulan.
- Hubungan dengan laporan organisasi.

### 15.6 CMS dan Penerbitan Rasmi

**Status: NEEDS FURTHER DEFINITION**

Perlu dimuktamadkan:

- Struktur CMS.
- Pihak yang boleh menerbitkan.
- Pihak yang boleh menyemak.
- Workflow penerbitan.
- Hubungan CMS dengan dashboard dan perbincangan Syukbah.
- API dan integrasi.

Pembangunan penuh CMS tidak termasuk dalam skop dokumen ini.

### 15.7 Persaraan dan Pengaktifan Semula Syukbah

**Status: OPEN**

Perlu dimuktamadkan:

- Kuasa meluluskan persaraan.
- Kesan terhadap pelantikan Admin.
- Kesan terhadap rekod operasi.
- Syarat pengaktifan semula.
- Keperluan kelulusan khusus.

Semua perkara terbuka mesti diselaraskan dengan `OPEN-DECISIONS-REGISTER.md` dan `MASTER-DECISION-REGISTER.md`.

## 16. Kriteria Penerimaan Fungsi

Keperluan Syukbah hanya boleh dianggap memenuhi spesifikasi apabila:

1. Identiti Syukbah unik dan sejarahnya dikekalkan.
2. Global Baseline dan Additional Country Syukbah dibezakan.
3. Skop negara dan peringkat organisasi dikuatkuasakan.
4. Status Syukbah mengawal operasi yang dibenarkan.
5. Pelantikan Admin dan Deputy mempunyai rekod serta skop yang jelas.
6. Admin Syukbah tidak memperoleh kuasa Admin Markaz atau Admin Takaza secara automatik.
7. Delegation tidak memberikan kuasa melebihi skop yang diluluskan.
8. Admin Syukbah menjadi Moderator bagi perbincangan Syukbah sendiri semasa pelantikannya aktif.
9. Moderator tambahan hanya mempunyai permission perbincangan yang ditetapkan.
10. Moderator tidak boleh mengubah rekod operasi atau keputusan rasmi.
11. Tugasan merentas Syukbah dan bantuan silang organisasi mempunyai skop serta tempoh.
12. Bantuan silang memerlukan persetujuan kedua-dua Chief Admin.
13. Akses sementara tamat apabila tempoh atau tugasan berakhir.
14. Keputusan dan pelaksanaan mempunyai rekod sejarah.
15. Laporan dan audit mengikut UAC serta skop organisasi.
16. Backend menguatkuasakan authorization; kawalan frontend sahaja tidak mencukupi.
17. Perkara yang belum diputuskan tidak dilaksanakan seolah-olah telah diluluskan.
18. Ujian membuktikan pengasingan akses dan integriti rekod.

## 17. Status Pelaksanaan

**Implementation Status: NEEDS VERIFICATION**

Dokumen ini menetapkan keperluan, bukan bukti pelaksanaan.

Status setiap fungsi mesti disahkan melalui:

- Pemeriksaan kod frontend dan backend.
- Pemeriksaan schema dan migration.
- Ujian authorization.
- Ujian skop negara dan organisasi.
- Ujian audit trail.
- Ujian integrasi.
- Bukti pelaksanaan yang boleh diulang.

Jangan menandakan fungsi `IMPLEMENTED` hanya kerana ia telah didokumenkan atau kelihatan dalam UI.

Tiada perubahan kod, migration atau production deployment dibenarkan berdasarkan dokumen ini sahaja.

## 18. Dokumen Berkaitan

Dokumen ini perlu dibaca bersama:

- `MASTER-DECISION-REGISTER.md`
- `OPEN-DECISIONS-REGISTER.md`
- `UAC-MATRIX.md`
- `JMV2-001-AHBAB-PROFILE-ACCOUNT-MANAGEMENT.md`
- `JMV2-002-ORGANIZATION-STRUCTURE-GOVERNANCE.md`
- `JMV2-004-TAKAZA-MANAGEMENT.md`
- `MODULE_REQUIREMENTS.md`
- `REGISTRATION-TO-USER-LIFECYCLE-SPEC.md`
- `AUDIT-NOTIFICATION-SPEC.md`
- `DASHBOARD-NAVIGATION-SPEC.md`
- `PROJECT-IMPLEMENTATION-STATUS.md`
- `REPOSITORY-DISPOSITION.md`

Jika terdapat percanggahan:

1. Master Decision Register menjadi rujukan bagi keputusan yang telah disahkan.
2. Open Decisions Register menjadi rujukan bagi perkara yang belum diputuskan.
3. UAC Matrix menentukan authorization dan skop akses.
4. JMV2-002 menentukan struktur organisasi dan tadbir urus.
5. Dokumen ini menentukan pengurusan Syukbah.
6. JMV2-004 menentukan pengurusan Takaza.
7. Dokumen modul berkaitan menentukan workflow operasi khusus.

Status `OPEN`, `PENDING`, `PROVISIONAL` atau `ON HOLD` mesti dikekalkan mengikut status sebenar.

## 19. Working Rules

- Jangan menganggap semua Syukbah mesti aktif di setiap negara atau peringkat.
- Jangan mengaktifkan Additional Country Syukbah tanpa kelulusan yang sah.
- Jangan mencampurkan Admin Markaz, Admin Syukbah dan Admin Takaza.
- Jangan menganggap Admin Syukbah mempunyai kuasa global atau kuasa Markaz.
- Jangan menganggap Deputy mempunyai semua kuasa Admin secara automatik.
- Jangan mengaktifkan delegation tanpa skop dan tempoh yang sah.
- Jangan menganggap tugasan sementara sebagai pelantikan rasmi.
- Jangan memberikan Moderator kuasa melebihi skop perbincangan.
- Jangan membenarkan Moderator mengubah rekod operasi atau keputusan rasmi.
- Jangan membenarkan bantuan silang tanpa persetujuan kedua-dua Chief Admin.
- Jangan memberikan akses silang organisasi melebihi skop yang diluluskan.
- Jangan membiarkan akses sementara kekal selepas tempoh sah.
- Jangan menggunakan frontend sebagai satu-satunya kawalan authorization.
- Jangan menerima role, country atau organization scope daripada client sebagai bukti kuasa.
- Jangan memadam sejarah Syukbah, pelantikan, tugasan atau keputusan.
- Jangan menganggap perbincangan Syukbah sebagai CMS atau penerbitan rasmi.
- Jangan membangunkan keseluruhan CMS dalam skop dokumen ini.
- Jangan membina semula jadual database sedia ada tanpa audit schema.
- Jangan menyatakan fungsi sebagai `IMPLEMENTED` tanpa bukti kod dan ujian.
- Semua pelaksanaan mesti mematuhi UAC, audit dan keputusan rasmi.
- Semua perkara belum diputuskan mesti kekal dengan status sebenar.

---

**Document Status:** REQUIREMENTS BASELINE — FOR REVIEW  
**Version:** 1.3  
**Last Updated:** 1 December 2026  
**Next Review:** Global Baseline, Additional Country Syukbah Approval, Admin Appointment Authority, Deputy Delegation, Moderator Permissions and Syukbah Reporting.

**Tamat — Syukbah Management**
