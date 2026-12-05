-- =============================================================================
-- diCatat (UPTD SDN Ciater 03) — Seed 50 Data Dummy Siswa & Alokasi Kelas
-- =============================================================================
-- Deskripsi :
--   - Membuat 50 data dummy siswa SD Indonesia yang realistis di `public.students`
--   - Mengalokasikan tepat 5 siswa untuk setiap kelas di `public.class_students`
--     (urutan kelas berdasarkan `grade_level ASC, name ASC`, untuk 10 kelas pertama)
--   - Idempoten: aman dijalankan ulang tanpa duplikasi (`ON CONFLICT DO NOTHING`)
--
-- Cara pakai :
--   Salin dan jalankan seluruh query ini di Supabase Dashboard > SQL Editor.
-- =============================================================================

DO $$
DECLARE
  v_school_id        uuid;
  v_academic_year_id uuid;
  v_class_ids        uuid[];
  v_class_count      integer;
  v_student_id       uuid;
  v_class_idx        integer;
  v_inserted_count   integer := 0;
  v_assigned_count   integer := 0;
  rec                record;
BEGIN
  -- 1. Ambil school_id aktif dari profil pengguna atau tabel schools
  SELECT school_id INTO v_school_id
  FROM public.profiles
  WHERE school_id IS NOT NULL
  ORDER BY (CASE WHEN role = 'Staf_Admin' THEN 0 ELSE 1 END), created_at ASC
  LIMIT 1;

  IF v_school_id IS NULL THEN
    SELECT id INTO v_school_id
    FROM public.schools
    ORDER BY created_at ASC
    LIMIT 1;
  END IF;

  IF v_school_id IS NULL THEN
    RAISE EXCEPTION 'Data sekolah (public.schools) belum ditemukan. Buat data sekolah terlebih dahulu.';
  END IF;

  -- 2. Ambil tahun ajaran aktif (jika ada)
  SELECT id INTO v_academic_year_id
  FROM public.academic_years
  WHERE school_id = v_school_id AND is_active = true
  ORDER BY created_at DESC
  LIMIT 1;

  -- 3. Ambil daftar kelas milik sekolah (urut tingkat 1..6 lalu nama A..B)
  IF v_academic_year_id IS NOT NULL THEN
    SELECT array_agg(id ORDER BY grade_level ASC, name ASC)
    INTO v_class_ids
    FROM public.classes
    WHERE school_id = v_school_id
      AND academic_year_id = v_academic_year_id;
  END IF;

  IF v_class_ids IS NULL OR array_length(v_class_ids, 1) IS NULL THEN
    SELECT array_agg(id ORDER BY grade_level ASC, name ASC)
    INTO v_class_ids
    FROM public.classes
    WHERE school_id = v_school_id;
  END IF;

  v_class_count := coalesce(array_length(v_class_ids, 1), 0);

  IF v_class_count = 0 THEN
    RAISE EXCEPTION 'Belum ada kelas pada tabel public.classes untuk sekolah ini. Buat kelas terlebih dahulu.';
  END IF;

  -- 4. Masukkan 50 data dummy siswa dan alokasikan 5 siswa per kelas
  FOR rec IN
    SELECT *
    FROM (
      VALUES
        -- Batch 1 (Siswa 1–5 -> Kelas ke-1)
        (1,  '20260001', 'Aditya Pratama Putra',    'Laki-laki', DATE '2019-02-14', 'Bapak Hendra Pratama',    '081210000001'),
        (2,  '20260002', 'Aisyah Nur Azzahra',      'Perempuan', DATE '2019-04-21', 'Ibu Siti Nurjanah',       '081210000002'),
        (3,  '20260003', 'Arka Maulana Yusuf',      'Laki-laki', DATE '2019-06-08', 'Bapak Yusuf Maulana',     '081210000003'),
        (4,  '20260004', 'Aulia Rahmawati',         'Perempuan', DATE '2019-08-19', 'Ibu Rahma Dewi',          '081210000004'),
        (5,  '20260005', 'Bagas Saputra',           'Laki-laki', DATE '2019-10-03', 'Bapak Agus Saputra',      '081210000005'),

        -- Batch 2 (Siswa 6–10 -> Kelas ke-2)
        (6,  '20260006', 'Bella Puspita Sari',      'Perempuan', DATE '2019-01-27', 'Ibu Puspita Anggraini',   '081210000006'),
        (7,  '20260007', 'Bima Satria Wibowo',      'Laki-laki', DATE '2019-03-11', 'Bapak Eko Wibowo',        '081210000007'),
        (8,  '20260008', 'Cahaya Putri Lestari',    'Perempuan', DATE '2019-05-29', 'Ibu Lestari Handayani',   '081210000008'),
        (9,  '20260009', 'Daffa Alfarizi',          'Laki-laki', DATE '2019-07-16', 'Bapak Rudi Alfarizi',     '081210000009'),
        (10, '20260010', 'Dinda Kirana Maharani',   'Perempuan', DATE '2019-09-24', 'Ibu Kirana Sari',         '081210000010'),

        -- Batch 3 (Siswa 11–15 -> Kelas ke-3)
        (11, '20260011', 'Edo Kurniawan',           'Laki-laki', DATE '2018-02-05', 'Bapak Joko Kurniawan',    '081310000011'),
        (12, '20260012', 'Elvira Safitri',          'Perempuan', DATE '2018-04-17', 'Ibu Fitriani Wulandari',  '081310000012'),
        (13, '20260013', 'Fadhil Ramadhan',         'Laki-laki', DATE '2018-06-22', 'Bapak Rahmat Hidayat',    '081310000013'),
        (14, '20260014', 'Farah Nabila Putri',      'Perempuan', DATE '2018-08-09', 'Ibu Nabila Hasanah',      '081310000014'),
        (15, '20260015', 'Galang Perkasa',          'Laki-laki', DATE '2018-11-12', 'Bapak Bambang Perkasa',   '081310000015'),

        -- Batch 4 (Siswa 16–20 -> Kelas ke-4)
        (16, '20260016', 'Gita Amelia Kartika',     'Perempuan', DATE '2018-01-19', 'Ibu Kartika Sari',        '081310000016'),
        (17, '20260017', 'Hafiz Al-Farisi',         'Laki-laki', DATE '2018-03-28', 'Bapak Ahmad Fauzi',       '081310000017'),
        (18, '20260018', 'Hana Khairunnisa',        'Perempuan', DATE '2018-05-14', 'Ibu Khairunnisah',        '081310000018'),
        (19, '20260019', 'Ibrahim Malik',           'Laki-laki', DATE '2018-07-07', 'Bapak Malik Hakim',       '081310000019'),
        (20, '20260020', 'Intan Permata Hati',      'Perempuan', DATE '2018-10-25', 'Ibu Ratna Permata',       '081310000020'),

        -- Batch 5 (Siswa 21–25 -> Kelas ke-5)
        (21, '20260021', 'Jefri Nurdiansyah',       'Laki-laki', DATE '2017-02-18', 'Bapak Nurdin Santoso',    '085610000021'),
        (22, '20260022', 'Kayla Azzahra Putri',     'Perempuan', DATE '2017-04-04', 'Ibu Dewi Sartika',        '085610000022'),
        (23, '20260023', 'Kenzo Alvaro',            'Laki-laki', DATE '2017-06-15', 'Bapak Andri Wijaya',      '085610000023'),
        (24, '20260024', 'Keysha Oktaviani',        'Perempuan', DATE '2017-08-30', 'Ibu Rina Oktaviani',      '085610000024'),
        (25, '20260025', 'Lutfi Hakim Pratama',     'Laki-laki', DATE '2017-12-02', 'Bapak Lukman Hakim',      '085610000025'),

        -- Batch 6 (Siswa 26–30 -> Kelas ke-6)
        (26, '20260026', 'Maura Salsabila',         'Perempuan', DATE '2017-01-13', 'Ibu Sri Wahyuni',         '085610000026'),
        (27, '20260027', 'Muhammad Rizky Aditya',   'Laki-laki', DATE '2017-03-26', 'Bapak Dedi Supriyadi',    '085610000027'),
        (28, '20260028', 'Nadia Kusuma Wardani',    'Perempuan', DATE '2017-05-09', 'Ibu Kusuma Dewi',         '085610000028'),
        (29, '20260029', 'Naufal Zaki Mubarak',     'Laki-laki', DATE '2017-07-21', 'Bapak Zaki Mubarak',      '085610000029'),
        (30, '20260030', 'Nayla Rahmadani',         'Perempuan', DATE '2017-09-17', 'Ibu Yanti Rahmadani',     '085610000030'),

        -- Batch 7 (Siswa 31–35 -> Kelas ke-7)
        (31, '20260031', 'Oki Setiawan',            'Laki-laki', DATE '2016-02-23', 'Bapak Wahyu Setiawan',    '085710000031'),
        (32, '20260032', 'Putri Ayu Wulandari',     'Perempuan', DATE '2016-04-11', 'Ibu Ayu Lestari',         '085710000032'),
        (33, '20260033', 'Rafa Azka Ramadhan',      'Laki-laki', DATE '2016-06-06', 'Bapak Arif Budiman',      '085710000033'),
        (34, '20260034', 'Raisa Amanda Putri',      'Perempuan', DATE '2016-08-18', 'Ibu Amanda Puspita',      '085710000034'),
        (35, '20260035', 'Raka Dwi Nugroho',        'Laki-laki', DATE '2016-11-28', 'Bapak Tri Nugroho',       '085710000035'),

        -- Batch 8 (Siswa 36–40 -> Kelas ke-8)
        (36, '20260036', 'Salsa Bilqis Azzahra',    'Perempuan', DATE '2016-01-09', 'Ibu Lilis Suryani',       '085710000036'),
        (37, '20260037', 'Satria Yudha Pratama',    'Laki-laki', DATE '2016-03-19', 'Bapak Yudha Pranata',     '085710000037'),
        (38, '20260038', 'Shafa Aulia Rahman',      'Perempuan', DATE '2016-05-27', 'Ibu Aulia Rahmah',        '085710000038'),
        (39, '20260039', 'Syafiq Ardiansyah',       'Laki-laki', DATE '2016-07-12', 'Bapak Ardiansyah Putra',  '085710000039'),
        (40, '20260040', 'Syifa Nurul Hidayah',     'Perempuan', DATE '2016-10-05', 'Ibu Nurul Huda',          '085710000040'),

        -- Batch 9 (Siswa 41–45 -> Kelas ke-9)
        (41, '20260041', 'Tegar Firmansyah',        'Laki-laki', DATE '2015-02-08', 'Bapak Firman Syahputra',  '082110000041'),
        (42, '20260042', 'Tiara Maharani',          'Perempuan', DATE '2015-04-24', 'Ibu Rani Anggraeni',      '082110000042'),
        (43, '20260043', 'Umar Faruq Al-Ghifari',   'Laki-laki', DATE '2015-06-17', 'Bapak Faruq Abdullah',    '082110000043'),
        (44, '20260044', 'Vina Melati Putri',       'Perempuan', DATE '2015-08-29', 'Ibu Melati Kusuma',       '082110000044'),
        (45, '20260045', 'Wildan Firdaus',          'Laki-laki', DATE '2015-11-15', 'Bapak Firdaus Hasan',     '082110000045'),

        -- Batch 10 (Siswa 46–50 -> Kelas ke-10)
        (46, '20260046', 'Wulan Dari Kartini',      'Perempuan', DATE '2015-01-22', 'Ibu Kartini Ningsih',     '082110000046'),
        (47, '20260047', 'Yoga Aditya Saputra',     'Laki-laki', DATE '2015-03-31', 'Bapak Slamet Riyadi',     '082110000047'),
        (48, '20260048', 'Zahra Aulia Khairani',    'Perempuan', DATE '2015-05-11', 'Ibu Khairani Putri',      '082110000048'),
        (49, '20260049', 'Zaki Putra Ramadhan',     'Laki-laki', DATE '2015-07-04', 'Bapak Irwan Ramadhan',    '082110000049'),
        (50, '20260050', 'Zaskia Meisya Putri',     'Perempuan', DATE '2015-09-20', 'Ibu Meisya Indriani',     '082110000050')
    ) AS t(seq_no, nis, full_name, gender, date_of_birth, parent_name, parent_contact)
    ORDER BY seq_no
  LOOP
    -- Insert siswa jika NIS belum ada di sekolah ini
    INSERT INTO public.students (
      school_id,
      full_name,
      nis,
      gender,
      date_of_birth,
      parent_name,
      parent_contact,
      is_deleted
    )
    VALUES (
      v_school_id,
      rec.full_name,
      rec.nis,
      rec.gender,
      rec.date_of_birth,
      rec.parent_name,
      rec.parent_contact,
      false
    )
    ON CONFLICT (school_id, nis) DO UPDATE
      SET is_deleted = false
    RETURNING id INTO v_student_id;

    v_inserted_count := v_inserted_count + 1;

    -- Hitung kelas tujuan: 5 siswa per kelas (1..5 -> kelas 1, 6..10 -> kelas 2, dst.)
    v_class_idx := ((rec.seq_no - 1) / 5) + 1;

    IF v_class_idx <= v_class_count THEN
      INSERT INTO public.class_students (class_id, student_id)
      VALUES (v_class_ids[v_class_idx], v_student_id)
      ON CONFLICT (class_id, student_id) DO NOTHING;

      v_assigned_count := v_assigned_count + 1;
    END IF;
  END LOOP;

  RAISE NOTICE 'Selesai: % data dummy siswa diproses untuk school_id %, % siswa dialokasikan (5 siswa/kelas dari % kelas tersedia).',
    v_inserted_count, v_school_id, v_assigned_count, v_class_count;
END $$;

-- Verifikasi jumlah siswa per kelas setelah seeding:
SELECT
  c.grade_level AS tingkat,
  c.name AS nama_kelas,
  COUNT(cs.student_id) AS jumlah_siswa
FROM public.classes c
LEFT JOIN public.class_students cs ON cs.class_id = c.id
GROUP BY c.id, c.grade_level, c.name
ORDER BY c.grade_level ASC, c.name ASC;
