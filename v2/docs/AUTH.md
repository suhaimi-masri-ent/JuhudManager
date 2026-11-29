
# JUHUDMANAGER V2 — AUTHENTICATION & USER REGISTRATION SPECIFICATION

**Document ID:** JMV2-AUTH-001  
**Version:** 1.3 — Registration and Authentication Alignment  
**Status:** WORKING BASELINE  
**Last Updated:** 29 November 2026  
**Repository Path:** `v2/docs/AUTH.md`

---

## 1. Purpose

Dokumen ini menetapkan asas pengesahan pengguna, pendaftaran akaun, identiti login, OTP, kata laluan, sesi dan pemulihan akaun bagi JuhudManager V2.

Authentication bertanggungjawab mengesahkan identiti pengguna dan mengurus sesi.

Authorization pula menentukan tindakan yang boleh dilakukan berdasarkan role, access level, skop organisasi dan hubungan pengguna dengan rekod.

Kedua-duanya mesti dilaksanakan secara berasingan.

Dokumen ini juga menetapkan hubungan antara registration lifecycle, pengesahan identiti, kelulusan Admin dan akses pengguna sebelum kelulusan penuh.

## 2. Core Principles

1. Seorang individu mempunyai satu `user_id` utama.
2. Seseorang boleh mempunyai lebih daripada satu identiti login yang sah.
3. Identiti yang sama tidak boleh digunakan untuk mewujudkan akaun kedua secara automatik.
4. Pertindihan tuntutan identiti mesti melalui proses semakan, bukan keutamaan berdasarkan siapa mendaftar dahulu.
5. Authentication dan Ahbab Profile ialah komponen berasingan.
6. Role, account status, registration status dan access level ialah konsep berasingan.
7. Pengesahan identiti tidak memberikan role atau kelayakan penyertaan secara automatik.
8. Akaun yang belum mendapat kelulusan tidak menerima akses operasi secara automatik.
9. Pengguna yang layak boleh diberikan akses `LIMITED` sementara menunggu proses kelulusan.
10. Akses `LIMITED` hanya membenarkan pengguna melihat dan mengemas kini profil asas sendiri seperti yang ditetapkan dalam UAC.
11. Semua tindakan sensitif perlu mempunyai audit trail.
12. Data identiti dan credential mesti dilindungi.
13. Admin tidak boleh melihat kata laluan tetap pengguna.
14. Password Reset tidak boleh digunakan untuk mengubah status akaun atau memintas proses pengaktifan semula.
15. Pemulihan credential dan pemulihan status akaun ialah dua proses yang berasingan.
16. Expiry pendaftaran tidak bermaksud semua tuntutan identiti boleh dilepaskan secara automatik.
17. Tiada proses cleanup boleh memadam sejarah audit atau identiti tanpa workflow yang dibenarkan.

## 3. User Account and Identity

### 3.1 User Account

Setiap individu mempunyai satu rekod akaun utama dengan `user_id` yang unik.

Rekod akaun menjadi rujukan kepada:

- identiti login;
- credential;
- sesi;
- profil Ahbab;
- role;
- hubungan organisasi;
- Jemaah Membership;
- Takaza Participation;
- sejarah dan audit.

Pendaftaran baharu tidak boleh menghasilkan akaun kedua hanya kerana pengguna menghantar semula borang atau mengalami kegagalan rangkaian.

### 3.2 Identity Types

Jenis identiti yang perlu disokong:

- `NATIONAL_ID`
- `EMAIL`
- `WHATSAPP`
- `PASSPORT`

Identiti ini tidak semestinya mempunyai kaedah pengesahan yang sama.

Kewujudan rekod identiti tidak bermaksud identiti tersebut telah disahkan atau layak digunakan untuk login.

### 3.3 Identity Uniqueness and Conflicts

Peraturan asas:

- National ID dikenal pasti mengikut jenis identiti dan negara pengeluar.
- Passport dikenal pasti mengikut jenis identiti dan negara pengeluar.
- E-mel dikenal pasti secara global selepas normalisasi.
- WhatsApp dikenal pasti secara global menggunakan format E.164.

Sistem mesti menghalang penggunaan identiti yang telah terikat kepada akaun lain untuk mewujudkan akaun baharu secara senyap.

Walau bagaimanapun, sistem tidak boleh menganggap pendaftar terawal sebagai pemilik sah secara automatik.

Jika terdapat pertindihan National ID atau WhatsApp:

1. Tandakan kes sebagai identity conflict.
2. Elakkan pengikatan identiti yang dipertikaikan kepada akaun baharu secara automatik.
3. Jangan membatalkan atau memindahkan identiti sedia ada tanpa proses yang dibenarkan.
4. Rujuk kes kepada Admin yang mempunyai kuasa dan skop berkaitan.
5. Admin perlu membuat semakan berdasarkan bukti yang sesuai.
6. Keputusan, sebab, pelaksana dan masa tindakan mesti direkodkan.
7. Pengguna tidak boleh melihat maklumat peribadi atau butiran akaun pihak lain melalui mesej konflik.

Sistem tidak boleh mendedahkan sama ada sesuatu National ID, e-mel atau nombor WhatsApp dimiliki oleh individu lain melalui respons yang tidak diperlukan.

### 3.4 Identity Status

Status identiti perlu membezakan keadaan seperti:

- `UNVERIFIED`
- `PENDING`
- `VERIFIED`
- `REVOKED`

Penggunaan status sebenar hendaklah mengikuti schema dan lifecycle yang dilaksanakan.

Prinsip:

- Identiti `UNVERIFIED` tidak boleh dianggap telah disahkan.
- Identiti `PENDING` masih menunggu proses pengesahan atau keputusan yang berkaitan.
- Identiti `VERIFIED` hanya boleh diberikan selepas proses pengesahan yang sah selesai.
- Identiti `REVOKED` tidak boleh digunakan untuk login atau pengesahan baharu.
- Perubahan status identiti mesti mengekalkan sejarah dan audit yang berkaitan.

### 3.5 Identity Reservation

Identity reservation digunakan untuk mengelakkan pendaftaran bertindih semasa proses pendaftaran belum selesai.

Prinsip:

1. Reservation mempunyai tujuan dan tempoh sah yang jelas.
2. Reservation tidak membuktikan pemilikan sah identiti.
3. Reservation yang tamat tempoh tidak semestinya melepaskan semua rekod tuntutan identiti.
4. Email reservation dan tuntutan National ID/WhatsApp perlu diuruskan mengikut polisi masing-masing.
5. Pelepasan tuntutan identiti yang dipertikaikan memerlukan workflow yang dibenarkan.
6. Semua pelepasan mesti mempunyai sebab, actor dan audit trail.
7. Pendaftaran yang tamat tempoh tidak boleh menyebabkan sejarah identiti dipadam.

## 4. Registration

### 4.1 Approved Self-Registration Methods

JuhudManager V2 mesti menyokong dua kaedah pendaftaran kendiri.

#### Method A — Registration with Email

Untuk individu yang mempunyai e-mel:

- E-mel ialah identiti awal yang digunakan untuk pendaftaran.
- Pengguna boleh memulakan pendaftaran menggunakan e-mel tanpa diwajibkan mengisi National ID atau WhatsApp pada peringkat awal.
- E-mel perlu disahkan melalui OTP.
- National ID dan WhatsApp boleh ditambah kemudian melalui proses pengesahan identiti yang dibenarkan.
- Sistem tidak boleh mewajibkan National ID dan WhatsApp sebagai syarat untuk memulakan pendaftaran Method A.
- Pengesahan e-mel tidak secara automatik mengesahkan National ID atau WhatsApp.
- Pengesahan e-mel tidak secara automatik memberikan role Admin atau Super Admin.

#### Method B — Registration without Email and WhatsApp

Untuk individu yang tidak mempunyai e-mel dan WhatsApp:

- Pengguna boleh mendaftar menggunakan National ID dan kata laluan.
- National ID digunakan sebagai identiti pendaftaran dan login mengikut polisi yang diluluskan.
- Sistem tidak boleh mewajibkan e-mel atau WhatsApp untuk memulakan Method B.
- Identiti National ID perlu melalui pengesahan Admin.
- Akaun mesti melalui proses semakan dan kelulusan Admin sebelum menerima akses `FULL`.
- Credential pengguna mesti dilindungi dan Admin tidak boleh mengetahui kata laluan tetap pengguna.
- Sebarang kaedah komunikasi atau notifikasi alternatif perlu ditentukan melalui spesifikasi berasingan.

#### Common Requirements

Kedua-dua kaedah mesti:

1. mewujudkan atau menyambung kepada satu rekod pendaftaran yang betul;
2. menyemak pertindihan identiti;
3. mengelakkan penciptaan akaun pendua;
4. menyimpan status pendaftaran dan status akaun secara berasingan;
5. memaparkan kemajuan pendaftaran yang sesuai;
6. membenarkan pengguna menyambung pendaftaran yang belum selesai jika layak;
7. mengekalkan audit trail;
8. menguatkuasakan privacy dan rate limiting;
9. menghalang akses operasi sebelum kelulusan yang diperlukan.

### 4.2 Registration Status

Status pendaftaran perlu dibezakan daripada status akaun dan access level.

Contoh status pendaftaran:

- `AWAITING_EMAIL_VERIFICATION`
- `PENDING_REVIEW`
- `APPROVED`
- `REJECTED`
- `EXPIRED`
- `CANCELLED`

Nama dan peralihan status sebenar hendaklah mengikuti schema serta lifecycle yang diluluskan.

Peraturan:

- `EXPIRED` bermaksud tempoh pendaftaran yang ditetapkan telah tamat.
- `CANCELLED` bermaksud pendaftaran dibatalkan melalui proses yang dibenarkan.
- `REJECTED` bermaksud permohonan tidak diluluskan selepas semakan.
- `APPROVED` bermaksud proses kelulusan yang berkaitan telah selesai.
- Status ini tidak boleh disamakan dengan `ACTIVE`, `DISABLED` atau `SUSPENDED`.

Keputusan pendaftaran oleh Admin mesti direkodkan bersama:

- Admin ID;
- masa keputusan;
- keputusan;
- sebab atau catatan yang diperlukan;
- rekod audit berkaitan.

### 4.3 Access Before Approval

Pengguna yang belum mendapat kelulusan penuh boleh diberikan `LIMITED` jika memenuhi syarat keselamatan dan pendaftaran.

`LIMITED` bukan role.

Akses `LIMITED` hanya membenarkan:

- melihat profil asas sendiri;
- mengemas kini medan profil asas sendiri yang dibenarkan.

Medan profil asas yang dibenarkan:

- Full Name;
- Date of Birth;
- Residential Address;
- Profile Photo.

Akses `LIMITED` tidak membenarkan:

- melihat atau mengubah profil pengguna lain;
- mengubah National ID secara sendiri;
- mengubah e-mel atau nombor telefon di luar workflow pengesahan berasingan;
- mengakses Jemaah;
- mengakses Takaza;
- mengakses Rekod Amal;
- mengakses modul operasi;
- melaksanakan fungsi Admin;
- mengubah role atau access level;
- memintas proses semakan atau kelulusan.

Backend/API mesti menguatkuasakan sekatan ini. Menyembunyikan menu atau butang pada frontend sahaja tidak mencukupi.

Akaun `DISABLED` atau `SUSPENDED` tidak boleh mendapat akses melalui status `LIMITED`.

Butiran penuh dirujuk kepada `UAC_MATRIX.md` dan dokumen pengurusan profil.

### 4.4 Registration Lifecycle and Resume

Sistem mesti mengenal pasti pendaftaran yang belum selesai sebelum mewujudkan pendaftaran baharu bagi identiti atau transaksi yang sama.

Keperluan:

1. Semak pendaftaran sedia ada sebelum penciptaan rekod baharu.
2. Jika pendaftaran yang sah dan belum selesai ditemui, arahkan pengguna kepada proses resume yang sesuai.
3. Jangan menghasilkan akaun atau identity claim pendua melalui submission berulang.
4. Paparkan status dan langkah seterusnya kepada pengguna.
5. Maklumat identiti sensitif mesti dipaparkan secara masked.
6. Resume mesti mengesahkan bahawa pengguna berhak menyambung pendaftaran tersebut.
7. Resume tidak boleh mendedahkan maklumat akaun individu lain.
8. Resume tidak boleh menghidupkan semula pendaftaran yang telah dibatalkan atau ditolak.
9. Pendaftaran yang telah tamat tempoh perlu mengikuti proses baharu atau proses pemulihan yang dibenarkan.
10. Retry akibat network failure mesti selamat dan tidak menghasilkan rekod berganda.

Pengguna tidak boleh dipaksa memulakan pendaftaran baharu apabila pendaftaran sedia ada masih boleh disambung secara sah.

### 4.5 Registration Expiry and Retention

Tempoh sebelum draft pendaftaran luput secara asas ialah 30 hari. Tempoh ini menentukan jangka hayat draft aktif, bukan tempoh penyimpanan rekod selepas draft luput.

Tempoh luput draft boleh dikonfigurasikan antara 1 hingga 365 hari bagi draft baharu. Tetapan ini menentukan jangka hayat draft aktif dan bukan tempoh penyimpanan rekod selepas draft luput.

Peraturan:

- Tetapan retention baharu hanya terpakai kepada draft yang dicipta selepas perubahan berkuat kuasa.
- Draft sedia ada mengekalkan expiry yang telah ditetapkan ketika penciptaannya.
- Expiry perlu direkodkan secara jelas.
- Cleanup mesti selamat untuk dijalankan berulang kali.
- Expiry tidak boleh menyebabkan penghapusan audit history.
- Expiry tidak secara automatik melepaskan tuntutan National ID atau WhatsApp.
- Email reservation yang telah tamat tempoh boleh dilepaskan mengikut polisi reservation.
- Pelepasan identiti lain memerlukan proses terkawal dan audit.

Retention bagi OTP, idempotency record, audit dan rekod pendaftaran perlu dibezakan mengikut tujuan masing-masing.

### 4.6 Cancellation and Permanent Removal

Cancellation dan permanent removal ialah dua tindakan berbeza.

Cancellation ialah tindakan biasa untuk menghentikan pendaftaran yang tidak diteruskan.

Permanent removal ialah tindakan khas yang lebih ketat dan tidak boleh digunakan sebagai pengganti cancellation.

Prinsip:

- Cancellation mesti direkodkan.
- Cancellation tidak memadam audit history.
- Permanent removal memerlukan kuasa khusus, semakan dependency dan pengesahan.
- Rekod yang tertakluk kepada kewajipan audit atau perlindungan tidak boleh dipadam sewenang-wenangnya.
- Rekod Super Admin yang dilindungi tidak boleh terjejas.
- Tiada bulk deletion terhadap production registration data semasa siasatan awal.
- Tiada direct production database deletion sebagai jalan pintas untuk menyelesaikan konflik identiti.

Workflow terperinci dirujuk kepada spesifikasi pengurusan akaun dan Super Admin.

### 4.7 Admin-Assisted Registration

Pendaftaran berbantukan Admin perlu disokong sebagai keperluan reka bentuk, khususnya bagi individu yang tidak mempunyai akses kepada e-mel atau WhatsApp.

Kaedah pengesahan, bukti dan proses penuh perlu diperincikan dalam spesifikasi berkaitan.

Prinsip keselamatan:

- Admin tidak boleh mengetahui kata laluan tetap pengguna.
- Credential sementara tidak boleh menjadi kata laluan kekal yang diketahui Admin.
- Penetapan credential mesti menggunakan proses yang selamat.
- Admin mesti mempunyai kuasa dan skop yang sah.
- Semua tindakan Admin direkodkan.
- Admin tidak boleh meluluskan dirinya sendiri tanpa kawalan yang ditetapkan.
- Proses ini tidak boleh memintas semakan identity conflict.

## 5. Login Methods

Sistem perlu membezakan identiti yang disimpan daripada kaedah login yang telah dilaksanakan dan disahkan.

| Identity | Authentication Method | Policy / Status |
|---|---|---|
| Email | Password atau kaedah login yang diluluskan selepas pengesahan e-mel | Kaedah login perlu disahkan melalui implementasi |
| WhatsApp | OTP | Belum disahkan sebagai login flow lengkap |
| National ID | Password | Diperlukan bagi Method B; pelaksanaan perlu disahkan |
| Passport | Password atau kaedah yang diluluskan | PENDING |

Peraturan:

1. Identiti yang belum disahkan tidak boleh digunakan untuk login.
2. Login mesti mengenal pasti akaun yang betul tanpa menghasilkan akaun baharu.
3. Satu `user_id` boleh mempunyai beberapa identiti login yang sah.
4. Identiti yang dipertikaikan tidak boleh digunakan untuk memintas identity conflict.
5. Login mesti memeriksa account status dan registration/access eligibility.
6. Login yang berjaya tidak bermaksud pengguna mendapat akses operasi.
7. Pengguna `LIMITED` hanya menerima akses yang dibenarkan oleh UAC.
8. Akaun `DISABLED` tidak boleh login.
9. Akaun `SUSPENDED` tidak boleh login atau menerima sesi dan akses aplikasi biasa. Hanya endpoint semakan atau rayuan yang dibenarkan secara khusus boleh digunakan tanpa membuka akses operasi.


Password tidak diwajibkan untuk semua pengguna secara automatik sehingga polisi login bagi setiap jenis akaun dimuktamadkan.

## 6. Password Policy

**Status: AGREED**

- Minimum 12 aksara.
- Kata laluan disimpan menggunakan algoritma hashing yang sesuai.
- Argon2id boleh digunakan jika disokong oleh persekitaran pelaksanaan.
- Kata laluan plaintext tidak boleh disimpan.
- Admin tidak boleh melihat kata laluan pengguna.
- Kata laluan sementara, jika digunakan, mesti melalui proses penetapan yang selamat.
- Kata laluan tidak boleh dimasukkan dalam log, audit event atau notifikasi.

### 6.1 Password Change

Perubahan kata laluan mesti:

- mengesahkan pengguna yang membuat permintaan;
- menyimpan hash baharu;
- membatalkan sesi atau token yang perlu dibatalkan;
- merekodkan tindakan keselamatan;
- tidak mendedahkan kata laluan lama atau baharu dalam log.

Perubahan kata laluan tidak mengubah account status, registration status, role atau access level.

### 6.2 Password Reset / Forgot Password

**Status: REQUIRED — NOT IMPLEMENTED**

Password Reset / Forgot Password ialah fungsi wajib dalam JuhudManager V2 tetapi belum dilaksanakan.

Fungsi ini hendaklah tersedia melalui aliran pemulihan kendiri menggunakan e-mel yang telah didaftarkan dan disahkan.

#### 6.2.1 Eligibility

- Pengguna mesti mempunyai e-mel yang berdaftar dan berstatus `VERIFIED`.
- OTP reset dihantar kepada e-mel tersebut.
- E-mel yang belum disahkan tidak boleh digunakan untuk Password Reset.
- Password Reset tidak boleh digunakan untuk mengubah identiti login atau memintas proses perubahan e-mel.
- Password Reset hanya memulihkan credential login.
- Password Reset tidak mengubah status akaun, status pendaftaran, role, access level atau kelayakan penyertaan.

Pengguna Method B yang tidak mempunyai e-mel tidak boleh menggunakan aliran Password Reset kendiri berasaskan e-mel. Kes kehilangan credential perlu mengikuti proses Admin-Assisted Account Recovery yang berasingan.

#### 6.2.2 OTP Policy

Password Reset mesti menggunakan polisi OTP yang telah dipersetujui:

| Setting | Required Value |
|---|---|
| OTP length | 6 digits |
| Expiry | 5 minutes |
| Maximum attempts | 5 |
| Resend cooldown | 60 seconds |

OTP Password Reset mesti terikat kepada tujuan dan transaksi Password Reset.

OTP pendaftaran atau OTP bagi proses lain tidak boleh digunakan untuk reset kata laluan.

Keperluan keselamatan:

- OTP dijana menggunakan sumber rawak yang selamat.
- OTP disimpan dalam bentuk hash atau perlindungan yang sesuai.
- OTP hanya sah untuk transaksi Password Reset yang berkaitan.
- OTP yang telah digunakan tidak boleh digunakan semula.
- OTP yang tamat tempoh tidak boleh diterima.
- OTP baharu membatalkan OTP terdahulu bagi transaksi reset yang sama.
- Percubaan berlebihan mesti disekat.
- Rate limiting mesti digunakan.
- OTP tidak boleh direkodkan dalam log plaintext.

#### 6.2.3 Reset Completion

Selepas OTP berjaya disahkan, pengguna dibenarkan menetapkan kata laluan baharu.

Kata laluan baharu mesti mematuhi Password Policy dalam Seksyen 6.

Reset hanya dianggap berjaya selepas sistem mengesahkan dan menyimpan password hash baharu.

#### 6.2.4 Mandatory Security Actions

Selepas Password Reset berjaya, sistem mesti:

1. membatalkan semua sesi aktif pengguna;
2. membatalkan semua refresh token dan token berkaitan yang masih sah;
3. memastikan token lama tidak boleh digunakan untuk mendapatkan sesi baharu;
4. merekodkan audit event Password Reset;
5. menghantar notifikasi keselamatan kepada e-mel berdaftar pengguna;
6. tidak memasukkan OTP atau kata laluan dalam audit log atau notifikasi.

Pengguna perlu log masuk semula menggunakan kata laluan baharu.

Kegagalan membatalkan sesi atau token lama tidak boleh dianggap sebagai Password Reset yang lengkap.

#### 6.2.5 Separation from Account Status and Reactivation

Password Reset hanya memulihkan credential login.

Password Reset tidak boleh:

- menukar akaun `DISABLED` kepada `ACTIVE`;
- menukar akaun `SUSPENDED` kepada `ACTIVE`;
- membatalkan tindakan disable atau suspend;
- memberikan semula role atau access level;
- meluluskan pendaftaran yang belum diluluskan;
- memulihkan kelayakan penyertaan secara automatik;
- memintas proses semakan atau rayuan.

Jika akaun berstatus `DISABLED` atau `SUSPENDED`, pengguna masih tertakluk kepada status tersebut selepas Password Reset selesai.

Pengguna hanya boleh mendapat akses semula selepas proses pengaktifan semula atau semakan status yang berasingan diluluskan oleh pihak berkuasa yang dibenarkan.

#### 6.2.6 Separation from Admin-Assisted Recovery

Password Reset kendiri tidak sama dengan pemulihan akaun berbantukan Admin.

Jika pengguna tidak lagi mempunyai akses kepada e-mel berdaftar dan disahkan, pengguna tidak boleh memintas pengesahan e-mel melalui aliran Password Reset biasa.

Kes tersebut perlu menggunakan proses Admin-Assisted Account Recovery yang berasingan dan tertakluk kepada pengesahan identiti serta kuasa Admin.

Proses Admin-Assisted Account Recovery juga tidak boleh mengaktifkan semula akaun secara automatik.

#### 6.2.7 Implementation Status

| Component | Status |
|---|---|
| Password Reset UI | NOT IMPLEMENTED |
| Password Reset API | NOT IMPLEMENTED |
| Reset OTP issuance | NOT IMPLEMENTED |
| Reset OTP verification | NOT IMPLEMENTED |
| New password submission | NOT IMPLEMENTED |
| Revoke all sessions and tokens | REQUIRED — NOT IMPLEMENTED FOR RESET FLOW |
| Security audit event | REQUIRED — NOT IMPLEMENTED FOR RESET FLOW |
| Security notification | REQUIRED — NOT IMPLEMENTED FOR RESET FLOW |
| Account status preservation | REQUIRED |
| Automatic account reactivation | PROHIBITED |

## 7. OTP Policy

**Status: AGREED — CURRENT BASELINE**

| Setting | Value |
|---|---|
| OTP length | 6 digits |
| Expiry | 5 minutes |
| Maximum attempts | 5 |
| Resend cooldown | 60 seconds |
| Email identity reservation | 15 minutes |

Keperluan keselamatan:

- OTP dijana menggunakan sumber rawak yang selamat.
- OTP disimpan dalam bentuk hash atau perlindungan yang sesuai.
- OTP yang telah digunakan tidak boleh digunakan semula.
- OTP baharu membatalkan OTP terdahulu bagi transaksi yang sama.
- Percubaan berlebihan perlu disekat.
- Rate limiting perlu digunakan.
- OTP tidak boleh dimasukkan dalam log plaintext.
- OTP mesti terikat kepada tujuan dan transaksi yang betul.

### 7.1 Email OTP

Email OTP digunakan untuk pengesahan e-mel dalam Method A.

Penghantaran e-mel menggunakan sender yang dikonfigurasi:

`noreply@m.juhud.run.place`

Pengesahan production perlu merangkumi:

- penghantaran;
- tamat tempoh;
- percubaan salah;
- resend;
- penggunaan semula OTP;
- pengasingan OTP mengikut tujuan;
- perlindungan daripada enumeration dan penyalahgunaan.

### 7.2 WhatsApp OTP

WhatsApp OTP belum disahkan sebagai aliran authentication yang lengkap.

Kewujudan integrasi WhatsApp bagi sesuatu fungsi tidak membuktikan semua login dan pengesahan identiti WhatsApp telah tersedia.

Kaedah dan skop penggunaannya perlu disahkan secara berasingan.

### 7.3 Rate Limiting

Rate limiting perlu digunakan pada peringkat route dan service.

Nilai semasa yang perlu diselaraskan dengan implementasi:

| Operation | Route Limit |
|---|---:|
| Registration | 10 requests / 60 minutes |
| Registration Resume | 5 requests / 15 minutes |
| OTP Request | 10 requests / 15 minutes |
| OTP Verify | 20 requests / 15 minutes |
| Registration Recovery Request | 5 requests / 15 minutes |
| Registration Recovery Verify | 10 requests / 15 minutes |
| Registration Recovery Continue | 10 requests / 15 minutes |

OTP request service mempunyai kawalan tambahan yang lebih ketat:

- maksimum 5 permintaan dalam 15 minit;
- cooldown 60 saat.

Nilai efektif mesti disahkan melalui ujian integrasi kerana kawalan route dan service boleh digunakan serentak.

Rate limiting perlu menggunakan identifier yang dilindungi dan tidak mendedahkan data identiti sensitif.

## 8. Identity Changes

### 8.1 National ID Changes

Ahbab tidak boleh menukar National ID secara terus.

Perubahan memerlukan:

1. permohonan perubahan;
2. dokumen pengenalan baharu;
3. pengesahan Admin yang dibenarkan;
4. semakan pertindihan identiti;
5. pembatalan atau penamatan identiti lama melalui proses terkawal;
6. pautan identiti baharu kepada `user_id` yang sama;
7. audit trail.

Identiti lama tidak boleh dipadam sehingga kehilangan sejarah.

### 8.2 Email Changes

**Status: WORKING BASELINE — Refer to JMV2001**

- Perubahan e-mel memerlukan OTP bagi e-mel baharu.
- E-mel lama kekal aktif sehingga pengesahan berjaya.
- E-mel baharu hanya digunakan selepas OTP berjaya disahkan.
- Perubahan direkodkan dalam audit.
- E-mel baharu mesti diperiksa bagi mengelakkan pertindihan identiti.
- Perubahan e-mel tidak mengubah account status atau access level.

Kelayakan permohonan perubahan e-mel boleh melibatkan akaun `ACTIVE`, `DISABLED` dan `LIMITED`.

Kelayakan tersebut tidak mengaktifkan akaun atau memberikan akses tambahan.

Semakan Admin perlu mengikuti skop kuasa yang berkenaan.

### 8.3 WhatsApp Changes

Perubahan nombor WhatsApp memerlukan pengesahan nombor baharu melalui kaedah yang diluluskan.

Pelaksanaan dan skop OTP WhatsApp masih memerlukan pengesahan.

Nombor yang bertindih dengan akaun lain perlu mengikuti identity conflict workflow.

### 8.4 Passport Changes

Passport boleh ditambah, diganti atau ditamatkan sebagai identiti tambahan.

Perubahan tidak mewujudkan `user_id` baharu.

Perubahan mesti mengekalkan sejarah identiti dan audit.


## 9. Session Management

**Status: AGREED — CURRENT BASELINE**

| Setting | Policy |
|---|---|
| Idle timeout | 30 minutes |
| Maximum lifetime | 12 hours |
| Logout | Revoke current session |
| Logout all | Revoke other active sessions |
| Account DISABLED | Revoke all sessions and related tokens |
| Account SUSPENDED | Revoke all active sessions and related tokens; allow only specifically authorized review or appeal endpoints where applicable |
| Successful Password Reset | Revoke all sessions and related tokens |

Session management is subject to account status, access level and authorization policy.

Requirements:

- A user may view and terminate their own sessions only when the applicable access level and authorization policy permit it.
- LIMITED users must not access session listing, session revocation or token management functions.
- Users must not view or terminate another user's sessions.
- Session tokens must be protected and must not be stored or displayed in a form that enables misuse.
- Password changes, Password Reset, account disablement and other security actions must revoke the applicable sessions and tokens.
- Backend authorization is mandatory. Hiding session controls in the frontend is insufficient.
- Session revocation does not change account status.
- Account reactivation requires a separate authorized process.
- Revoked sessions and tokens must not be reusable.

## 10. Account Recovery

### 10.1 Password Recovery

**Status: REQUIRED — NOT IMPLEMENTED**

Password Reset / Forgot Password ialah fungsi wajib V2.

Pelaksanaannya mesti mengikuti Seksyen 6.2, termasuk:

- penggunaan e-mel berdaftar dan disahkan;
- OTP enam digit;
- tempoh sah lima minit;
- maksimum lima percubaan;
- cooldown resend 60 saat;
- penetapan kata laluan baharu selepas OTP disahkan;
- pembatalan semua sesi dan token lama;
- audit event;
- notifikasi keselamatan.

Password Recovery hanya memulihkan credential.

Ia tidak mengubah status akaun, status pendaftaran, role, access level atau kelayakan penyertaan.

Fungsi ini tidak boleh ditandakan sebagai IMPLEMENTED sehingga aliran lengkap tersedia dan diuji.

### 10.2 Recovery Without Email

**Status: PENDING — SEPARATE ADMIN-ASSISTED PROCESS**

Jika pengguna kehilangan akses kepada e-mel berdaftar, atau tidak mempunyai e-mel seperti pengguna Method B, proses pemulihan perlu menggunakan pengesahan identiti oleh Admin yang diberi kuasa.

Butiran proses masih belum dimuktamadkan.

Prinsip:

- identiti mesti disahkan;
- identity conflict mesti disemak jika berkaitan;
- tindakan direkodkan;
- Admin tidak boleh melihat kata laluan pengguna;
- credential baharu ditetapkan melalui proses selamat;
- sesi dan token lama dibatalkan mengikut polisi;
- pemulihan tidak boleh digunakan untuk memintas kawalan role, status akaun atau UAC;
- pemulihan tidak secara automatik mengaktifkan akaun yang `DISABLED` atau `SUSPENDED`;
- pemulihan credential tidak menggantikan proses pengaktifan semula akaun.

Proses ini tidak boleh dianggap sebagai Password Reset kendiri.

### 10.3 Account Reactivation

**Status: SEPARATE PROCESS**

Pengaktifan semula akaun yang `DISABLED` atau `SUSPENDED` mesti dikendalikan melalui proses pengurusan status akaun yang berasingan.

Prinsip:

- Password Reset tidak mengaktifkan semula akaun.
- OTP tidak mengaktifkan semula akaun.
- Perubahan identiti tidak mengaktifkan semula akaun.
- Admin mesti mempunyai kuasa dan skop yang sah untuk membuat keputusan pengaktifan semula.
- Keputusan, sebab, pihak yang meluluskan dan masa tindakan mesti direkodkan.
- Tiada pengaktifan semula automatik.

Butiran kuasa dan proses pengurusan status akaun dirujuk kepada JMV2001 dan dokumen UAC berkaitan.

## 11. Account Status and Authentication

Authentication perlu memeriksa status akaun sebelum memberikan sesi atau akses.

Status akaun yang digunakan dalam reka bentuk:

- `ACTIVE`
- `DISABLED`
- `SUSPENDED`

Status pendaftaran dan access level adalah berasingan daripada status akaun.

Prinsip:

- `DISABLED` tidak boleh login.
- `SUSPENDED` tidak boleh login atau menerima sesi dan akses aplikasi biasa. Hanya endpoint semakan atau rayuan yang dibenarkan secara khusus boleh digunakan tanpa membuka akses operasi.
- Akaun yang belum diluluskan tidak menerima akses operasi.
- Pengguna yang layak boleh menerima akses `LIMITED` mengikut UAC.
- `LIMITED` bukan role dan tidak mengatasi status `DISABLED` atau `SUSPENDED`.
- Perubahan status akaun mesti direkodkan.
- Pengaktifan semula tidak berlaku secara automatik melalui OTP, Password Reset atau perubahan identiti.
- Password Reset tidak membatalkan status `DISABLED` atau `SUSPENDED`.
- Credential yang berjaya dipulihkan tidak memberikan hak untuk menggunakan fungsi operasi jika status akaun masih menyekat akses.

Perincian pengurusan status akaun dirujuk kepada JMV2001.

## 12. Proposed Data Responsibilities

Nama jadual sebenar hendaklah mengikut schema V2 yang telah dilaksanakan.

Secara konsep, data authentication merangkumi:

| Data Area | Responsibility |
|---|---|
| Users | Rekod akaun utama |
| User Roles | Role pengguna |
| Authentication Identities | Identiti login |
| Credentials | Credential dan password hash |
| OTP Requests | Kitar hayat OTP |
| Registration Drafts | Pendaftaran belum selesai |
| Identity Reservations / Claims | Reservation dan tuntutan identiti |
| Sessions | Sesi aktif dan dibatalkan |
| Authentication Events | Peristiwa keselamatan |
| Audit Logs | Audit tindakan Admin dan tindakan penting |

Jadual yang dicadangkan dalam dokumen lama tidak boleh dianggap perlu diwujudkan semula jika fungsi yang sama sudah diliputi oleh schema semasa.

Sebelum migration baharu, schema sebenar mesti diaudit bagi mengelakkan jadual atau data pendua.

Pelaksanaan Password Reset hendaklah menggunakan struktur OTP, credential, session dan audit yang sesuai jika struktur sedia ada boleh digunakan dengan selamat.

Jangan mewujudkan jadual pendua hanya kerana fungsi Password Reset memerlukan transaksi OTP yang berasingan. Pengasingan tujuan OTP mesti dikuatkuasakan melalui rekod dan validasi transaksi.

Registration lifecycle perlu memastikan hubungan antara draft, identity claim dan reservation tidak menghasilkan rekod yang bercanggah.

Cleanup tidak boleh melepaskan National ID atau WhatsApp claim secara automatik hanya kerana draft telah expired.

## 13. API Responsibilities

API authentication perlu meliputi fungsi berikut mengikut keperluan dan implementasi:

- registration Method A;
- registration Method B;
- registration status;
- registration resume;
- registration cancellation;
- OTP request;
- OTP verification;
- login;
- logout;
- session refresh;
- session listing;
- session revocation;
- identity change;
- identity conflict handling;
- Password Reset request;
- Password Reset OTP verification;
- new password submission;
- Admin-assisted registration;
- Admin-assisted recovery;
- account reactivation workflow.

Nama endpoint, kaedah HTTP dan request/response schema hendaklah mengikuti struktur API sebenar.

Endpoint yang dicadangkan dalam dokumen ini bukan bukti bahawa endpoint tersebut telah dilaksanakan.

Semua endpoint terlindung mesti menguatkuasakan authentication dan authorization di backend.

Endpoint pendaftaran mesti menguatkuasakan:

- duplicate detection;
- idempotency;
- resume eligibility;
- identity conflict handling;
- rate limiting;
- privacy protection;
- registration expiry.

Endpoint Password Reset mesti menguatkuasakan tujuan OTP, tempoh sah, had percubaan, cooldown dan kawalan penggunaan semula.

Endpoint Password Reset tidak boleh mengubah status akaun atau memberikan role dan access level.

Endpoint yang mengubah identity claim mesti menguatkuasakan kuasa dan workflow yang dibenarkan.

## 14. Security Requirements

1. Semua komunikasi menggunakan HTTPS.
2. Password disimpan sebagai hash.
3. OTP tidak disimpan dalam plaintext.
4. Token rawak menggunakan sumber kriptografi yang selamat.
5. Session token dilindungi daripada pendedahan.
6. Data identiti sensitif dienkripsi jika perlu disimpan dalam bentuk yang boleh dibaca semula.
7. Lookup identiti sensitif menggunakan mekanisme keyed hash yang sesuai.
8. Rate limiting dan kawalan percubaan berulang dilaksanakan.
9. Respons tidak mendedahkan sama ada identiti tertentu telah didaftarkan secara tidak perlu.
10. Log tidak boleh mendedahkan National ID, password, OTP atau token.
11. Authorization diperiksa pada backend.
12. Semua tindakan sensitif direkodkan.
13. Data authentication tidak boleh digunakan untuk memintas UAC.
14. Akses Admin mesti mengikut skop dan kuasa yang dibenarkan.
15. Password Reset mesti membatalkan semua sesi dan token lama selepas berjaya.
16. Password Reset mesti menghasilkan audit event dan notifikasi keselamatan.
17. OTP Password Reset mesti terikat kepada transaksi reset dan tidak boleh digunakan bagi tujuan lain.
18. Kegagalan proses keselamatan wajib tidak boleh dilaporkan sebagai reset berjaya.
19. Password Reset tidak boleh menukar status akaun.
20. Password Reset tidak boleh mengaktifkan semula akaun `DISABLED` atau `SUSPENDED`.
21. Account reactivation mesti melalui proses berasingan dengan kuasa dan audit yang sesuai.
22. Pemulihan credential tidak boleh memberikan role, access level atau kelayakan penyertaan secara automatik.
23. Registration submission dan retry mesti selamat daripada penciptaan rekod pendua.
24. Registration resume mesti mengesahkan pemilikan atau kelayakan pengguna.
25. Identity conflict tidak boleh diselesaikan berdasarkan keutamaan masa pendaftaran.
26. Identity claim tidak boleh dilepaskan secara automatik tanpa polisi dan workflow yang diluluskan.
27. Registration expiry dan identity release mesti dianggap sebagai tindakan berasingan.
28. Cleanup mesti idempotent dan mengekalkan audit history.
29. LIMITED access mesti dikuatkuasakan pada backend/API.
30. LIMITED access tidak boleh membenarkan akses kepada data pengguna lain atau modul operasi.

## 15. Implementation Status

Status berikut ialah baseline dokumentasi dan mesti disahkan melalui pemeriksaan kod serta ujian sebelum dianggap sebagai status teknikal muktamad.

| Component | Status |
|---|---|
| Registration backend foundation | PARTIALLY IMPLEMENTED |
| Email OTP registration | PARTIALLY IMPLEMENTED |
| Registration Method A — email only | REQUIRED — NOT FULLY IMPLEMENTED |
| Registration Method B — National ID + password | REQUIRED — NOT FULLY IMPLEMENTED |
| Email delivery | PARTIALLY IMPLEMENTED / NEEDS PRODUCTION VERIFICATION |
| Registration resume | PARTIALLY IMPLEMENTED — CURRENT VALIDATION NEEDS ALIGNMENT |
| Duplicate registration detection | PARTIALLY IMPLEMENTED — NEEDS FURTHER TESTING |
| Registration idempotency | PARTIALLY IMPLEMENTED — CONCURRENCY NEEDS VERIFICATION |
| Registration expiry cleanup | PARTIALLY IMPLEMENTED |
| National ID / WhatsApp claim release workflow | NEEDS IMPLEMENTATION / VERIFICATION |
| Identity conflict investigation workflow | REQUIRED — NEEDS IMPLEMENTATION |
| Account activation | PARTIALLY IMPLEMENTED |
| LIMITED backend enforcement | NEEDS VERIFICATION AGAINST APPROVED SCOPE |
| Login backend | PARTIALLY IMPLEMENTED |
| Session foundation | PARTIALLY IMPLEMENTED |
| Session policy enforcement | NEEDS VERIFICATION |
| Email change | NEEDS VERIFICATION |
| WhatsApp OTP | NOT IMPLEMENTED / NEEDS VERIFICATION |
| National ID verification | NOT IMPLEMENTED / NEEDS VERIFICATION |
| Passport login | PENDING |
| Admin-assisted registration | PENDING |
| Password Reset / Forgot Password | REQUIRED — NOT IMPLEMENTED |
| Password Reset OTP flow | NOT IMPLEMENTED |
| Password Reset session/token revocation | REQUIRED — NOT IMPLEMENTED FOR RESET FLOW |
| Password Reset audit event | REQUIRED — NOT IMPLEMENTED FOR RESET FLOW |
| Password Reset security notification | REQUIRED — NOT IMPLEMENTED FOR RESET FLOW |
| Password Reset account-status preservation | REQUIRED |
| Account reactivation workflow | SEPARATE PROCESS — NEEDS VERIFICATION |
| Recovery without email | PENDING |
| Bootstrap Super Admin | NEEDS VERIFICATION |

Status ini perlu diselaraskan dengan `V2_IMPLEMENTATION_STATUS.md`.

Tiada fungsi boleh dinaik taraf kepada IMPLEMENTED hanya berdasarkan spesifikasi atau kewujudan endpoint.

Pengesahan perlu dibuat melalui:

- pemeriksaan kod;
- ujian unit;
- ujian integrasi;
- ujian keselamatan;
- bukti operasi yang berkaitan.

Keperluan yang belum dilaksanakan mesti kekal sebagai REQUIRED atau PENDING dan tidak boleh dianggap selesai hanya kerana dokumentasinya telah dikemas kini.

## 16. Related Documents

Dokumen ini perlu dibaca bersama:

- `ISSUE-11-REGISTRATION-LIFECYCLE.md`
- `JMV2001-Ahbab-Profile-Account-Management.md`
- `UAC_MATRIX.md`
- `V2_DESIGN_CHECKPOINT.md`
- `V2_IMPLEMENTATION_STATUS.md`
- `DASHBOARD_NAVIGATION_SPEC_V2.md`
- `MASTER_DECISION_REGISTER.md`
- `OPEN_DECISIONS_REGISTER.md`
- `MODULE_REQUIREMENTS.md`

Jika terdapat percanggahan:

1. Keputusan terkini yang telah dipersetujui menjadi asas polisi.
2. UAC menjadi rujukan bagi authorization dan access scope.
3. Registration lifecycle specification menjadi rujukan terperinci bagi lifecycle pendaftaran.
4. Schema dan kod sebenar digunakan untuk menilai status implementasi, bukan untuk mengubah keputusan polisi secara senyap.
5. Sebarang perubahan polisi mesti direkodkan dalam decision register yang berkaitan.

## 17. Working Rules

- Jangan menganggap semua jenis identiti mempunyai kaedah login yang sama.
- Jangan mewajibkan National ID dan WhatsApp untuk memulakan Method A.
- Jangan mewajibkan e-mel dan WhatsApp untuk memulakan Method B.
- Jangan menganggap WhatsApp OTP sudah lengkap.
- Jangan menganggap Password Reset sudah tersedia sebelum pelaksanaan dan pengujian lengkap.
- Jangan menganggap Password Reset kendiri boleh digunakan apabila pengguna kehilangan akses kepada e-mel berdaftar.
- Jangan mencampurkan Password Reset dengan Admin-Assisted Account Recovery.
- Jangan mencampurkan pemulihan credential dengan pengaktifan semula akaun.
- Jangan menganggap Password Reset boleh mengaktifkan akaun `DISABLED` atau `SUSPENDED`.
- Jangan menganggap OTP atau perubahan identiti boleh mengaktifkan semula akaun.
- Jangan menganggap pendaftar terawal ialah pemilik sah identiti yang dipertikaikan.
- Jangan mendedahkan identiti atau maklumat akaun pihak lain semasa mengendalikan identity conflict.
- Jangan melepaskan National ID atau WhatsApp claim secara automatik hanya kerana draft expired.
- Jangan memadam audit history melalui cancellation atau cleanup.
- Jangan membina semula jadual yang sudah wujud tanpa audit schema.
- Jangan mengubah polisi registration OTP semata-mata untuk menyokong fungsi lain.
- Jangan menggunakan OTP registration sebagai pengganti automatik kepada OTP bagi proses lain.
- Jangan menganggap pengesahan identiti memberikan role atau penyertaan.
- Jangan menganggap LIMITED sebagai role.
- Jangan membenarkan LIMITED mengakses modul operasi.
- Jangan menyatakan fungsi sebagai IMPLEMENTED tanpa bukti kod dan ujian.
- Jangan menandakan Password Reset berjaya jika pembatalan sesi/token, audit atau notifikasi keselamatan yang diwajibkan gagal.
- Jangan membenarkan pemulihan credential memintas proses rayuan, semakan atau kelulusan status akaun.
- Jangan melakukan permanent removal tanpa kuasa, dependency checks dan audit yang diwajibkan.

---

**Document Status:** WORKING BASELINE  
**Version:** 1.3  
**Last Updated:** 29 November 2026  
**Next Review:** Registration Method A and Method B implementation, Issue #11 lifecycle safeguards, identity conflict handling, LIMITED backend enforcement and complete Password Reset implementation.
