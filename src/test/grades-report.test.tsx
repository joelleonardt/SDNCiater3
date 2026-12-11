import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import GradesPage from '@/features/grades/GradesPage'
import GradeComponentsConfig from '@/features/grades/GradeComponentsConfig'
import ReportsPage from '@/features/reports/ReportsPage'
import { useAuthStore } from '@/stores/authStore'
import { useAppStore } from '@/stores/appStore'
import * as classService from '@/services/classService'
import * as settingsService from '@/services/settingsService'
import * as gradeService from '@/services/gradeService'
import * as reportService from '@/services/reportService'

vi.mock('@/services/classService', () => ({
  getClasses: vi.fn(),
}))

vi.mock('@/services/settingsService', () => ({
  getSemestersByAcademicYear: vi.fn(),
  getGradeScales: vi.fn(),
}))

vi.mock('@/services/gradeService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/gradeService')>()
  return {
    ...actual,
    getGradeComponents: vi.fn(),
    getGrades: vi.fn(),
    saveGradeComponents: vi.fn(),
    saveGrades: vi.fn(),
    deleteGrade: vi.fn(),
  }
})

vi.mock('@/services/reportService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/reportService')>()
  return {
    ...actual,
    getStudentsByClass: vi.fn(),
    getStudentReportCardData: vi.fn(),
    generateReportCardPdf: vi.fn(),
    generateAttendancePdf: vi.fn(),
  }
})

const sampleClass = {
  id: 'class-1',
  school_id: 'school-1',
  academic_year_id: 'ay-1',
  name: '1A',
  grade_level: 1,
  homeroom_teacher_id: 'guru-1',
  created_at: '2026-07-01T00:00:00Z',
}

const sampleSemester = {
  id: 'sem-1',
  academic_year_id: 'ay-1',
  name: 'Ganjil' as const,
}

const sampleComponents = [
  { id: 'comp-1', class_id: 'class-1', semester_id: 'sem-1', name: 'Tugas', weight: 40 },
  { id: 'comp-2', class_id: 'class-1', semester_id: 'sem-1', name: 'UAS', weight: 60 },
]

describe('GradesPage action & ReportsPage Rapor Siswa connection', () => {
  beforeEach(() => {
    vi.clearAllMocks()

    useAuthStore.setState({
      profile: {
        id: 'guru-1',
        school_id: 'school-1',
        full_name: 'Budi Santoso, S.Pd.',
        email: 'budi@sdnciater3.sch.id',
        role: 'Guru',
        requested_role: null,
        avatar_url: null,
        is_active: true,
        created_at: '2026-07-01T00:00:00Z',
      },
    })

    useAppStore.setState({
      activeAcademicYear: {
        id: 'ay-1',
        school_id: 'school-1',
        name: '2025/2026',
        is_active: true,
        created_at: '2026-07-01T00:00:00Z',
      },
      activeSemester: sampleSemester,
    })

    vi.mocked(classService.getClasses).mockResolvedValue([sampleClass])
    vi.mocked(settingsService.getSemestersByAcademicYear).mockResolvedValue([sampleSemester])
    vi.mocked(settingsService.getGradeScales).mockResolvedValue([
      { id: 'gs-1', school_id: 'school-1', min_score: 85, max_score: 100, letter: 'A' },
      { id: 'gs-2', school_id: 'school-1', min_score: 70, max_score: 84, letter: 'B' },
    ])
    vi.mocked(gradeService.getGradeComponents).mockResolvedValue(sampleComponents)
    vi.mocked(gradeService.getGrades).mockResolvedValue([
      {
        student_id: 'stu-1',
        nis: '20260001',
        full_name: 'Aditya Pratama Putra',
        grades: {},
      },
    ])
    vi.mocked(gradeService.saveGrades).mockResolvedValue(undefined)
  })

  it('allows opening Input Nilai action modal for a student and saving grades', async () => {
    render(
      <MemoryRouter>
        <GradesPage />
      </MemoryRouter>
    )

    const inputRowBtn = await screen.findByRole(
      'button',
      { name: /Input nilai Aditya Pratama Putra/i },
      { timeout: 4000 }
    )
    fireEvent.click(inputRowBtn)

    expect(await screen.findByRole('dialog')).toBeInTheDocument()

    const tugasInput = screen.getByLabelText(/Input nilai Tugas/i)
    const uasInput = screen.getByLabelText(/Input nilai UAS/i)
    fireEvent.change(tugasInput, { target: { value: '85' } })
    fireEvent.change(uasInput, { target: { value: '90' } })

    fireEvent.click(screen.getByRole('button', { name: /^Simpan Nilai$/i }))

    await waitFor(() => {
      expect(gradeService.saveGrades).toHaveBeenCalledWith([
        { student_id: 'stu-1', grade_component_id: 'comp-1', score: 85 },
        { student_id: 'stu-1', grade_component_id: 'comp-2', score: 90 },
      ])
    })
  })

  it('auto-selects Rapor Siswa tab from query params and renders live preview connected to saved grades', async () => {
    vi.mocked(reportService.getStudentsByClass).mockResolvedValue([
      {
        id: 'stu-1',
        school_id: 'school-1',
        nis: '20260001',
        full_name: 'Aditya Pratama Putra',
        gender: 'Laki-laki',
        date_of_birth: '2019-02-14',
        parent_name: null,
        parent_contact: null,
        is_deleted: false,
        created_at: '2026-07-01T00:00:00Z',
      },
    ])
    vi.mocked(reportService.getStudentReportCardData).mockResolvedValue({
      studentName: 'Aditya Pratama Putra',
      nis: '20260001',
      schoolName: 'UPTD SDN Ciater 03',
      schoolAddress: 'Jl. Ciater Raya',
      principalName: 'Kepala Sekolah',
      className: '1A',
      homeroomTeacher: 'Budi Santoso, S.Pd.',
      semesterName: 'Ganjil',
      academicYearName: '2025/2026',
      grades: [
        { component_name: 'Tugas', weight: 40, effectivePercent: 40, score: 85 },
        { component_name: 'UAS', weight: 60, effectivePercent: 60, score: 90 },
      ],
      nilaiAkhir: 88,
      hurufAkhir: 'A',
      attendanceSummary: { hadir: 18, sakit: 1, izin: 0, alfa: 0 },
    })

    render(
      <MemoryRouter initialEntries={['/reports?tab=rapor&classId=class-1&studentId=stu-1&semesterId=sem-1']}>
        <ReportsPage />
      </MemoryRouter>
    )

    expect(await screen.findByText('Pratinjau Nilai Rapor')).toBeInTheDocument()
    expect(await screen.findByText('88 (A)')).toBeInTheDocument()
    expect(screen.getByText('Tugas')).toBeInTheDocument()
    expect(screen.getByText('UAS')).toBeInTheDocument()
  })

  it('allows Guru to configure and save relative component weights (e.g. 1:1:1 = 33.3%)', async () => {
    const onSave = vi.fn()
    render(
      <GradeComponentsConfig
        classId="class-1"
        semesterId="sem-1"
        components={[
          { id: 'c1', class_id: 'class-1', semester_id: 'sem-1', name: 'Tugas', weight: 1 },
          { id: 'c2', class_id: 'class-1', semester_id: 'sem-1', name: 'UTS', weight: 1 },
          { id: 'c3', class_id: 'class-1', semester_id: 'sem-1', name: 'UAS', weight: 1 },
        ]}
        saving={false}
        onSave={onSave}
      />
    )

    expect(await screen.findByText(/Total bobot relatif: 3/i)).toBeInTheDocument()
    expect(screen.getAllByText('33,3%')).toHaveLength(3)

    const saveBtn = screen.getByRole('button', { name: /Simpan Komponen/i })
    expect(saveBtn).toBeEnabled()
    fireEvent.click(saveBtn)

    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith([
        { name: 'Tugas', weight: 1 },
        { name: 'UTS', weight: 1 },
        { name: 'UAS', weight: 1 },
      ])
    })
  })
})
