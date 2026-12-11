import * as React from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Plus, FileText, Download, FileSpreadsheet, ChevronDown } from 'lucide-react'
import { useAuthStore } from '@/stores/authStore'
import { useAppStore } from '@/stores/appStore'
import { useToast } from '@/components/ui/Toast/useToast'
import { getClasses } from '@/services/classService'
import { formatNumber, getErrorMessage, scoreToLetter } from '@/lib/utils'
import { exportToCsv, exportToExcel, sanitizeFilename, type ExportCell } from '@/lib/dataExport'
import { calculateWeightedAverage } from '@/services/gradeService'
import { getSemestersByAcademicYear, getGradeScales } from '@/services/settingsService'
import { useGrades } from './useGrades'
import PageHeader from '@/components/ui/PageHeader'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Label } from '@/components/ui/label'
import GradeComponentsConfig from './GradeComponentsConfig'
import GradeInputTable from './GradeInputTable'
import GradeInputModal from './GradeInputModal'
import type { Class, Semester, GradeScale } from '@/types/database.types'

/**
 * Halaman pengelolaan nilai: pilih kelas + semester,
 * lalu konfigurasi komponen nilai dan input nilai siswa (terhubung ke Rapor Siswa).
 * Requirements: 10.1–10.9
 */
export default function GradesPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const profile = useAuthStore((s) => s.profile)
  const activeAcademicYear = useAppStore((s) => s.activeAcademicYear)
  const { toastSuccess, toastError } = useToast()

  // ── Pilihan kelas & semester ───────────────────────────────────────────────
  const [classes, setClasses] = React.useState<Class[]>([])
  const [semesters, setSemesters] = React.useState<Semester[]>([])
  const [gradeScales, setGradeScales] = React.useState<GradeScale[]>([])
  const [classId, setClassId] = React.useState(() => searchParams.get('classId') ?? '')
  const [semesterId, setSemesterId] = React.useState(() => searchParams.get('semesterId') ?? '')

  // Modal Input Nilai per siswa
  const [inputModalOpen, setInputModalOpen] = React.useState(false)
  const [modalStudentId, setModalStudentId] = React.useState<string | undefined>(undefined)

  // Muat kelas & skala nilai saat sekolah / tahun ajaran aktif berubah
  React.useEffect(() => {
    if (!profile?.school_id) return
    getGradeScales(profile.school_id)
      .then(setGradeScales)
      .catch(() => {})
  }, [profile?.school_id])

  React.useEffect(() => {
    if (!profile?.school_id || !activeAcademicYear?.id) {
      setClasses([])
      return
    }
    getClasses(profile.school_id, activeAcademicYear.id)
      .then((list) => {
        setClasses(list)
        if (list.length > 0 && !classId) {
          setClassId(list[0].id)
        }
      })
      .catch((err) => toastError('Gagal memuat daftar kelas', getErrorMessage(err, 'Terjadi kesalahan.')))
  }, [profile?.school_id, activeAcademicYear?.id, toastError]) // eslint-disable-line react-hooks/exhaustive-deps

  // Muat semester saat tahun ajaran aktif berubah
  React.useEffect(() => {
    if (!activeAcademicYear?.id) {
      setSemesters([])
      setSemesterId('')
      return
    }
    getSemestersByAcademicYear(activeAcademicYear.id)
      .then((list) => {
        setSemesters(list)
        if (list.length > 0 && !semesterId) setSemesterId(list[0].id)
      })
      .catch((err) => toastError('Gagal memuat daftar semester', getErrorMessage(err, 'Terjadi kesalahan.')))
  }, [activeAcademicYear?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Data nilai ────────────────────────────────────────────────────────────
  const {
    components,
    gradeRows,
    loading,
    saving,
    saveComponents,
    updateScore,
    saveStudentGrades,
    saveAllGrades,
  } = useGrades(classId, semesterId)

  // Staf_Admin & Guru dapat mengelola komponen nilai dan menginput nilai siswa
  const canEditComponents = profile?.role === 'Staf_Admin' || profile?.role === 'Guru'
  const canInputGrades = profile?.role === 'Guru' || profile?.role === 'Staf_Admin'

  // Jika dibuka dengan ?studentId=... (misal dari Tab Laporan), langsung buka modal input siswa tersebut
  React.useEffect(() => {
    const requestedStudentId = searchParams.get('studentId')
    if (!requestedStudentId || !canInputGrades || loading) return
    if (components.length > 0 && gradeRows.some((r) => r.student_id === requestedStudentId)) {
      setModalStudentId(requestedStudentId)
      setInputModalOpen(true)
      const next = new URLSearchParams(searchParams)
      next.delete('studentId')
      setSearchParams(next, { replace: true })
    }
  }, [searchParams, setSearchParams, canInputGrades, loading, components.length, gradeRows])

  function handleOpenInputModal(studentId?: string) {
    setModalStudentId(studentId)
    setInputModalOpen(true)
  }

  function handleOpenReport(studentId?: string) {
    const params = new URLSearchParams({
      tab: 'rapor',
      classId,
      semesterId,
    })
    if (studentId) params.set('studentId', studentId)
    navigate(`/reports?${params.toString()}`)
  }

  const totalWeight = components.reduce((acc, c) => acc + c.weight, 0)
  const canOpenInputModal =
    canInputGrades &&
    Boolean(classId && semesterId) &&
    components.length > 0 &&
    totalWeight > 0 &&
    gradeRows.length > 0
  const canExportGrades = Boolean(classId && semesterId) && components.length > 0 && gradeRows.length > 0

  function handleExportGrades(format: 'excel' | 'csv') {
    if (!canExportGrades) return
    const selectedClassName = classes.find((c) => c.id === classId)?.name ?? 'Kelas'
    const selectedSemesterName = semesters.find((s) => s.id === semesterId)?.name ?? 'Semester'
    const headers = [
      'No',
      'NIS',
      'Nama Siswa',
      ...components.map((c) => {
        const pct = totalWeight > 0 ? (c.weight / totalWeight) * 100 : 0
        return `${c.name} (${formatNumber(pct, 1)}%)`
      }),
      'Nilai Akhir',
      'Predikat',
    ]

    const rows: ExportCell[][] = gradeRows.map((row, idx) => {
      const hasAny = Object.keys(row.grades).length > 0
      const finalScore = hasAny
        ? Math.round(calculateWeightedAverage(row.grades, components) * 100) / 100
        : null
      const letter = finalScore !== null ? scoreToLetter(finalScore, gradeScales) : '—'
      return [
        idx + 1,
        row.nis ?? '',
        row.full_name,
        ...components.map((c) => row.grades[c.id] ?? ''),
        finalScore ?? '',
        letter,
      ]
    })

    const filename = sanitizeFilename(`daftar-nilai-${selectedClassName}-semester-${selectedSemesterName}`)
    if (format === 'excel') {
      exportToExcel(filename, 'Daftar Nilai', headers, rows, {
        title: `Daftar Nilai Siswa — Kelas ${selectedClassName}`,
        subtitle: `Tahun Ajaran ${activeAcademicYear?.name ?? '—'} | Semester ${selectedSemesterName}`,
      })
      toastSuccess('Daftar nilai (Excel) berhasil diunduh')
    } else {
      exportToCsv(filename, headers, rows, [
        ['Kelas', selectedClassName],
        ['Tahun Ajaran', activeAcademicYear?.name ?? '—'],
        ['Semester', selectedSemesterName],
      ])
      toastSuccess('Daftar nilai (CSV) berhasil diunduh')
    }
  }

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-6 p-6">
      <PageHeader
        title="Nilai"
        description={
          activeAcademicYear
            ? `Tahun ajaran: ${activeAcademicYear.name}`
            : 'Pilih tahun ajaran aktif di pengaturan'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {classId && semesterId && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!canExportGrades}
                    aria-label="Ekspor daftar nilai"
                  >
                    <Download className="mr-1.5 h-4 w-4" aria-hidden="true" />
                    Ekspor Nilai
                    <ChevronDown className="ml-1.5 h-4 w-4 opacity-80" aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuItem
                    onClick={() => handleExportGrades('excel')}
                    className="cursor-pointer gap-2"
                  >
                    <FileSpreadsheet className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                    <span>Unduh Excel (.xls)</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => handleExportGrades('csv')}
                    className="cursor-pointer gap-2"
                  >
                    <FileText className="h-4 w-4 text-sky-600" aria-hidden="true" />
                    <span>Unduh CSV (.csv)</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {classId && semesterId && (
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenReport()}
              >
                <FileText className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Buka Rapor Siswa
              </Button>
            )}
            {canInputGrades && classId && semesterId && (
              <Button
                type="button"
                disabled={!canOpenInputModal}
                onClick={() => handleOpenInputModal()}
              >
                <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Input Nilai
              </Button>
            )}
          </div>
        }
      />

      {/* Filter kelas + semester */}
      <div className="flex flex-wrap gap-4">
        <div className="flex flex-col gap-1.5 min-w-[200px]">
          <Label htmlFor="select-kelas">Kelas</Label>
          <select
            id="select-kelas"
            className="h-9 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            value={classId}
            onChange={(e) => setClassId(e.target.value)}
            aria-label="Pilih kelas"
          >
            <option value="">— Pilih Kelas —</option>
            {classes.map((cls) => (
              <option key={cls.id} value={cls.id}>
                {cls.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5 min-w-[180px]">
          <Label htmlFor="select-semester">Semester</Label>
          <select
            id="select-semester"
            className="h-9 rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            value={semesterId}
            onChange={(e) => setSemesterId(e.target.value)}
            aria-label="Pilih semester"
          >
            <option value="">— Pilih Semester —</option>
            {semesters.map((sem) => (
              <option key={sem.id} value={sem.id}>
                Semester {sem.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Konten hanya tampil setelah kelas + semester dipilih */}
      {classId && semesterId ? (
        <div className="space-y-6">
          {/* 1. Konfigurasi komponen nilai */}
          <GradeComponentsConfig
            classId={classId}
            semesterId={semesterId}
            components={components}
            saving={saving}
            readOnly={!canEditComponents}
            onSave={saveComponents}
          />

          {/* 2. Tabel input nilai */}
          <section className="space-y-3">
            <h2 className="text-base font-semibold">Input Nilai Siswa</h2>
            <GradeInputTable
              components={components}
              gradeRows={gradeRows}
              gradeScales={gradeScales}
              loading={loading}
              saving={saving}
              readOnly={!canInputGrades}
              onUpdateScore={updateScore}
              onSave={saveAllGrades}
              onOpenStudentInput={handleOpenInputModal}
              onOpenStudentReport={handleOpenReport}
            />
          </section>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          Pilih kelas dan semester untuk mulai mengelola nilai.
        </p>
      )}

      {/* Modal Input / Edit Nilai per siswa */}
      <GradeInputModal
        open={inputModalOpen}
        gradeRows={gradeRows}
        initialStudentId={modalStudentId}
        components={components}
        gradeScales={gradeScales}
        saving={saving}
        onSave={saveStudentGrades}
        onClose={() => {
          setInputModalOpen(false)
          setModalStudentId(undefined)
        }}
      />
    </div>
  )
}
