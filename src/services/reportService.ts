/**
 * reportService.ts — generate laporan PDF untuk kehadiran dan rapor siswa.
 * Requirements: 11.1–11.7
 */

import { getAttendanceRecap } from './attendanceService'
import { getStudentAttendanceSummary, type StudentAttendanceSummary } from './studentService'
import { getGradeScales } from './settingsService'
import { supabase } from './supabase'
import { escapeHtml, printHTML } from '@/lib/pdfGenerator'
import { exportToCsv, exportToExcel, sanitizeFilename, type ExportCell } from '@/lib/dataExport'
import { formatReportDate, formatNumber, scoreToLetter } from '@/lib/utils'
import type { Student } from '@/types/database.types'

const PDF_TIMEOUT_MS = 10_000

async function withTimeout<T>(promise: Promise<T>, timeoutMs = PDF_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(
        new Error(
          'Pembuatan PDF melampaui batas waktu 10 detik. Silakan coba lagi atau persempit rentang data.'
        )
      )
    }, timeoutMs)
  })
  try {
    return await Promise.race([promise, timeoutPromise])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/**
 * Ambil daftar siswa aktif di sebuah kelas untuk kebutuhan halaman Laporan (Req 16.3).
 */
export async function getStudentsByClass(classId: string): Promise<Student[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any)
    .from('class_students')
    .select('students(*)')
    .eq('class_id', classId)

  if (error) throw new Error(error.message)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return ((data ?? []) as any[])
    .map((row) => row.students as Student | null)
    .filter((s): s is Student => Boolean(s && !s.is_deleted))
}

// ─── Laporan Kehadiran ────────────────────────────────────────────────────────

async function getAttendanceReportData(
  classId: string,
  startDate: string,
  endDate: string
) {
  const [recap, classRes] = await withTimeout(
    Promise.all([
      getAttendanceRecap(classId, startDate, endDate),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (supabase as any)
        .from('classes')
        .select('name, schools(name)')
        .eq('id', classId)
        .maybeSingle(),
    ])
  )

  if (recap.length === 0) {
    throw new Error('Tidak ada data kehadiran untuk kelas dan rentang tanggal yang dipilih.')
  }

  return {
    recap,
    className: (classRes.data?.name ?? '—') as string,
    schoolName: (classRes.data?.schools?.name ?? 'Sekolah') as string,
  }
}

function buildAttendanceExportRows(
  recap: Awaited<ReturnType<typeof getAttendanceRecap>>
): ExportCell[][] {
  return recap.map((r, i) => [
    i + 1,
    r.full_name,
    r.hadir,
    r.sakit,
    r.izin,
    r.alfa ?? r.alpa ?? 0,
    r.total,
    Number(r.persentase_hadir.toFixed(1)),
  ])
}

/**
 * Unduh laporan kehadiran kelas dalam format CSV (.csv).
 */
export async function exportAttendanceCsv(
  classId: string,
  startDate: string,
  endDate: string
): Promise<void> {
  const { recap, className, schoolName } = await getAttendanceReportData(classId, startDate, endDate)
  const headers = ['No', 'Nama Siswa', 'Hadir', 'Sakit', 'Izin', 'Alfa', 'Total', '% Hadir']
  const rows = buildAttendanceExportRows(recap)
  const metadata: ExportCell[][] = [
    ['Sekolah', schoolName],
    ['Laporan', 'Laporan Kehadiran Siswa'],
    ['Kelas', className],
    ['Periode', `${formatReportDate(startDate)} s/d ${formatReportDate(endDate)}`],
  ]
  const filename = sanitizeFilename(`laporan-kehadiran-${className}-${startDate}_${endDate}`)
  exportToCsv(filename, headers, rows, metadata)
}

/**
 * Unduh laporan kehadiran kelas dalam format Excel (.xls).
 */
export async function exportAttendanceExcel(
  classId: string,
  startDate: string,
  endDate: string
): Promise<void> {
  const { recap, className, schoolName } = await getAttendanceReportData(classId, startDate, endDate)
  const headers = ['No', 'Nama Siswa', 'Hadir', 'Sakit', 'Izin', 'Alfa', 'Total', '% Hadir']
  const rows = buildAttendanceExportRows(recap)
  const filename = sanitizeFilename(`laporan-kehadiran-${className}-${startDate}_${endDate}`)
  exportToExcel(filename, 'Laporan Kehadiran', headers, rows, {
    title: `${schoolName} — Laporan Kehadiran Siswa`,
    subtitle: `Kelas: ${className} | Periode: ${formatReportDate(startDate)} s/d ${formatReportDate(endDate)}`,
  })
}

/**
 * Generate laporan kehadiran kelas dalam rentang tanggal sebagai PDF cetak.
 * Requirements: 11.1, 11.3, 11.4, 11.5, 11.6, 11.7
 */
export async function generateAttendancePdf(
  classId: string,
  startDate: string,
  endDate: string
): Promise<void> {
  const { recap, className: rawClassName, schoolName: rawSchoolName } =
    await getAttendanceReportData(classId, startDate, endDate)

  const className = escapeHtml(rawClassName)
  const schoolName = escapeHtml(rawSchoolName)

  const rows = recap
    .map(
      (r, i) => `
      <tr>
        <td style="text-align:center">${formatNumber(i + 1)}</td>
        <td>${escapeHtml(r.full_name)}</td>
        <td style="text-align:center">${formatNumber(r.hadir)}</td>
        <td style="text-align:center">${formatNumber(r.sakit)}</td>
        <td style="text-align:center">${formatNumber(r.izin)}</td>
        <td style="text-align:center">${formatNumber(r.alfa ?? r.alpa)}</td>
        <td style="text-align:center">${formatNumber(r.total)}</td>
        <td style="text-align:center">${formatNumber(r.persentase_hadir, 1)}%</td>
      </tr>`
    )
    .join('')

  const html = `
    <h1>${schoolName} — Laporan Kehadiran Siswa</h1>
    <p class="meta">Kelas: ${className} | Periode: ${escapeHtml(formatReportDate(startDate))} s/d ${escapeHtml(formatReportDate(endDate))}</p>
    <table>
      <thead>
        <tr>
          <th style="width:30px">No</th>
          <th>Nama Siswa</th>
          <th style="width:50px">Hadir</th>
          <th style="width:50px">Sakit</th>
          <th style="width:50px">Izin</th>
          <th style="width:50px">Alfa</th>
          <th style="width:50px">Total</th>
          <th style="width:70px">% Hadir</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    <p class="meta" style="margin-top:16px">Jumlah siswa: ${formatNumber(recap.length)} | Dicetak pada: ${formatReportDate(new Date())}</p>
  `

  printHTML(html, 'Laporan Kehadiran')
}

// ─── Rapor Siswa ──────────────────────────────────────────────────────────────

export interface ReportGradeItem {
  component_name: string
  weight: number
  effectivePercent: number
  score: number
}

export interface StudentReportCardData {
  studentName: string
  nis: string
  schoolName: string
  schoolAddress: string
  principalName: string
  className: string
  homeroomTeacher: string
  semesterName: string
  academicYearName: string
  grades: ReportGradeItem[]
  nilaiAkhir: number
  hurufAkhir: string
  attendanceSummary: StudentAttendanceSummary
}

/**
 * Ambil data lengkap Rapor Siswa (identitas, nilai tertimbang dari tab Nilai, dan kehadiran).
 * Mengembalikan `grades: []` jika nilai belum diinput agar UI Laporan bisa menampilkan pratinjau/status.
 */
export async function getStudentReportCardData(
  studentId: string,
  semesterId: string
): Promise<StudentReportCardData> {
  const [studentRes, gradeRes, semesterRes, attendanceSummary] = await withTimeout(
    Promise.all([
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (supabase as any)
        .from('students')
        .select('full_name, nis, school_id, schools(name, address, principal_name), class_students(classes(name, profiles(full_name)))')
        .eq('id', studentId)
        .single(),
      supabase
        .from('grades')
        .select('score, grade_components(name, weight, semester_id)')
        .eq('student_id', studentId),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (supabase as any)
        .from('semesters')
        .select('name, academic_years(name)')
        .eq('id', semesterId)
        .maybeSingle(),
      getStudentAttendanceSummary(studentId),
    ])
  )

  if (studentRes.error) throw new Error(studentRes.error.message)
  if (gradeRes.error) throw new Error(gradeRes.error.message)

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const student = studentRes.data as any

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rawGrades = ((gradeRes.data ?? []) as any[])
    .filter((g) => g.grade_components && g.grade_components.semester_id === semesterId)
    .map((g) => ({
      component_name: g.grade_components.name as string,
      weight: g.grade_components.weight as number,
      score: Number(g.score),
    }))
    .sort((a, b) => a.component_name.localeCompare(b.component_name, 'id'))

  const totalWeight = rawGrades.reduce((s, g) => s + g.weight, 0)
  const grades: ReportGradeItem[] = rawGrades.map((g) => ({
    ...g,
    effectivePercent: totalWeight > 0 ? Math.round((g.weight / totalWeight) * 1000) / 10 : 0,
  }))

  const gradeScales = student.school_id
    ? await withTimeout(getGradeScales(student.school_id))
    : []

  const nilaiAkhir =
    totalWeight > 0
      ? Math.round((grades.reduce((s, g) => s + g.score * g.weight, 0) / totalWeight) * 100) / 100
      : 0
  const hurufAkhir = grades.length > 0 ? scoreToLetter(nilaiAkhir, gradeScales) : '—'

  const firstEnrollment = Array.isArray(student.class_students) ? student.class_students[0] : null

  return {
    studentName: student.full_name ?? '—',
    nis: student.nis ?? '—',
    schoolName: student.schools?.name ?? 'Sekolah',
    schoolAddress: student.schools?.address ?? '',
    principalName: student.schools?.principal_name ?? 'Kepala Sekolah',
    className: firstEnrollment?.classes?.name ?? '—',
    homeroomTeacher: firstEnrollment?.classes?.profiles?.full_name ?? 'Wali Kelas',
    semesterName: semesterRes.data?.name ?? '—',
    academicYearName: semesterRes.data?.academic_years?.name ?? '—',
    grades,
    nilaiAkhir,
    hurufAkhir,
    attendanceSummary,
  }
}

/**
 * Generate rapor siswa untuk semester tertentu sebagai PDF cetak.
 * Requirements: 11.2, 11.3, 11.4, 11.5, 11.6, 11.7
 */
export async function generateReportCardPdf(
  studentId: string,
  semesterId: string
): Promise<void> {
  const data = await getStudentReportCardData(studentId, semesterId)

  if (data.grades.length === 0) {
    throw new Error('Belum ada data nilai untuk siswa pada semester yang dipilih.')
  }

  const rows = data.grades
    .map(
      (g, i) => `
      <tr>
        <td style="text-align:center">${formatNumber(i + 1)}</td>
        <td>${escapeHtml(g.component_name)}</td>
        <td style="text-align:center">${formatNumber(g.effectivePercent, 1)}%</td>
        <td style="text-align:center">${formatNumber(g.score, 2)}</td>
      </tr>`
    )
    .join('')

  const html = `
    <h1>${escapeHtml(data.schoolName)} — Rapor Siswa</h1>
    ${data.schoolAddress ? `<p class="meta">${escapeHtml(data.schoolAddress)}</p>` : ''}
    <p><strong>Nama:</strong> ${escapeHtml(data.studentName)} &nbsp;|&nbsp; <strong>NIS:</strong> ${escapeHtml(data.nis)}</p>
    <p><strong>Kelas:</strong> ${escapeHtml(data.className)} &nbsp;|&nbsp; <strong>Tahun Ajaran:</strong> ${escapeHtml(data.academicYearName)} — Semester ${escapeHtml(data.semesterName)}</p>
    <table>
      <thead>
        <tr>
          <th style="width:30px">No</th>
          <th>Komponen Nilai</th>
          <th style="width:70px">Bobot</th>
          <th style="width:80px">Nilai</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
      <tfoot>
        <tr>
          <td colspan="3" style="text-align:right; font-weight:bold">Nilai Akhir / Predikat</td>
          <td style="text-align:center; font-weight:bold">${formatNumber(data.nilaiAkhir, 2)} (${escapeHtml(data.hurufAkhir)})</td>
        </tr>
      </tfoot>
    </table>

    <h2 style="font-size:13pt; margin-top:20px; margin-bottom:8px">Ringkasan Kehadiran</h2>
    <table style="width:320px">
      <tbody>
        <tr><td>Hadir</td><td style="text-align:center; width:80px">${formatNumber(data.attendanceSummary.hadir)} hari</td></tr>
        <tr><td>Sakit</td><td style="text-align:center">${formatNumber(data.attendanceSummary.sakit)} hari</td></tr>
        <tr><td>Izin</td><td style="text-align:center">${formatNumber(data.attendanceSummary.izin)} hari</td></tr>
        <tr><td>Alfa</td><td style="text-align:center">${formatNumber(data.attendanceSummary.alfa)} hari</td></tr>
      </tbody>
    </table>

    <p class="meta" style="margin-top:16px">Tanggal Cetak: ${formatReportDate(new Date())}</p>
    <table style="margin-top:24px; border:none">
      <tbody>
        <tr>
          <td style="border:none; text-align:center; width:33%">Orang Tua / Wali<br/><br/><br/><br/>(___________________)</td>
          <td style="border:none; text-align:center; width:33%">Wali Kelas<br/><br/><br/><br/>(${escapeHtml(data.homeroomTeacher)})</td>
          <td style="border:none; text-align:center; width:33%">Kepala Sekolah<br/><br/><br/><br/>(${escapeHtml(data.principalName)})</td>
        </tr>
      </tbody>
    </table>
  `

  printHTML(html, 'Rapor Siswa')
}

function buildReportCardExportPayload(data: StudentReportCardData) {
  const headers = ['No', 'Komponen Nilai', 'Bobot (%)', 'Nilai']
  const rows: ExportCell[][] = [
    ...data.grades.map((g, idx) => [
      idx + 1,
      g.component_name,
      g.effectivePercent,
      Number(g.score.toFixed(2)),
    ]),
    ['', 'Nilai Akhir / Predikat', '', `${formatNumber(data.nilaiAkhir, 2)} (${data.hurufAkhir})`],
    ['', '', '', ''],
    ['Ringkasan Kehadiran', 'Jumlah Hari', '', ''],
    ['Hadir', data.attendanceSummary.hadir, '', ''],
    ['Sakit', data.attendanceSummary.sakit, '', ''],
    ['Izin', data.attendanceSummary.izin, '', ''],
    ['Alfa', data.attendanceSummary.alfa, '', ''],
  ]
  const metadata: ExportCell[][] = [
    ['Sekolah', data.schoolName],
    ['Nama Siswa', data.studentName],
    ['NIS', data.nis],
    ['Kelas', data.className],
    ['Tahun Ajaran', data.academicYearName],
    ['Semester', data.semesterName],
  ]
  const filename = sanitizeFilename(`rapor-${data.studentName}-semester-${data.semesterName}`)
  return { headers, rows, metadata, filename }
}

/**
 * Unduh Rapor Siswa dalam format CSV (.csv).
 */
export async function exportReportCardCsv(
  studentId: string,
  semesterId: string
): Promise<void> {
  const data = await getStudentReportCardData(studentId, semesterId)
  if (data.grades.length === 0) {
    throw new Error('Belum ada data nilai untuk siswa pada semester yang dipilih.')
  }
  const { headers, rows, metadata, filename } = buildReportCardExportPayload(data)
  exportToCsv(filename, headers, rows, metadata)
}

/**
 * Unduh Rapor Siswa dalam format Excel (.xls).
 */
export async function exportReportCardExcel(
  studentId: string,
  semesterId: string
): Promise<void> {
  const data = await getStudentReportCardData(studentId, semesterId)
  if (data.grades.length === 0) {
    throw new Error('Belum ada data nilai untuk siswa pada semester yang dipilih.')
  }
  const { headers, rows, metadata, filename } = buildReportCardExportPayload(data)
  exportToExcel(filename, 'Rapor Siswa', headers, rows, {
    title: `${data.schoolName} — Rapor Siswa`,
    subtitle: `${data.studentName} (NIS: ${data.nis}) | Kelas ${data.className} | ${data.academicYearName} Semester ${data.semesterName}`,
    metadataRows: metadata,
  })
}
