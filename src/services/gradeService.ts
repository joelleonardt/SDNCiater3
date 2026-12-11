import { supabase } from './supabase'

// shortcut: same cast pattern as settingsService — bypasses typed-client inference for insert/upsert
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any

function throwOnError(error: { message: string } | null, fallback: string): void {
  if (error) throw new Error(error.message || fallback)
}

// ─── Types ────────────────────────────────────────────────────────────────────

export interface GradeComponent {
  id: string
  class_id: string
  semester_id: string
  name: string
  weight: number
}

export interface GradeRow {
  student_id: string
  nis?: string
  full_name: string
  /** key = grade_component_id, value = score */
  grades: Record<string, number>
}

export const DEFAULT_GRADE_COMPONENTS = [
  { name: 'Tugas', weight: 20 },
  { name: 'Ulangan Harian', weight: 30 },
  { name: 'UTS', weight: 25 },
  { name: 'UAS', weight: 25 },
] as const

// ─── Grade Components ─────────────────────────────────────────────────────────

export async function getGradeComponents(
  classId: string,
  semesterId: string
): Promise<GradeComponent[]> {
  const { data, error } = await supabase
    .from('grade_components')
    .select('*')
    .eq('class_id', classId)
    .eq('semester_id', semesterId)
    .order('name')
  throwOnError(error, 'Gagal memuat komponen nilai')
  return data ?? []
}

export async function saveGradeComponents(
  components: { class_id: string; semester_id: string; name: string; weight: number }[]
): Promise<void> {
  if (components.length === 0) return
  const { class_id, semester_id } = components[0]

  // Pertahankan id komponen yang namanya sama agar nilai siswa di tabel `grades` tidak ikut terhapus
  const existing = await getGradeComponents(class_id, semester_id)
  const existingByName = new Map(
    existing.map((c) => [c.name.trim().toLowerCase(), c])
  )

  const retainedIds = new Set<string>()
  const toInsert: { class_id: string; semester_id: string; name: string; weight: number }[] = []

  for (const comp of components) {
    const trimmedName = comp.name.trim()
    const match = existingByName.get(trimmedName.toLowerCase())
    if (match) {
      retainedIds.add(match.id)
      if (match.weight !== comp.weight || match.name !== trimmedName) {
        const { error: updateError } = await db
          .from('grade_components')
          .update({ name: trimmedName, weight: comp.weight })
          .eq('id', match.id)
        throwOnError(updateError, 'Gagal memperbarui komponen nilai')
      }
    } else {
      toInsert.push({ ...comp, name: trimmedName })
    }
  }

  const toDeleteIds = existing
    .filter((c) => !retainedIds.has(c.id))
    .map((c) => c.id)

  if (toDeleteIds.length > 0) {
    const { error: deleteError } = await supabase
      .from('grade_components')
      .delete()
      .in('id', toDeleteIds)
    throwOnError(deleteError, 'Gagal menghapus komponen nilai yang dihapus')
  }

  if (toInsert.length > 0) {
    const { error: insertError } = await db.from('grade_components').insert(toInsert)
    throwOnError(insertError, 'Gagal menyimpan komponen nilai baru')
  }
}

// ─── Grades ───────────────────────────────────────────────────────────────────

export async function getGrades(
  classId: string,
  semesterId: string
): Promise<GradeRow[]> {
  // Ambil semua siswa aktif di kelas ini (cast ke any agar join students terima)
  const { data: classStudents, error: csError } = await db
    .from('class_students')
    .select('student_id, students(full_name, nis, is_deleted)')
    .eq('class_id', classId)
  throwOnError(csError, 'Gagal memuat daftar siswa')

  // Ambil komponen nilai untuk kelas + semester ini
  const components = await getGradeComponents(classId, semesterId)
  const componentIds = components.map((c) => c.id)

  // Ambil semua nilai untuk komponen tersebut
  let allGrades: { student_id: string; grade_component_id: string; score: number }[] = []
  if (componentIds.length > 0) {
    const { data: gradesData, error: gradesError } = await supabase
      .from('grades')
      .select('student_id, grade_component_id, score')
      .in('grade_component_id', componentIds)
    throwOnError(gradesError, 'Gagal memuat nilai')
    allGrades = gradesData ?? []
  }

  type ClassStudentRow = {
    student_id: string
    students: { full_name: string; nis?: string; is_deleted?: boolean } | null
  }
  // Gabungkan: satu baris per siswa aktif, diurutkan abjad
  return ((classStudents ?? []) as ClassStudentRow[])
    .filter((cs) => cs.students && !cs.students.is_deleted)
    .map((cs) => {
      const student = cs.students!
      const gradesMap: Record<string, number> = {}
      for (const g of allGrades) {
        if (g.student_id === cs.student_id) {
          gradesMap[g.grade_component_id] = g.score
        }
      }
      return {
        student_id: cs.student_id,
        nis: student.nis ?? '',
        full_name: student.full_name ?? '',
        grades: gradesMap,
      }
    })
    .sort((a, b) => a.full_name.localeCompare(b.full_name, 'id'))
}

export async function saveGrades(
  grades: { student_id: string; grade_component_id: string; score: number }[]
): Promise<void> {
  if (grades.length === 0) return
  const { error } = await db
    .from('grades')
    .upsert(grades, { onConflict: 'student_id,grade_component_id' })
  throwOnError(error, 'Gagal menyimpan nilai')
}

export async function deleteGrade(
  studentId: string,
  gradeComponentId: string
): Promise<void> {
  const { error } = await supabase
    .from('grades')
    .delete()
    .eq('student_id', studentId)
    .eq('grade_component_id', gradeComponentId)
  throwOnError(error, 'Gagal menghapus nilai komponen')
}

// ─── Calculation ──────────────────────────────────────────────────────────────

/**
 * Hitung rata-rata tertimbang: sum(score * weight) / sum(weight).
 * Hanya komponen yang memiliki skor di `grades` yang dihitung.
 * Kembalikan 0 jika tidak ada komponen atau total bobot 0.
 */
export function calculateWeightedAverage(
  grades: Record<string, number>,
  components: GradeComponent[]
): number {
  let totalWeight = 0
  let weightedSum = 0
  for (const comp of components) {
    const score = grades[comp.id]
    if (score !== undefined) {
      weightedSum += score * comp.weight
      totalWeight += comp.weight
    }
  }
  return totalWeight === 0 ? 0 : weightedSum / totalWeight
}
