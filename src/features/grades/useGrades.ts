import { useState, useEffect, useCallback } from 'react'
import { useToast } from '@/components/ui/Toast/useToast'
import {
  getGradeComponents,
  getGrades,
  saveGradeComponents,
  saveGrades,
  deleteGrade,
  type GradeComponent,
  type GradeRow,
} from '@/services/gradeService'

function formatGradeSaveError(err: unknown, fallback: string): string {
  const raw = err instanceof Error ? err.message : ''
  const lower = raw.toLowerCase()
  if (
    lower.includes('row-level security') ||
    lower.includes('42501') ||
    lower.includes('permission denied')
  ) {
    return 'Izin database untuk Guru pada tabel komponen/nilai belum aktif. Jalankan script SQL supabase/fix_grades_rls.sql di Supabase SQL Editor.'
  }
  return raw || fallback
}

/**
 * Hook untuk mengelola komponen nilai dan input nilai siswa
 * dalam satu kelas pada satu semester.
 * Requirements: 18.1
 */
export function useGrades(classId: string, semesterId: string) {
  const { toastSuccess, toastError } = useToast()

  const [components, setComponents] = useState<GradeComponent[]>([])
  const [gradeRows, setGradeRows] = useState<GradeRow[]>([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)

  // Auto-load saat classId atau semesterId berubah
  useEffect(() => {
    if (!classId || !semesterId) {
      setComponents([])
      setGradeRows([])
      return
    }
    let cancelled = false
    setLoading(true)
    Promise.all([
      getGradeComponents(classId, semesterId),
      getGrades(classId, semesterId),
    ])
      .then(([comps, rows]) => {
        if (cancelled) return
        setComponents(comps)
        setGradeRows(rows)
      })
      .catch(() => {
        if (!cancelled) toastError('Gagal memuat data nilai')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [classId, semesterId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Simpan komponen nilai (update/insert/delete), lalu reload
  const saveComponentsFn = useCallback(
    async (newComponents: { name: string; weight: number }[]) => {
      setSaving(true)
      try {
        await saveGradeComponents(
          newComponents.map((c) => ({ ...c, class_id: classId, semester_id: semesterId }))
        )
        const [comps, rows] = await Promise.all([
          getGradeComponents(classId, semesterId),
          getGrades(classId, semesterId),
        ])
        setComponents(comps)
        setGradeRows(rows)
        toastSuccess('Komponen nilai berhasil disimpan')
      } catch (err) {
        toastError(
          'Gagal menyimpan komponen nilai',
          formatGradeSaveError(err, 'Terjadi kesalahan saat menyimpan komponen nilai.')
        )
      } finally {
        setSaving(false)
      }
    },
    [classId, semesterId, toastSuccess, toastError]
  )

  // Update satu nilai siswa secara lokal (optimistic — simpan via saveAllGrades)
  const updateScore = useCallback(
    (studentId: string, componentId: string, score: number | undefined) => {
      setGradeRows((prev) =>
        prev.map((row) => {
          if (row.student_id !== studentId) return row
          const nextGrades = { ...row.grades }
          if (score === undefined) {
            delete nextGrades[componentId]
          } else {
            nextGrades[componentId] = score
          }
          return { ...row, grades: nextGrades }
        })
      )
    },
    []
  )

  // Simpan nilai untuk satu siswa (dari modal Input Nilai) dan perbarui state lokal
  const saveStudentGrades = useCallback(
    async (studentId: string, scores: Record<string, number>) => {
      const existingRow = gradeRows.find((r) => r.student_id === studentId)
      const previousGrades = existingRow?.grades ?? {}

      const payload = Object.entries(scores).map(([componentId, score]) => ({
        student_id: studentId,
        grade_component_id: componentId,
        score,
      }))
      const removedIds = Object.keys(previousGrades).filter(
        (compId) => scores[compId] === undefined
      )

      setSaving(true)
      try {
        if (payload.length > 0) {
          await saveGrades(payload)
        }
        for (const compId of removedIds) {
          await deleteGrade(studentId, compId)
        }

        setGradeRows((prev) =>
          prev.map((row) =>
            row.student_id === studentId
              ? { ...row, grades: { ...scores } }
              : row
          )
        )
        toastSuccess('Nilai siswa berhasil disimpan dan terhubung ke Rapor Siswa')
      } catch (err) {
        toastError(
          'Gagal menyimpan nilai',
          formatGradeSaveError(err, 'Terjadi kesalahan saat menyimpan nilai.')
        )
        throw err
      } finally {
        setSaving(false)
      }
    },
    [gradeRows, toastSuccess, toastError]
  )

  // Simpan semua nilai yang ada di state ke database
  const saveAllGrades = useCallback(async () => {
    const payload: { student_id: string; grade_component_id: string; score: number }[] = []
    for (const row of gradeRows) {
      for (const [componentId, score] of Object.entries(row.grades)) {
        payload.push({ student_id: row.student_id, grade_component_id: componentId, score })
      }
    }
    if (payload.length === 0) return
    setSaving(true)
    try {
      await saveGrades(payload)
      toastSuccess('Semua nilai berhasil disimpan dan terhubung ke Rapor Siswa')
    } catch (err) {
      toastError(
        'Gagal menyimpan nilai',
        formatGradeSaveError(err, 'Terjadi kesalahan saat menyimpan nilai.')
      )
    } finally {
      setSaving(false)
    }
  }, [gradeRows, toastSuccess, toastError])

  return {
    components,
    gradeRows,
    loading,
    saving,
    saveComponents: saveComponentsFn,
    updateScore,
    saveStudentGrades,
    saveAllGrades,
  }
}
