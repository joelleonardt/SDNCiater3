import * as React from 'react'
import PageHeader from '@/components/ui/PageHeader'
import { useAuthStore } from '@/stores/authStore'
import { getDailyJournals } from '@/services/journalService'
import AnnouncementsPanel from './AnnouncementsPanel'
import JournalReminderBanner from './JournalReminderBanner'
import RoleVerificationPanel from './RoleVerificationPanel'
import SummaryCards from './SummaryCards'
import TodaySchedule from './TodaySchedule'
import WeeklyAttendanceChart from './WeeklyAttendanceChart'
import { useDashboard } from './useDashboard'

function getTimeGreeting(): string {
  const hour = new Date().getHours()
  if (hour >= 4 && hour < 11) return 'Selamat Pagi'
  if (hour >= 11 && hour < 15) return 'Selamat Siang'
  if (hour >= 15 && hour < 18) return 'Selamat Sore'
  return 'Selamat Malam'
}

export default function DashboardPage() {
  const { pageTitle } = useDashboard()
  const profile = useAuthStore((s) => s.profile)
  const [pendingJournalCount, setPendingJournalCount] = React.useState<number | null>(null)

  const role = profile?.role
  const isGuru = role === 'Guru'
  const isAdmin = role === 'Staf_Admin'
  const isKepsek = role === 'Kepala_Sekolah'

  const greeting = getTimeGreeting()
  const displayName = profile?.full_name?.trim()
  const greetingHeading = displayName ? `${greeting}, ${displayName}` : greeting

  React.useEffect(() => {
    if (!isKepsek || !profile?.school_id) {
      setPendingJournalCount(null)
      return
    }
    let active = true
    getDailyJournals({
      schoolId: profile.school_id,
      status: 'Menunggu_Tinjauan',
    })
      .then((list) => {
        if (active) setPendingJournalCount(list.length)
      })
      .catch(() => {
        if (active) setPendingJournalCount(0)
      })
    return () => {
      active = false
    }
  }, [isKepsek, profile?.school_id])

  return (
    <div className="space-y-6 p-6">
      <PageHeader title={pageTitle} />

      {/* Sambutan Dashboard berdasarkan peran */}
      <section
        aria-label="Sambutan Dashboard"
        className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="flex items-start gap-4">
          <img
            src="/logo.png"
            alt="Logo UPTD SDN Ciater 03"
            className="hidden h-12 w-12 shrink-0 object-contain sm:block"
          />
          <div>
            <h2 className="text-base font-semibold tracking-tight text-foreground sm:text-lg">
              {greetingHeading}
            </h2>

            {isGuru && (
              <p className="mt-1 text-sm text-muted-foreground">
                Selamat datang di Sistem Manajemen Administrasi &amp; Jurnal Pembelajaran UPTD SDN Ciater 03
              </p>
            )}

            {isAdmin && (
              <p className="mt-1 text-sm text-muted-foreground">
                Bagaimana kabar anda hari ini?
              </p>
            )}

            {isKepsek && (
              <p className="mt-1 text-sm text-muted-foreground">
                Status Jurnal yang perlu diverifikasi:{' '}
                <span
                  className={
                    pendingJournalCount && pendingJournalCount > 0
                      ? 'font-semibold text-amber-600 dark:text-amber-400'
                      : 'font-semibold text-emerald-600 dark:text-emerald-400'
                  }
                >
                  {pendingJournalCount === null
                    ? 'Memuat...'
                    : pendingJournalCount > 0
                      ? `${pendingJournalCount} jurnal menunggu verifikasi`
                      : 'Semua jurnal sudah diverifikasi'}
                </span>
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Panel verifikasi perubahan peran (tampil jika ada pengajuan peran) */}
      <RoleVerificationPanel />

      {/* Banner pengingat & notifikasi jurnal harian untuk Guru */}
      <JournalReminderBanner />

      {/* Baris 1: Kartu ringkasan (full width) */}
      <SummaryCards />

      {/* Baris 2: Grafik absensi (2/3) | Jadwal hari ini (1/3) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <WeeklyAttendanceChart />
        </div>
        <div className="lg:col-span-1">
          <TodaySchedule />
        </div>
      </div>

      {/* Baris 3: Panel pengumuman (full width) */}
      <AnnouncementsPanel />
    </div>
  )
}
