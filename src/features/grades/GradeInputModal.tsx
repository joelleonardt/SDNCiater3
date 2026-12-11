import * as React from 'react'
import { Loader2, Calculator } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatNumber, scoreToLetter } from '@/lib/utils'
import {
  calculateWeightedAverage,
  type GradeComponent,
  type GradeRow,
} from '@/services/gradeService'
import type { GradeScale } from '@/types/database.types'

export interface GradeInputModalProps {
  open: boolean
  gradeRows: GradeRow[]
  initialStudentId?: string
  components: GradeComponent[]
  gradeScales?: GradeScale[]
  saving: boolean
  onSave: (studentId: string, scores: Record<string, number>) => Promise<void>
  onClose: () => void
}

/**
 * Dialog form Input / Edit Nilai per siswa untuk menghubungkan seluruh komponen nilai
 * ke database agar langsung tersedia di Rapor Siswa.
 */
export default function GradeInputModal({
  open,
  gradeRows,
  initialStudentId,
  components,
  gradeScales = [],
  saving,
  onSave,
  onClose,
}: GradeInputModalProps) {
  const [selectedStudentId, setSelectedStudentId] = React.useState('')
  const [draftInputs, setDraftInputs] = React.useState<Record<string, string>>({})
  const [formError, setFormError] = React.useState<string | null>(null)

  const syncStudentDraft = React.useCallback(
    (studentId: string) => {
      const row = gradeRows.find((r) => r.student_id === studentId)
      const next: Record<string, string> = {}
      for (const comp of components) {
        const val = row?.grades[comp.id]
        next[comp.id] = val !== undefined ? String(val) : ''
      }
      setDraftInputs(next)
      setFormError(null)
    },
    [gradeRows, components]
  )

  React.useEffect(() => {
    if (!open) return
    const targetId = initialStudentId || gradeRows[0]?.student_id || ''
    setSelectedStudentId(targetId)
    syncStudentDraft(targetId)
  }, [open, initialStudentId, gradeRows, syncStudentDraft])

  React.useEffect(() => {
    if (!open) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape' && !saving) onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open, saving, onClose])

  React.useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : ''
    return () => {
      document.body.style.overflow = ''
    }
  }, [open])

  if (!open) return null

  const totalWeight = components.reduce((acc, c) => acc + c.weight, 0)

  const numericDraft: Record<string, number> = {}
  let hasAnyValidScore = false
  for (const comp of components) {
    const raw = (draftInputs[comp.id] ?? '').trim()
    if (raw !== '') {
      const parsed = Number(raw)
      if (!Number.isNaN(parsed) && parsed >= 0 && parsed <= 100) {
        numericDraft[comp.id] = parsed
        hasAnyValidScore = true
      }
    }
  }

  const previewFinal = hasAnyValidScore
    ? Math.round(calculateWeightedAverage(numericDraft, components) * 100) / 100
    : null
  const previewLetter =
    previewFinal !== null ? scoreToLetter(previewFinal, gradeScales) : '—'

  function handleStudentChange(nextStudentId: string) {
    setSelectedStudentId(nextStudentId)
    syncStudentDraft(nextStudentId)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setFormError(null)

    if (!selectedStudentId) {
      setFormError('Pilih siswa terlebih dahulu.')
      return
    }

    const parsedScores: Record<string, number> = {}
    for (const comp of components) {
      const raw = (draftInputs[comp.id] ?? '').trim()
      if (raw === '') continue
      const num = Number(raw)
      if (Number.isNaN(num) || num < 0 || num > 100) {
        setFormError(`Nilai "${comp.name}" harus berupa angka antara 0 dan 100.`)
        return
      }
      parsedScores[comp.id] = Math.round(num * 100) / 100
    }

    if (Object.keys(parsedScores).length === 0) {
      setFormError('Isi minimal satu nilai komponen sebelum menyimpan.')
      return
    }

    try {
      await onSave(selectedStudentId, parsedScores)
      onClose()
    } catch {
      // Toast error ditangani oleh caller
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="grade-input-modal-title"
        className="w-full max-w-lg rounded-lg border border-border bg-background shadow-xl animate-in fade-in-0 zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-border px-6 py-4">
          <h2 id="grade-input-modal-title" className="text-lg font-semibold text-foreground">
            Input Nilai Siswa
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Nilai yang disimpan otomatis terhubung dengan Rapor Siswa pada tab Laporan.
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="space-y-4 px-6 py-5 max-h-[70vh] overflow-y-auto">
            {/* Pilih siswa */}
            <div className="space-y-1.5">
              <Label htmlFor="modal-grade-student">Siswa</Label>
              <select
                id="modal-grade-student"
                value={selectedStudentId}
                onChange={(e) => handleStudentChange(e.target.value)}
                disabled={saving}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {gradeRows.map((row) => (
                  <option key={row.student_id} value={row.student_id}>
                    {row.nis ? `${row.full_name} (${row.nis})` : row.full_name}
                  </option>
                ))}
              </select>
            </div>

            {/* Input per komponen nilai */}
            <div className="space-y-3">
              {components.map((comp) => {
                const pct = totalWeight > 0 ? (comp.weight / totalWeight) * 100 : 0
                return (
                  <div key={comp.id} className="grid grid-cols-1 gap-1.5 sm:grid-cols-3 sm:items-center sm:gap-3">
                    <Label htmlFor={`modal-comp-${comp.id}`} className="sm:col-span-2">
                      <span>{comp.name}</span>
                      <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs font-normal text-muted-foreground">
                        {totalWeight === 100
                          ? `Bobot ${comp.weight}%`
                          : `Bobot ${comp.weight} (${formatNumber(pct, 1)}%)`}
                      </span>
                    </Label>
                    <Input
                      id={`modal-comp-${comp.id}`}
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      placeholder="0–100"
                      disabled={saving}
                      value={draftInputs[comp.id] ?? ''}
                      onChange={(e) => {
                        const val = e.target.value
                        setDraftInputs((prev) => ({ ...prev, [comp.id]: val }))
                        setFormError(null)
                      }}
                      aria-label={`Input nilai ${comp.name}`}
                    />
                  </div>
                )
              })}
            </div>

            {/* Pratinjau nilai akhir */}
            <div className="flex items-center justify-between rounded-md border bg-muted/30 px-4 py-3 text-sm">
              <span className="flex items-center gap-2 font-medium text-muted-foreground">
                <Calculator className="h-4 w-4 text-primary" aria-hidden="true" />
                Pratinjau Nilai Akhir
              </span>
              <span className="font-semibold tabular-nums text-foreground">
                {previewFinal !== null ? `${formatNumber(previewFinal, 2)} (${previewLetter})` : '—'}
              </span>
            </div>

            {formError && (
              <p role="alert" className="text-xs font-medium text-destructive">
                {formError}
              </p>
            )}
          </div>

          <div className="flex justify-end gap-3 border-t border-border px-6 py-4">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              Batal
            </Button>
            <Button type="submit" disabled={saving || components.length === 0} aria-busy={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              {saving ? 'Menyimpan…' : 'Simpan Nilai'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
