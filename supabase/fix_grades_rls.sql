-- =============================================================================
-- diCatat (UPTD SDN Ciater 03) — Perbaikan RLS Policy Nilai (Guru & Admin)
-- =============================================================================
-- Mengatasi error "Gagal menyimpan komponen nilai" / "row-level security policy"
-- saat Guru mengelola komponen nilai dan menginput nilai siswa untuk Rapor.
--
-- Cara pakai:
--   Salin dan jalankan seluruh script ini di Supabase Dashboard > SQL Editor.
-- =============================================================================

-- 1. Policy grade_components untuk Guru (berdasarkan sekolah yang sama)
DROP POLICY IF EXISTS "guru_grade_components_select" ON public.grade_components;
CREATE POLICY "guru_grade_components_select" ON public.grade_components
  FOR SELECT
  USING (
    class_id IN (
      SELECT id FROM public.classes WHERE school_id = public.get_my_school_id()
    )
    AND public.get_my_role() = 'Guru'
  );

DROP POLICY IF EXISTS "guru_grade_components_insert" ON public.grade_components;
CREATE POLICY "guru_grade_components_insert" ON public.grade_components
  FOR INSERT
  WITH CHECK (
    class_id IN (
      SELECT id FROM public.classes WHERE school_id = public.get_my_school_id()
    )
    AND public.get_my_role() = 'Guru'
  );

DROP POLICY IF EXISTS "guru_grade_components_update" ON public.grade_components;
CREATE POLICY "guru_grade_components_update" ON public.grade_components
  FOR UPDATE
  USING (
    class_id IN (
      SELECT id FROM public.classes WHERE school_id = public.get_my_school_id()
    )
    AND public.get_my_role() = 'Guru'
  )
  WITH CHECK (
    class_id IN (
      SELECT id FROM public.classes WHERE school_id = public.get_my_school_id()
    )
    AND public.get_my_role() = 'Guru'
  );

DROP POLICY IF EXISTS "guru_grade_components_delete" ON public.grade_components;
CREATE POLICY "guru_grade_components_delete" ON public.grade_components
  FOR DELETE
  USING (
    class_id IN (
      SELECT id FROM public.classes WHERE school_id = public.get_my_school_id()
    )
    AND public.get_my_role() = 'Guru'
  );

-- 2. Policy grades untuk Guru (berdasarkan sekolah yang sama)
DROP POLICY IF EXISTS "guru_grades_all" ON public.grades;
CREATE POLICY "guru_grades_all" ON public.grades
  FOR ALL
  USING (
    grade_component_id IN (
      SELECT gc.id
      FROM public.grade_components gc
      JOIN public.classes c ON c.id = gc.class_id
      WHERE c.school_id = public.get_my_school_id()
    )
    AND public.get_my_role() = 'Guru'
  )
  WITH CHECK (
    grade_component_id IN (
      SELECT gc.id
      FROM public.grade_components gc
      JOIN public.classes c ON c.id = gc.class_id
      WHERE c.school_id = public.get_my_school_id()
    )
    AND public.get_my_role() = 'Guru'
  );
