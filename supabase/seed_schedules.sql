-- =============================================================================
-- diCatat (UPTD SDN Ciater 03) — Seed Jadwal Pelajaran Lengkap (Senin–Jumat)
-- =============================================================================
-- Deskripsi :
--   - Mengisi sisa mata pelajaran yang masih kosong di `public.schedules`
--     untuk setiap kelas pada hari Senin s.d. Jumat (day_of_week 1–5).
--   - Kelas 1 & 2 memiliki 8 mata pelajaran per minggu.
--   - Kelas 3, 4, 5, & 6 memiliki 9 mata pelajaran per minggu (ditambah IPAS).
--   - Jadwal yang sudah ada TIDAK ditimpa atau diduplikasi.
--   - Aman terhadap bentrok jam kelas maupun bentrok jam guru (`UNIQUE` + overlap).
--
-- Cara pakai :
--   Salin dan jalankan seluruh query ini di Supabase Dashboard > SQL Editor.
-- =============================================================================

DO $$
DECLARE
  v_school_id        uuid;
  v_academic_year_id uuid;
  v_teacher_ids      uuid[];
  v_teacher_count    integer;
  v_class_idx        integer := 0;
  v_subj_idx         integer;
  v_subjects         text[];
  v_subject          text;
  v_already_exists   boolean;
  v_candidates       uuid[];
  v_t_id             uuid;
  v_inserted_this    boolean;
  v_inserted_count   integer := 0;
  v_class_total      integer := 0;
  cls                record;
  day_rec            record;
  slot_rec           record;
  t_offset           integer;
BEGIN
  -- 1. Ambil school_id aktif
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
    RAISE EXCEPTION 'Data sekolah (public.schools) belum ditemukan.';
  END IF;

  -- 2. Ambil tahun ajaran aktif (jika ada)
  SELECT id INTO v_academic_year_id
  FROM public.academic_years
  WHERE school_id = v_school_id AND is_active = true
  ORDER BY created_at DESC
  LIMIT 1;

  -- 3. Ambil daftar guru aktif di sekolah (fallback ke semua profil aktif sekolah)
  SELECT array_agg(id ORDER BY created_at ASC, full_name ASC)
  INTO v_teacher_ids
  FROM public.profiles
  WHERE school_id = v_school_id
    AND role = 'Guru'
    AND is_active = true;

  IF v_teacher_ids IS NULL OR array_length(v_teacher_ids, 1) IS NULL THEN
    SELECT array_agg(id ORDER BY created_at ASC, full_name ASC)
    INTO v_teacher_ids
    FROM public.profiles
    WHERE school_id = v_school_id
      AND is_active = true;
  END IF;

  v_teacher_count := coalesce(array_length(v_teacher_ids, 1), 0);

  IF v_teacher_count = 0 THEN
    RAISE EXCEPTION 'Belum ada akun Guru/pengguna aktif di public.profiles untuk sekolah ini.';
  END IF;

  -- 4. Iterasi setiap kelas milik sekolah (urut tingkat 1..6 lalu nama kelas)
  FOR cls IN
    SELECT *
    FROM public.classes
    WHERE school_id = v_school_id
      AND (v_academic_year_id IS NULL OR academic_year_id = v_academic_year_id)
    ORDER BY grade_level ASC, name ASC
  LOOP
    v_class_idx := v_class_idx + 1;
    v_class_total := v_class_total + 1;

    -- Tentukan 8 mata pelajaran (Kelas 1–2) atau 9 mata pelajaran (Kelas 3–6)
    IF cls.grade_level <= 2 THEN
      v_subjects := ARRAY[
        'Bahasa Indonesia',
        'Matematika',
        'Pendidikan Pancasila',
        'Pendidikan Agama dan Budi Pekerti',
        'Seni dan Budaya',
        'PJOK',
        'Bahasa Inggris',
        'Muatan Lokal / Bahasa Daerah'
      ];
    ELSE
      v_subjects := ARRAY[
        'Bahasa Indonesia',
        'Matematika',
        'Ilmu Pengetahuan Alam dan Sosial (IPAS)',
        'Pendidikan Pancasila',
        'Pendidikan Agama dan Budi Pekerti',
        'Seni dan Budaya',
        'PJOK',
        'Bahasa Inggris',
        'Muatan Lokal / Bahasa Daerah'
      ];
    END IF;

    -- 5. Tambahkan setiap mata pelajaran yang belum ada pada kelas ini
    FOR v_subj_idx IN 1..array_length(v_subjects, 1)
    LOOP
      v_subject := v_subjects[v_subj_idx];

      SELECT EXISTS (
        SELECT 1
        FROM public.schedules s
        WHERE s.class_id = cls.id
          AND (
            lower(trim(s.subject)) = lower(v_subject)
            OR (v_subject = 'PJOK' AND (lower(s.subject) = 'pjok' OR lower(s.subject) LIKE 'pendidikan jasmani%'))
            OR (v_subject LIKE '%(IPAS)%' AND (lower(s.subject) = 'ipas' OR lower(s.subject) LIKE 'ilmu pengetahuan alam%'))
          )
      ) INTO v_already_exists;

      IF v_already_exists THEN
        CONTINUE;
      END IF;

      -- Susun kandidat guru: dahulukan wali kelas jika valid, lalu rotasi guru aktif lainnya
      v_candidates := ARRAY[]::uuid[];
      IF cls.homeroom_teacher_id IS NOT NULL AND cls.homeroom_teacher_id = ANY(v_teacher_ids) THEN
        v_candidates := array_append(v_candidates, cls.homeroom_teacher_id);
      END IF;

      FOR t_offset IN 0..(v_teacher_count - 1)
      LOOP
        v_t_id := v_teacher_ids[((v_class_idx + v_subj_idx + t_offset) % v_teacher_count) + 1];
        IF NOT (v_t_id = ANY(v_candidates)) THEN
          v_candidates := array_append(v_candidates, v_t_id);
        END IF;
      END LOOP;

      v_inserted_this := false;

      -- Pilih hari Senin–Jumat (1..5) dengan jadwal paling sedikit terlebih dahulu
      FOR day_rec IN
        SELECT d AS day_no
        FROM generate_series(1, 5) AS d
        LEFT JOIN public.schedules sc
          ON sc.class_id = cls.id AND sc.day_of_week = d
        GROUP BY d
        ORDER BY COUNT(sc.id) ASC, d ASC
      LOOP
        EXIT WHEN v_inserted_this;

        -- Coba slot jam belajar SD yang realistis (pagi, lalu siang, lalu slot pendek cadangan)
        FOR slot_rec IN
          SELECT st, et
          FROM (
            VALUES
              (1,  TIME '07:00', TIME '08:05'),
              (2,  TIME '08:10', TIME '09:15'),
              (3,  TIME '09:30', TIME '10:35'),
              (4,  TIME '10:40', TIME '11:45'),
              (5,  TIME '11:50', TIME '12:55'),
              (6,  TIME '13:00', TIME '13:45'),
              (7,  TIME '13:50', TIME '14:35'),
              (8,  TIME '14:40', TIME '15:25'),
              (9,  TIME '15:30', TIME '16:15'),
              (10, TIME '16:20', TIME '16:45'),
              (11, TIME '16:50', TIME '17:15'),
              (12, TIME '17:20', TIME '17:45'),
              (13, TIME '17:50', TIME '18:15'),
              (14, TIME '18:20', TIME '18:45'),
              (15, TIME '18:50', TIME '19:15'),
              (16, TIME '19:20', TIME '19:45'),
              (17, TIME '19:50', TIME '20:15'),
              (18, TIME '20:20', TIME '20:45'),
              (19, TIME '20:50', TIME '21:15'),
              (20, TIME '07:00', TIME '07:25'),
              (21, TIME '07:30', TIME '07:55'),
              (22, TIME '08:00', TIME '08:25'),
              (23, TIME '08:30', TIME '08:55'),
              (24, TIME '09:00', TIME '09:25'),
              (25, TIME '10:00', TIME '10:25'),
              (26, TIME '10:30', TIME '10:55'),
              (27, TIME '11:00', TIME '11:25'),
              (28, TIME '11:30', TIME '11:55'),
              (29, TIME '12:00', TIME '12:25'),
              (30, TIME '12:30', TIME '12:55')
          ) AS slots(prio, st, et)
          ORDER BY prio ASC
        LOOP
          EXIT WHEN v_inserted_this;

          -- Pastikan kelas belum memiliki pelajaran di jam tersebut
          IF EXISTS (
            SELECT 1
            FROM public.schedules c_chk
            WHERE c_chk.class_id = cls.id
              AND c_chk.day_of_week = day_rec.day_no
              AND c_chk.start_time < slot_rec.et
              AND c_chk.end_time > slot_rec.st
          ) THEN
            CONTINUE;
          END IF;

          -- Cari guru yang tidak bentrok pada hari & jam tersebut
          FOR t_offset IN 1..array_length(v_candidates, 1)
          LOOP
            v_t_id := v_candidates[t_offset];

            IF NOT EXISTS (
              SELECT 1
              FROM public.schedules t_chk
              WHERE t_chk.teacher_id = v_t_id
                AND t_chk.day_of_week = day_rec.day_no
                AND t_chk.start_time < slot_rec.et
                AND t_chk.end_time > slot_rec.st
            ) THEN
              INSERT INTO public.schedules (
                class_id,
                teacher_id,
                subject,
                day_of_week,
                start_time,
                end_time
              )
              VALUES (
                cls.id,
                v_t_id,
                v_subject,
                day_rec.day_no,
                slot_rec.st,
                slot_rec.et
              );

              v_inserted_this := true;
              v_inserted_count := v_inserted_count + 1;
              EXIT;
            END IF;
          END LOOP;
        END LOOP;
      END LOOP;

      IF NOT v_inserted_this THEN
        RAISE NOTICE 'Slot penuh untuk kelas % mata pelajaran %; tambahkan akun guru aktif atau atur manual.',
          cls.name, v_subject;
      END IF;
    END LOOP;
  END LOOP;

  RAISE NOTICE 'Selesai: % jadwal mata pelajaran baru ditambahkan untuk % kelas (dengan % guru aktif).',
    v_inserted_count, v_class_total, v_teacher_count;
END $$;

-- Verifikasi jumlah mata pelajaran per kelas (Senin–Jumat):
SELECT
  c.grade_level AS tingkat,
  c.name AS nama_kelas,
  COUNT(s.id) AS total_mapel,
  COUNT(s.id) FILTER (WHERE s.day_of_week = 1) AS senin,
  COUNT(s.id) FILTER (WHERE s.day_of_week = 2) AS selasa,
  COUNT(s.id) FILTER (WHERE s.day_of_week = 3) AS rabu,
  COUNT(s.id) FILTER (WHERE s.day_of_week = 4) AS kamis,
  COUNT(s.id) FILTER (WHERE s.day_of_week = 5) AS jumat
FROM public.classes c
LEFT JOIN public.schedules s ON s.class_id = c.id
GROUP BY c.id, c.grade_level, c.name
ORDER BY c.grade_level ASC, c.name ASC;
