import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { buildCsvContent, buildExcelXml } from '@/lib/dataExport'
import ReportsPage from '@/features/reports/ReportsPage'
import { useAuthStore } from '@/stores/authStore'
import { useAppStore } from '@/stores/appStore'
import * as classService from '@/services/classService'
import * as settingsService from '@/services/settingsService'
import * as reportService from '@/services/reportService'

vi.mock('@/services/classService', () => ({
  getClasses: vi.fn(),
}))

vi.mock('@/services/settingsService', () => ({
  getSemestersByAcademicYear: vi.fn(),
  getGradeScales: vi.fn(),
}))

vi.mock('@/services/reportService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/reportService')>()
  return {
    ...actual,
    getStudentsByClass: vi.fn(),
    getStudentReportCardData: vi.fn(),
    exportAttendanceCsv: vi.fn(),
    exportAttendanceExcel: vi.fn(),
    exportReportCardCsv: vi.fn(),
    exportReportCardExcel: vi.fn(),
    generateAttendancePdf: vi.fn(),
    generateReportCardPdf: vi.fn(),
  }
})

describe('dataExport utilities & ReportsPage CSV/Excel export actions', () => {
  beforeEach(() => {
    vi.clearAllMocks()

    useAuthStore.setState({
      profile: {
        id: 'admin-1',
        school_id: 'school-1',
        full_name: 'Admin Sekolah',
        email: 'admin@sdnciater3.sch.id',
        role: 'Staf_Admin',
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
      activeSemester: {
        id: 'sem-1',
        academic_year_id: 'ay-1',
        name: 'Ganjil',
      },
    })

    vi.mocked(classService.getClasses).mockResolvedValue([
      {
        id: 'class-1',
        school_id: 'school-1',
        academic_year_id: 'ay-1',
        name: '1A',
        grade_level: 1,
        homeroom_teacher_id: null,
        created_at: '2026-07-01T00:00:00Z',
      },
    ])
    vi.mocked(settingsService.getSemestersByAcademicYear).mockResolvedValue([
      { id: 'sem-1', academic_year_id: 'ay-1', name: 'Ganjil' },
    ])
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
      homeroomTeacher: 'Wali Kelas',
      semesterName: 'Ganjil',
      academicYearName: '2025/2026',
      grades: [{ component_name: 'Tugas', weight: 1, effectivePercent: 100, score: 90 }],
      nilaiAkhir: 90,
      hurufAkhir: 'A',
      attendanceSummary: { hadir: 10, sakit: 0, izin: 0, alfa: 0 },
    })
    vi.mocked(reportService.exportAttendanceCsv).mockResolvedValue(undefined)
    vi.mocked(reportService.exportReportCardExcel).mockResolvedValue(undefined)
  })

  it('builds safe UTF-8 CSV and Excel SpreadsheetML XML with formula-injection protection', () => {
    const csv = buildCsvContent(
      ['No', 'Nama', 'Catatan'],
      [[1, 'Budi, "Santoso"', '=SUM(A1:A2)']],
      [['Sekolah', 'UPTD SDN Ciater 03']]
    )
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain('"Budi, ""Santoso"""')
    expect(csv).toContain("'=SUM(A1:A2)")

    const xml = buildExcelXml(
      'Rapor Siswa: 1A',
      ['No', 'Nama', 'Nilai'],
      [[1, 'Aisyah <Test>', 95]],
      { title: 'Rapor Siswa' }
    )
    expect(xml).toContain('<?mso-application progid="Excel.Sheet"?>')
    expect(xml).toContain('ss:Name="Rapor Siswa 1A"')
    expect(xml).toContain('Aisyah &lt;Test&gt;')
    expect(xml).toContain('<Data ss:Type="Number">95</Data>')
  })

  it('allows downloading attendance report as CSV and report card as Excel from ReportsPage', async () => {
    render(
      <MemoryRouter>
        <ReportsPage />
      </MemoryRouter>
    )

    const classSelect = await screen.findByLabelText(/Pilih kelas laporan kehadiran/i)
    await waitFor(() => expect(classSelect).not.toBeDisabled())
    fireEvent.change(classSelect, { target: { value: 'class-1' } })

    const exportAttBtn = screen.getByRole('button', { name: /Ekspor laporan kehadiran/i })
    fireEvent.pointerDown(exportAttBtn, { button: 0, ctrlKey: false })

    expect(await screen.findByText('Unduh Excel (.xls)')).toBeInTheDocument()
    expect(screen.getByText('Cetak / Unduh PDF')).toBeInTheDocument()
    const csvMenuItem = screen.getByText('Unduh CSV (.csv)')
    fireEvent.click(csvMenuItem)

    await waitFor(() => {
      expect(reportService.exportAttendanceCsv).toHaveBeenCalledTimes(1)
    })

    // Pindah ke tab Rapor Siswa dan unduh Excel
    fireEvent.click(screen.getByRole('button', { name: /Rapor Siswa/i }))
    const raporClassSelect = await screen.findByLabelText(/Pilih kelas rapor/i)
    fireEvent.change(raporClassSelect, { target: { value: 'class-1' } })

    expect(await screen.findByText('Pratinjau Nilai Rapor')).toBeInTheDocument()

    const exportRaporBtn = screen.getByRole('button', { name: /Ekspor rapor siswa/i })
    await waitFor(() => expect(exportRaporBtn).not.toBeDisabled())
    fireEvent.pointerDown(exportRaporBtn, { button: 0, ctrlKey: false })

    const excelMenuItem = await screen.findByText('Unduh Excel (.xls)')
    fireEvent.click(excelMenuItem)

    await waitFor(() => {
      expect(reportService.exportReportCardExcel).toHaveBeenCalledWith('stu-1', 'sem-1')
    })
  })
})
