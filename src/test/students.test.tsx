import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import StudentsPage from '@/features/students/StudentsPage'
import StudentDetailPage from '@/features/students/StudentDetailPage'
import { useAuthStore } from '@/stores/authStore'
import * as studentService from '@/services/studentService'
import * as classService from '@/services/classService'
import * as noteService from '@/services/noteService'

vi.mock('@/services/studentService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/studentService')>()
  return {
    ...actual,
    getStudents: vi.fn(),
    getStudentById: vi.fn(),
    getStudentClasses: vi.fn(),
    getStudentAttendanceSummary: vi.fn(),
    updateStudent: vi.fn(),
    softDeleteStudent: vi.fn(),
    createStudent: vi.fn(),
  }
})

vi.mock('@/services/classService', () => ({
  getClasses: vi.fn(),
}))

vi.mock('@/services/noteService', () => ({
  getNotesByStudent: vi.fn(),
  createNote: vi.fn(),
  deleteNote: vi.fn(),
}))

const sampleStudent = {
  id: 'stu-1',
  school_id: 'school-1',
  nis: '20260001',
  full_name: 'Aditya Pratama Putra',
  gender: 'Laki-laki' as const,
  date_of_birth: '2019-02-14',
  parent_name: 'Bapak Hendra Pratama',
  parent_contact: '081210000001',
  is_deleted: false,
  created_at: '2026-07-01T00:00:00Z',
  class_id: 'class-1',
  class_name: '1A',
}

const sampleClasses = [
  {
    id: 'class-1',
    school_id: 'school-1',
    academic_year_id: 'ay-1',
    name: '1A',
    grade_level: 1,
    homeroom_teacher_id: null,
    created_at: '2026-07-01T00:00:00Z',
  },
]

describe('StudentsPage sorting & StudentDetailPage inline edit', () => {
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

    vi.mocked(classService.getClasses).mockResolvedValue(sampleClasses)
    vi.mocked(studentService.getStudents).mockResolvedValue({
      data: [sampleStudent],
      totalCount: 1,
    })
    vi.mocked(studentService.getStudentById).mockResolvedValue(sampleStudent)
    vi.mocked(studentService.getStudentClasses).mockResolvedValue(sampleClasses)
    vi.mocked(studentService.getStudentAttendanceSummary).mockResolvedValue({
      hadir: 10,
      sakit: 1,
      izin: 0,
      alfa: 0,
    })
    vi.mocked(studentService.updateStudent).mockResolvedValue({
      ...sampleStudent,
      full_name: 'Aditya Pratama Diperbarui',
    })
    vi.mocked(noteService.getNotesByStudent).mockResolvedValue([])
  })

  it('provides filter dropdowns on Jenis Kelamin and Kelas headers only, without toolbar gender select or NIS/Nama/Tanggal Lahir dropdowns', async () => {
    render(
      <MemoryRouter>
        <StudentsPage />
      </MemoryRouter>
    )

    const genderTrigger = await screen.findByRole('button', { name: /Filter berdasarkan Jenis Kelamin/i })
    const classTrigger = screen.getByRole('button', { name: /Filter berdasarkan Kelas/i })

    expect(genderTrigger).toBeInTheDocument()
    expect(classTrigger).toBeInTheDocument()

    // Dropdown Jenis Kelamin di samping search & dropdown header NIS/Nama/Tanggal Lahir tidak boleh ada
    expect(screen.queryByLabelText(/Filter berdasarkan jenis kelamin$/i)).toBe(genderTrigger)
    expect(screen.queryByRole('button', { name: /Urutkan berdasarkan NIS/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Urutkan berdasarkan Nama Lengkap/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Urutkan berdasarkan Tanggal Lahir/i })).not.toBeInTheDocument()

    // Buka dropdown di kolom Kelas: harus menampilkan Semua Kelas dan Kelas 1..6
    fireEvent.pointerDown(classTrigger, { button: 0, ctrlKey: false })
    expect(await screen.findByText('Semua Kelas')).toBeInTheDocument()
    expect(screen.getByText('Kelas 1')).toBeInTheDocument()
    expect(screen.getByText('Kelas 2')).toBeInTheDocument()
    expect(screen.getByText('Kelas 3')).toBeInTheDocument()
    expect(screen.getByText('Kelas 4')).toBeInTheDocument()
    expect(screen.getByText('Kelas 5')).toBeInTheDocument()
    expect(screen.getByText('Kelas 6')).toBeInTheDocument()

    fireEvent.click(screen.getByText('Kelas 3'))

    await waitFor(() => {
      expect(studentService.getStudents).toHaveBeenLastCalledWith(
        expect.objectContaining({ gradeLevel: 3 }),
        0,
        10
      )
    })

    // Buka dropdown di kolom Jenis Kelamin: Semua, Laki-laki, Perempuan
    fireEvent.pointerDown(genderTrigger, { button: 0, ctrlKey: false })
    expect(await screen.findByText('Semua')).toBeInTheDocument()
    const perempuanItems = await screen.findAllByText('Perempuan')
    fireEvent.click(perempuanItems[perempuanItems.length - 1])

    await waitFor(() => {
      expect(studentService.getStudents).toHaveBeenLastCalledWith(
        expect.objectContaining({ gender: 'Perempuan' }),
        0,
        10
      )
    })
  })

  it('renders an inline edit form without a popup dialog on StudentDetailPage', async () => {
    render(
      <MemoryRouter initialEntries={['/students/stu-1?edit=1']}>
        <Routes>
          <Route path="/students/:id" element={<StudentDetailPage />} />
        </Routes>
      </MemoryRouter>
    )

    expect(await screen.findByText('Edit Data Siswa')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    const nameInput = screen.getByLabelText(/Nama Lengkap/i)
    fireEvent.change(nameInput, { target: { value: 'Aditya Pratama Diperbarui' } })

    fireEvent.click(screen.getByRole('button', { name: /Simpan Perubahan/i }))

    await waitFor(() => {
      expect(studentService.updateStudent).toHaveBeenCalledWith(
        'stu-1',
        expect.objectContaining({ full_name: 'Aditya Pratama Diperbarui' }),
        'class-1',
        null
      )
    })
  })
})
