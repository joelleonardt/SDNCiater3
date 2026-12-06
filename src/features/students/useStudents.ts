import { useState, useEffect, useCallback, useRef } from 'react'
import {
  getStudents,
  softDeleteStudent,
  type StudentFilters,
  type StudentWithClass,
  type StudentSortField,
  type SortDirection,
} from '@/services/studentService'

interface UseStudentsState {
  data: StudentWithClass[]
  totalCount: number
  isLoading: boolean
  error: string | null
}

interface UseStudentsReturn extends UseStudentsState {
  filters: StudentFilters
  gradeLevel: number | null
  sortBy: StudentSortField
  sortDir: SortDirection
  pageIndex: number
  pageSize: number
  setSearch: (search: string) => void
  setGender: (gender: string) => void
  setGradeLevel: (grade: number | null) => void
  setSort: (field: StudentSortField, dir: SortDirection) => void
  setPageIndex: (page: number) => void
  setPageSize: (size: number) => void
  deleteStudent: (id: string) => Promise<void>
  refresh: () => void
}

/**
 * Hook untuk mengelola state daftar siswa: pencarian, filter, pagination, dan soft-delete.
 * Requirements: 6.1, 6.2, 6.3, 6.7
 */
export function useStudents(): UseStudentsReturn {
  const [data, setData] = useState<StudentWithClass[]>([])
  const [totalCount, setTotalCount] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [search, setSearchRaw] = useState('')
  const [gender, setGenderRaw] = useState('')
  const [gradeLevel, setGradeLevelRaw] = useState<number | null>(null)
  const [sortBy, setSortBy] = useState<StudentSortField>('full_name')
  const [sortDir, setSortDir] = useState<SortDirection>('asc')
  const [pageIndex, setPageIndex] = useState(0)
  const [pageSize, setPageSizeRaw] = useState(10)

  // debounce search 300ms
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const setSearch = useCallback((value: string) => {
    setSearchRaw(value)
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(() => {
      setDebouncedSearch(value)
      setPageIndex(0) // reset ke halaman pertama setiap kali search berubah
    }, 300)
  }, [])

  const setGender = useCallback((value: string) => {
    setGenderRaw(value)
    setPageIndex(0)
  }, [])

  const setGradeLevel = useCallback((grade: number | null) => {
    setGradeLevelRaw(grade)
    setPageIndex(0)
  }, [])

  const setSort = useCallback((field: StudentSortField, dir: SortDirection) => {
    setSortBy(field)
    setSortDir(dir)
    setPageIndex(0)
  }, [])

  const setPageSize = useCallback((size: number) => {
    setPageSizeRaw(size)
    setPageIndex(0)
  }, [])

  // key untuk memaksa refresh
  const [refreshKey, setRefreshKey] = useState(0)
  const refresh = useCallback(() => setRefreshKey((k) => k + 1), [])

  useEffect(() => {
    let cancelled = false
    setIsLoading(true)
    setError(null)

    const filters: StudentFilters = {
      sortBy,
      sortDir,
    }
    if (debouncedSearch) filters.search = debouncedSearch
    if (gender) filters.gender = gender
    if (gradeLevel !== null) filters.gradeLevel = gradeLevel

    getStudents(filters, pageIndex, pageSize)
      .then(({ data: rows, totalCount: total }) => {
        if (!cancelled) {
          setData(rows)
          setTotalCount(total)
        }
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message ?? 'Gagal memuat data siswa.')
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [debouncedSearch, gender, gradeLevel, sortBy, sortDir, pageIndex, pageSize, refreshKey])

  const deleteStudent = useCallback(
    async (id: string) => {
      await softDeleteStudent(id)
      refresh()
    },
    [refresh],
  )

  const filters: StudentFilters = { sortBy, sortDir }
  if (search) filters.search = search
  if (gender) filters.gender = gender
  if (gradeLevel !== null) filters.gradeLevel = gradeLevel

  return {
    data,
    totalCount,
    isLoading,
    error,
    filters,
    gradeLevel,
    sortBy,
    sortDir,
    pageIndex,
    pageSize,
    setSearch,
    setGender,
    setGradeLevel,
    setSort,
    setPageIndex,
    setPageSize,
    deleteStudent,
    refresh,
  }
}
