import { useEffect } from 'react'
import { useForm, useFieldArray } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Trash2, Plus, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatNumber } from '@/lib/utils'
import { DEFAULT_GRADE_COMPONENTS, type GradeComponent } from '@/services/gradeService'

// ─── Props ────────────────────────────────────────────────────────────────────

interface Props {
  classId: string
  semesterId: string
  components: GradeComponent[]
  saving: boolean
  readOnly?: boolean
  onSave: (components: { name: string; weight: number }[]) => void
}

// ─── Form types ───────────────────────────────────────────────────────────────

const componentSchema = z.object({
  components: z
    .array(
      z.object({
        name: z.string().trim().min(1, 'Nama komponen wajib diisi').max(100, 'Maksimal 100 karakter'),
        weight: z
          .number({
            error: (iss) => (iss.code === 'invalid_type' ? 'Bobot wajib diisi' : undefined),
          })
          .int('Bobot harus bilangan bulat')
          .min(1, 'Minimal 1')
          .max(100, 'Maksimal 100'),
      }),
    )
    .superRefine((items, ctx) => {
      const seen = new Map<string, number>()
      items.forEach((item, index) => {
        const key = item.name.trim().toLowerCase()
        if (!key) return
        if (seen.has(key)) {
          ctx.addIssue({
            code: 'custom',
            path: [index, 'name'],
            message: 'Nama komponen tidak boleh duplikat',
          })
        } else {
          seen.set(key, index)
        }
      })
    }),
})

type FormValues = z.infer<typeof componentSchema>

/**
 * Konfigurasi komponen nilai dengan bobot relatif:
 * guru dapat mengatur bobot relatif per komponen (mis. 1:1:1 atau 20:30:50)
 * dan porsi (%) dinormalisasi otomatis ke 100%.
 */
export default function GradeComponentsConfig({
  components,
  saving,
  readOnly = false,
  onSave,
}: Props) {
  const { register, control, handleSubmit, watch, reset, formState: { errors } } = useForm<FormValues>({
    resolver: zodResolver(componentSchema),
    defaultValues: { components: [] },
  })

  const { fields, append, remove } = useFieldArray({ control, name: 'components' })

  // Sync form saat prop components berubah (setelah save atau load)
  useEffect(() => {
    reset({
      components: components.map((c) => ({ name: c.name, weight: c.weight })),
    })
  }, [components, reset])

  const watched = watch('components')
  const totalWeight = watched.reduce((acc, c) => acc + (Math.max(0, Number(c.weight) || 0)), 0)
  const weightOk = fields.length > 0 && totalWeight > 0

  function onSubmit(values: FormValues) {
    onSave(values.components.map((c) => ({ name: c.name.trim(), weight: Number(c.weight) })))
  }

  return (
    <section className="rounded-lg border p-4 space-y-4">
      <div>
        <h2 className="text-base font-semibold">Komponen Nilai</h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Atur bobot secara relatif (misalnya 1, 1, 1 untuk porsi setara 33,3%, atau 2, 3, 5 untuk 20%, 30%, 50%). Sistem otomatis menormalisasi ke 100%.
        </p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
        {/* Header */}
        {fields.length > 0 && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground px-1">
            <span className="flex-1">Nama Komponen</span>
            <span className="w-28 text-center">Bobot Relatif</span>
            <span className="w-20 text-center">Porsi (%)</span>
            {!readOnly && <span className="w-8" />}
          </div>
        )}

        {/* Baris komponen */}
        {fields.map((field, index) => {
          const currentWeight = Math.max(0, Number(watched[index]?.weight) || 0)
          const pct = totalWeight > 0 ? (currentWeight / totalWeight) * 100 : 0
          return (
            <div key={field.id} className="flex items-start gap-2">
              <div className="flex-1 space-y-1">
                <Label htmlFor={`comp-name-${index}`} className="sr-only">
                  Nama komponen {index + 1}
                </Label>
                <Input
                  id={`comp-name-${index}`}
                  placeholder="Contoh: UTS"
                  disabled={readOnly}
                  aria-invalid={Boolean(errors.components?.[index]?.name)}
                  aria-describedby={errors.components?.[index]?.name ? `comp-name-${index}-error` : undefined}
                  {...register(`components.${index}.name`)}
                />
                {errors.components?.[index]?.name && (
                  <p id={`comp-name-${index}-error`} role="alert" className="text-xs text-destructive">
                    {errors.components[index]?.name?.message}
                  </p>
                )}
              </div>
              <div className="w-28 space-y-1">
                <Label htmlFor={`comp-weight-${index}`} className="sr-only">
                  Bobot relatif komponen {index + 1}
                </Label>
                <Input
                  id={`comp-weight-${index}`}
                  type="number"
                  min={1}
                  max={100}
                  disabled={readOnly}
                  placeholder="1"
                  aria-invalid={Boolean(errors.components?.[index]?.weight)}
                  aria-describedby={errors.components?.[index]?.weight ? `comp-weight-${index}-error` : undefined}
                  {...register(`components.${index}.weight`, { valueAsNumber: true })}
                />
                {errors.components?.[index]?.weight && (
                  <p id={`comp-weight-${index}-error`} role="alert" className="text-xs text-destructive">
                    {errors.components[index]?.weight?.message}
                  </p>
                )}
              </div>
              <div className="flex h-10 w-20 items-center justify-center rounded-md border bg-muted/40 px-2 text-xs font-medium tabular-nums text-muted-foreground">
                {formatNumber(pct, 1)}%
              </div>
              {!readOnly && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Hapus komponen ${index + 1}`}
                  onClick={() => remove(index)}
                  className="w-8 h-8 mt-1 shrink-0 text-destructive hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              )}
            </div>
          )
        })}

        {/* Total bobot relatif */}
        {fields.length > 0 && (
          <p className={`text-sm px-1 ${weightOk ? 'text-muted-foreground' : 'text-destructive font-medium'}`}>
            {weightOk
              ? `Total bobot relatif: ${totalWeight} (otomatis dinormalisasi ke 100%)`
              : 'Total bobot relatif harus lebih dari 0'}
          </p>
        )}

        {/* Tombol aksi */}
        {!readOnly && (
          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => append({ name: '', weight: 1 })}
            >
              <Plus className="mr-1.5 h-4 w-4" aria-hidden="true" />
              Tambah Komponen
            </Button>
            {fields.length === 0 && (
              <Button
                type="button"
                size="sm"
                disabled={saving}
                onClick={() => onSave(DEFAULT_GRADE_COMPONENTS.map((c) => ({ ...c })))}
              >
                {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />}
                Gunakan Komponen Default (Tugas, UH, UTS, UAS)
              </Button>
            )}
            {fields.length > 0 && (
              <Button
                type="submit"
                size="sm"
                disabled={saving || !weightOk}
                aria-busy={saving}
              >
                {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" />}
                {saving ? 'Menyimpan…' : 'Simpan Komponen'}
              </Button>
            )}
          </div>
        )}
      </form>
    </section>
  )
}
