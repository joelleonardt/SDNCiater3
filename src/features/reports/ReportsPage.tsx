/**
 * ReportsPage — halaman laporan kehadiran dan rapor siswa.
 * Requirements: 11.1, 11.2, 11.3
 */
import * as React from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Loader2, PencilLine, Download, FileSpreadsheet, FileText, Printer, ChevronDown } from 'lucide-react'
import { useAuthStore } from '@/stores/authStore'
import { useAppStore } from '@/stores/appStore'
import { useToast } from '@/components/ui/Toast/useToast'
import PageHeader from '@/components/ui/PageHeader'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatNumber } from '@/lib/utils'
import { getClasses } from '@/services/classService'
import { getSemestersByAcademicYear } from '@/services/settingsService'
import {
  exportAttendanceCsv,
  exportAttendanceExcel,
  exportReportCardCsv,
  exportReportCardExcel,
  generateAttendancePdf,
  generateReportCardPdf,
  getStudentReportCardData,
  getStudentsByClass,
  type StudentReportCardData,
} from '@/services/reportService'
import type { Class, Student, Semester } from '@/types/database.types'

// ─── Helpers ─────────────────────────────────────────────────────────────────

function todayISO(): string {
  return new Date().toISOString().slice(0, 10)
}

type Tab = 'kehadiran' | 'rapor'

// ─── Shared select style ──────────────────────────────────────────────────────

const selectCls =
  'h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50'

// ─── Komponen ─────────────────────────────────────────────────────────────────

export default function ReportsPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const profile = useAuthStore((s) => s.profile)
  const activeAcademicYear = useAppStore((s) => s.activeAcademicYear)
  const { toastSuccess, toastError } = useToast()

  const initialTab: Tab = searchParams.get('tab') === 'rapor' ? 'rapor' : 'kehadiran'
  const requestedClassId = searchParams.get('classId') ?? ''
  const requestedStudentId = searchParams.get('studentId') ?? ''
  const requestedSemesterId = searchParams.get('semesterId') ?? ''

  const [activeTab, setActiveTab] = React.useState<Tab>(initialTab)

  // ── Data bersama: daftar kelas ───────────────────────────────────────────
  const [classes, setClasses] = React.useState<Class[]>([])
  const [classesLoading, setClassesLoading] = React.useState(false)

  React.useEffect(() => {
    if (!profile?.school_id) return
    setClassesLoading(true)
    getClasses(profile.school_id, activeAcademicYear?.id ?? null)
      .then((list) => {
        setClasses(list)
        if (requestedClassId && list.some((c) => c.id === requestedClassId)) {
          setRaporClassId((prev) => prev || requestedClassId)
        }
      })
      .catch((err: Error) => toastError('Gagal memuat daftar kelas', err.message))
      .finally(() => setClassesLoading(false))
  }, [profile?.school_id, activeAcademicYear?.id, toastError, requestedClassId])

  // ── Tab 1: Laporan Kehadiran ──────────────────────────────────────────────
  const [attendanceClassId, setAttendanceClassId] = React.useState('')
  const [startDate, setStartDate] = React.useState(todayISO())
  const [endDate, setEndDate] = React.useState(todayISO())
  const [attendanceLoading, setAttendanceLoading] = React.useState(false)

  async function handleAttendanceExport(format: 'excel' | 'csv' | 'pdf') {
    if (!attendanceClassId || !startDate || !endDate) return
    if (startDate > endDate) {
      toastError('Rentang tanggal tidak valid', 'Tanggal mulai tidak boleh melebihi tanggal akhir.')
      return
    }
    const diffDays =
      Math.floor(
        (new Date(endDate + 'T00:00:00').getTime() -
          new Date(startDate + 'T00:00:00').getTime()) /
          (1000 * 60 * 60 * 24)
      ) + 1
    if (diffDays > 366) {
      toastError('Rentang tanggal terlalu panjang', 'Rentang tanggal laporan kehadiran maksimal 366 hari.')
      return
    }
    setAttendanceLoading(true)
    try {
      if (format === 'excel') {
        await exportAttendanceExcel(attendanceClassId, startDate, endDate)
        toastSuccess('Laporan kehadiran (Excel) berhasil diunduh')
      } else if (format === 'csv') {
        await exportAttendanceCsv(attendanceClassId, startDate, endDate)
        toastSuccess('Laporan kehadiran (CSV) berhasil diunduh')
      } else {
        await generateAttendancePdf(attendanceClassId, startDate, endDate)
        toastSuccess('Dialog cetak dibuka', 'Gunakan dialog cetak browser untuk menyimpan PDF.')
      }
    } catch (err) {
      toastError('Gagal mengekspor laporan kehadiran', (err as Error).message)
    } finally {
      setAttendanceLoading(false)
    }
  }

  // ── Tab 2: Rapor Siswa ────────────────────────────────────────────────────
  const [raporClassId, setRaporClassId] = React.useState(requestedClassId)
  const [students, setStudents] = React.useState<Student[]>([])
  const [studentsLoading, setStudentsLoading] = React.useState(false)
  const [selectedStudentId, setSelectedStudentId] = React.useState(requestedStudentId)

  const [semesters, setSemesters] = React.useState<Semester[]>([])
  const [semestersLoading, setSemestersLoading] = React.useState(false)
  const [selectedSemesterId, setSelectedSemesterId] = React.useState(requestedSemesterId)

  const [raporLoading, setRaporLoading] = React.useState(false)
  const [previewData, setPreviewData] = React.useState<StudentReportCardData | null>(null)
  const [previewLoading, setPreviewLoading] = React.useState(false)
  const [previewError, setPreviewError] = React.useState<string | null>(null)

  const canInputGrades = profile?.role === 'Guru' || profile?.role === 'Staf_Admin'

  // Fetch siswa saat kelas rapor berubah
  React.useEffect(() => {
    if (!raporClassId) {
      setStudents([])
      setSelectedStudentId('')
      return
    }
    setStudentsLoading(true)
    getStudentsByClass(raporClassId)
      .then((list) => {
        setStudents(list)
        setSelectedStudentId((prev) => {
          if (prev && list.some((s) => s.id === prev)) return prev
          if (requestedStudentId && list.some((s) => s.id === requestedStudentId)) {
            return requestedStudentId
          }
          return list[0]?.id ?? ''
        })
      })
      .catch((err) => {
        toastError('Gagal memuat daftar siswa', (err as Error).message)
      })
      .finally(() => {
        setStudentsLoading(false)
      })
  }, [raporClassId, toastError, requestedStudentId])

  // Fetch semester saat activeAcademicYear berubah
  React.useEffect(() => {
    if (!activeAcademicYear?.id) {
      setSemesters([])
      setSelectedSemesterId('')
      return
    }
    setSemestersLoading(true)
    getSemestersByAcademicYear(activeAcademicYear.id)
      .then((list) => {
        setSemesters(list)
        setSelectedSemesterId((prev) => {
          if (prev && list.some((s) => s.id === prev)) return prev
          if (requestedSemesterId && list.some((s) => s.id === requestedSemesterId)) {
            return requestedSemesterId
          }
          return list[0]?.id ?? ''
        })
      })
      .catch((err) => {
        toastError('Gagal memuat daftar semester', (err as Error).message)
      })
      .finally(() => {
        setSemestersLoading(false)
      })
  }, [activeAcademicYear?.id, toastError, requestedSemesterId])

  // Muat pratinjau nilai Rapor Siswa dari Tab Nilai secara otomatis
  React.useEffect(() => {
    if (activeTab !== 'rapor' || !selectedStudentId || !selectedSemesterId) {
      setPreviewData(null)
      setPreviewError(null)
      return
    }
    let cancelled = false
    setPreviewLoading(true)
    setPreviewError(null)
    getStudentReportCardData(selectedStudentId, selectedSemesterId)
      .then((data) => {
        if (!cancelled) setPreviewData(data)
      })
      .catch((err: Error) => {
        if (!cancelled) {
          setPreviewData(null)
          setPreviewError(err.message)
        }
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [activeTab, selectedStudentId, selectedSemesterId])

  async function handleRaporExport(format: 'excel' | 'csv' | 'pdf') {
    if (!selectedStudentId || !selectedSemesterId) return
    setRaporLoading(true)
    try {
      if (format === 'excel') {
        await exportReportCardExcel(selectedStudentId, selectedSemesterId)
        toastSuccess('Rapor siswa (Excel) berhasil diunduh')
      } else if (format === 'csv') {
        await exportReportCardCsv(selectedStudentId, selectedSemesterId)
        toastSuccess('Rapor siswa (CSV) berhasil diunduh')
      } else {
        await generateReportCardPdf(selectedStudentId, selectedSemesterId)
        toastSuccess('Dialog cetak dibuka', 'Gunakan dialog cetak browser untuk menyimpan PDF.')
      }
    } catch (err) {
      toastError('Gagal mengekspor rapor siswa', (err as Error).message)
    } finally {
      setRaporLoading(false)
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-6 p-6">
      <PageHeader title="Laporan" description="Ekspor laporan kehadiran dan rapor siswa (CSV, Excel, atau PDF)" />

      {/* Tab navigation */}
      <div className="flex gap-1 rounded-lg border border-border bg-muted p-1 w-fit">
        {(['kehadiran', 'rapor'] as Tab[]).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            aria-pressed={activeTab === tab}
            className={`rounded-md px-4 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              activeTab === tab
                ? 'bg-background shadow-sm text-foreground'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            {tab === 'kehadiran' ? 'Laporan Kehadiran' : 'Rapor Siswa'}
          </button>
        ))}
      </div>

      {/* ── Tab 1: Laporan Kehadiran ──────────────────────────────────────── */}
      {activeTab === 'kehadiran' && (
        <div className="rounded-lg border border-border bg-card p-6 space-y-4 max-w-lg">
          <h2 className="text-base font-semibold">Laporan Kehadiran</h2>

          <div className="space-y-1.5">
            <Label htmlFor="att-kelas">Kelas</Label>
            <select
              id="att-kelas"
              value={attendanceClassId}
              onChange={(e) => setAttendanceClassId(e.target.value)}
              disabled={classesLoading || classes.length === 0}
              className={selectCls}
              aria-label="Pilih kelas laporan kehadiran"
            >
              {classesLoading ? (
                <option>Memuat…</option>
              ) : (
                <>
                  <option value="" disabled>
                    Pilih kelas…
                  </option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </>
              )}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="att-start">Dari Tanggal</Label>
            <Input
              id="att-start"
              type="date"
              value={startDate}
              max={endDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="att-end">Sampai Tanggal</Label>
            <Input
              id="att-end"
              type="date"
              value={endDate}
              min={startDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                disabled={attendanceLoading || !attendanceClassId || !startDate || !endDate}
                className="w-full"
                aria-label="Ekspor laporan kehadiran"
              >
                {attendanceLoading ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="mr-2 h-4 w-4" aria-hidden="true" />
                )}
                Ekspor Laporan
                <ChevronDown className="ml-2 h-4 w-4 opacity-80" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem
                onClick={() => void handleAttendanceExport('excel')}
                className="cursor-pointer gap-2"
              >
                <FileSpreadsheet className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                <span>Unduh Excel (.xls)</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => void handleAttendanceExport('csv')}
                className="cursor-pointer gap-2"
              >
                <FileText className="h-4 w-4 text-sky-600" aria-hidden="true" />
                <span>Unduh CSV (.csv)</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                onClick={() => void handleAttendanceExport('pdf')}
                className="cursor-pointer gap-2"
              >
                <Printer className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <span>Cetak / Unduh PDF</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}

      {/* ── Tab 2: Rapor Siswa ────────────────────────────────────────────── */}
      {activeTab === 'rapor' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-lg border border-border bg-card p-6 space-y-4 h-fit">
            <h2 className="text-base font-semibold">Rapor Siswa</h2>

            <div className="space-y-1.5">
              <Label htmlFor="rapor-kelas">Kelas</Label>
              <select
                id="rapor-kelas"
                value={raporClassId}
                onChange={(e) => setRaporClassId(e.target.value)}
                disabled={classesLoading || classes.length === 0}
                className={selectCls}
                aria-label="Pilih kelas rapor"
              >
                {classesLoading ? (
                  <option>Memuat…</option>
                ) : (
                  <>
                    <option value="" disabled>
                      Pilih kelas…
                    </option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </>
                )}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rapor-siswa">Siswa</Label>
              <select
                id="rapor-siswa"
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                disabled={studentsLoading || students.length === 0 || !raporClassId}
                className={selectCls}
                aria-label="Pilih siswa rapor"
              >
                {studentsLoading ? (
                  <option>Memuat…</option>
                ) : (
                  <>
                    <option value="" disabled>
                      {raporClassId ? 'Pilih siswa…' : 'Pilih kelas dulu'}
                    </option>
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.full_name}
                      </option>
                    ))}
                  </>
                )}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rapor-semester">Semester</Label>
              <select
                id="rapor-semester"
                value={selectedSemesterId}
                onChange={(e) => setSelectedSemesterId(e.target.value)}
                disabled={semestersLoading || semesters.length === 0}
                className={selectCls}
                aria-label="Pilih semester rapor"
              >
                {semestersLoading ? (
                  <option>Memuat…</option>
                ) : (
                  <>
                    <option value="" disabled>
                      Pilih semester…
                    </option>
                    {semesters.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </>
                )}
              </select>
            </div>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  disabled={
                    raporLoading ||
                    !selectedStudentId ||
                    !selectedSemesterId ||
                    (previewData !== null && previewData.grades.length === 0)
                  }
                  className="w-full"
                  aria-label="Ekspor rapor siswa"
                >
                  {raporLoading ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Download className="mr-2 h-4 w-4" aria-hidden="true" />
                  )}
                  Ekspor Rapor
                  <ChevronDown className="ml-2 h-4 w-4 opacity-80" aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem
                  onClick={() => void handleRaporExport('excel')}
                  className="cursor-pointer gap-2"
                >
                  <FileSpreadsheet className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                  <span>Unduh Excel (.xls)</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => void handleRaporExport('csv')}
                  className="cursor-pointer gap-2"
                >
                  <FileText className="h-4 w-4 text-sky-600" aria-hidden="true" />
                  <span>Unduh CSV (.csv)</span>
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => void handleRaporExport('pdf')}
                  className="cursor-pointer gap-2"
                >
                  <Printer className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <span>Cetak / Unduh PDF</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          {/* Pratinjau Nilai Rapor yang terhubung dengan Tab Nilai */}
          <div className="rounded-lg border border-border bg-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold">Pratinjau Nilai Rapor</h2>
              {canInputGrades && raporClassId && selectedStudentId && selectedSemesterId && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    navigate(
                      `/grades?classId=${raporClassId}&semesterId=${selectedSemesterId}&studentId=${selectedStudentId}`
                    )
                  }
                >
                  <PencilLine className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                  Input / Edit Nilai
                </Button>
              )}
            </div>

            {!selectedStudentId || !selectedSemesterId ? (
              <p className="text-sm text-muted-foreground">
                Pilih kelas, siswa, dan semester untuk melihat pratinjau nilai rapor.
              </p>
            ) : previewLoading ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground py-6">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                Memuat data nilai rapor…
              </div>
            ) : previewError ? (
              <p role="alert" className="text-sm text-destructive">
                {previewError}
              </p>
            ) : previewData ? (
              <div className="space-y-4">
                <div className="text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{previewData.studentName}</span>
                  {' · '}NIS {previewData.nis}
                  {' · '}Semester {previewData.semesterName}
                </div>

                {previewData.grades.length === 0 ? (
                  <div className="rounded-md border border-dashed border-border p-4 text-sm text-muted-foreground space-y-3">
                    <p>Belum ada data nilai untuk siswa ini pada semester yang dipilih.</p>
                    {canInputGrades && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() =>
                          navigate(
                            `/grades?classId=${raporClassId}&semesterId=${selectedSemesterId}&studentId=${selectedStudentId}`
                          )
                        }
                      >
                        <PencilLine className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                        Input Nilai di Tab Nilai
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-md border">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b bg-muted/40">
                          <th className="px-3 py-2 text-left font-medium text-muted-foreground">
                            Komponen Nilai
                          </th>
                          <th className="px-3 py-2 text-center font-medium text-muted-foreground">
                            Bobot
                          </th>
                          <th className="px-3 py-2 text-right font-medium text-muted-foreground">
                            Nilai
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {previewData.grades.map((g) => (
                          <tr key={g.component_name} className="border-b last:border-0">
                            <td className="px-3 py-2">{g.component_name}</td>
                            <td className="px-3 py-2 text-center tabular-nums">
                              {formatNumber(g.effectivePercent, 1)}%
                            </td>
                            <td className="px-3 py-2 text-right font-medium tabular-nums">
                              {formatNumber(g.score, 2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t bg-muted/20 font-semibold">
                          <td colSpan={2} className="px-3 py-2">
                            Nilai Akhir / Predikat
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">
                            {formatNumber(previewData.nilaiAkhir, 2)} ({previewData.hurufAkhir})
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}

                <div className="grid grid-cols-4 gap-2 text-center text-xs">
                  <div className="rounded bg-green-50 px-2 py-1.5 text-green-800">
                    Hadir: <strong>{previewData.attendanceSummary.hadir}</strong>
                  </div>
                  <div className="rounded bg-yellow-50 px-2 py-1.5 text-yellow-800">
                    Sakit: <strong>{previewData.attendanceSummary.sakit}</strong>
                  </div>
                  <div className="rounded bg-blue-50 px-2 py-1.5 text-blue-800">
                    Izin: <strong>{previewData.attendanceSummary.izin}</strong>
                  </div>
                  <div className="rounded bg-red-50 px-2 py-1.5 text-red-800">
                    Alfa: <strong>{previewData.attendanceSummary.alfa}</strong>
                  </div>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  )
}
