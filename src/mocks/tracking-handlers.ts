import { http, HttpResponse } from 'msw'

import { mockCallerId } from '@/mocks/zone-handlers'
import type { UpdateWorkScheduleRequest, UserResponse, WorkScheduleSlot } from '@/types/user'
import type { LivePersonResponse, PersonTrack, TrackedPosition, TrackedRole, TrackSegment, ZoneResponse } from '@/types/zone'

type Problem = (status: number, code: string, detail: string) => Response

interface TrackingMockData {
  users: () => UserResponse[]
  findZone: (id: string) => ZoneResponse | undefined
}

/** Fuseau de l'entreprise fictive : Abidjan, soit UTC (les heures du planning se lisent donc en UTC). */
export const MOCK_COMPANY_TIMEZONE = 'Africa/Abidjan'
const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
/** Une position par minute ; au-delà de 300 points, la réponse est tronquée (pour exercer la boucle `since`). */
const POINT_INTERVAL = MINUTE
const MAX_POINTS_PER_RESPONSE = 300
const RETENTION_DAYS = 30

/** Horaires de suivi des superviseurs généraux fictifs : le premier du lundi au vendredi, 8 h – 17 h ; le second, aucun. */
const workSchedules = new Map<string, WorkScheduleSlot[]>([
  ['user-gs-1', [1, 2, 3, 4, 5].map((weekday) => ({ weekday, startTime: '08:00', endTime: '17:00' }))],
  ['user-gs-2', []],
])

interface Window { start: number; end: number }
interface MockSubject {
  userId: string
  role: TrackedRole
  /** Centre de sa tournée. */
  center: [number, number]
  siteId?: string
  /** Plages de planning du jour (instants en ms). */
  windows: (dayStart: number, isToday: boolean) => Window[]
  /** Téléphone coupé : aucune position entre ces instants. */
  gap?: () => Window
}

const at = (dayStart: number, time: string) => dayStart + (Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))) * MINUTE
const clampToDay = (dayStart: number, windows: Window[]) => windows
  .map(({ start, end }) => ({ start: Math.max(start, dayStart), end: Math.min(end, dayStart + DAY - MINUTE) }))
  .filter(({ start, end }) => end > start)
/**
 * Aujourd'hui, les créneaux des chefs d'équipe se placent autour de l'heure du chargement des mocks (fixe, pour que
 * `windowStartAt` ne bouge pas d'un appel à l'autre) : la démonstration montre toujours quelqu'un.
 */
const ANCHOR = Math.floor(Date.now() / (5 * MINUTE)) * 5 * MINUTE
const relative = (...windows: [number, number][]) => windows.map(([from, to]) => ({ start: ANCHOR + from * MINUTE, end: ANCHOR + to * MINUTE }))

/** Personnes suivies dans la zone de Cocody : deux chefs d'équipe (créneaux) et son superviseur général (horaires). */
const teamLeads: MockSubject[] = [
  {
    // Deux créneaux dans la journée : deux traces séparées.
    userId: 'user-3', role: 'TEAM_LEAD', center: [5.3557, -3.9890], siteId: 'site-cocody-market',
    windows: (day, isToday) => clampToDay(day, isToday ? relative([-360, -210], [-90, 120]) : [{ start: at(day, '08:00'), end: at(day, '12:00') }, { start: at(day, '13:00'), end: at(day, '17:00') }]),
  },
  {
    // Téléphone coupé 10 minutes avant le chargement, rallumé 5 minutes après : marqueur grisé, puis la trace reprend.
    userId: 'user-7', role: 'TEAM_LEAD', center: [5.3670, -3.9610], siteId: 'site-cocody-canal',
    windows: (day, isToday) => clampToDay(day, isToday ? relative([-120, 90]) : [{ start: at(day, '09:00'), end: at(day, '16:00') }]),
    gap: () => ({ start: ANCHOR - 10 * MINUTE, end: ANCHOR + 5 * MINUTE }),
  },
]

const isoWeekday = (dayStart: number) => ((new Date(dayStart).getUTCDay() + 6) % 7) + 1
const supervisorSubject = (userId: string, index: number): MockSubject => ({
  userId, role: 'GENERAL_SUPERVISOR', center: [5.3500 - index * 0.01, -3.9600],
  windows: (day) => clampToDay(day, (workSchedules.get(userId) ?? [])
    .filter((slot) => slot.weekday === isoWeekday(day))
    .map((slot) => ({ start: at(day, slot.startTime), end: at(day, slot.endTime) }))),
})

function subjectsOf(zone: ZoneResponse): MockSubject[] {
  if (zone.status !== 'ACTIVE') return []
  const supervisors = zone.generalSupervisorUserIds.map(supervisorSubject)
  return zone.id === 'zone-cocody' ? [...teamLeads, ...supervisors] : supervisors
}

/** Position déterministe d'une personne à un instant : une boucle lente autour du centre de sa tournée. */
function positionAt(subject: MockSubject, instant: number): TrackedPosition {
  const minutes = instant / MINUTE
  const seed = subject.userId.length
  return {
    latitude: Number((subject.center[0] + 0.0035 * Math.sin((2 * Math.PI * minutes) / (45 + seed))).toFixed(6)),
    longitude: Number((subject.center[1] + 0.0045 * Math.cos((2 * Math.PI * minutes) / (60 + seed))).toFixed(6)),
    accuracyM: 6 + Math.round(Math.abs(Math.sin(minutes)) * 20),
    capturedAt: new Date(instant).toISOString(),
  }
}

function segmentPoints(subject: MockSubject, window: Window, now: number): TrackedPosition[] {
  const gap = subject.gap?.()
  const points: TrackedPosition[] = []
  const first = Math.ceil(window.start / POINT_INTERVAL) * POINT_INTERVAL
  for (let instant = first; instant <= Math.min(window.end, now); instant += POINT_INTERVAL) {
    if (gap && instant >= gap.start && instant < gap.end) continue
    points.push(positionAt(subject, instant))
  }
  return points
}

function identity(users: UserResponse[], subject: MockSubject) {
  const user = users.find((item) => item.id === subject.userId)
  const [firstName = 'Prénom', ...rest] = (user?.names ?? subject.userId).split(' ')
  return { userId: subject.userId, matricule: user?.matricule ?? subject.userId, firstName, lastName: rest.join(' ') || '—', role: subject.role }
}

const dayStartOf = (date: string) => Date.parse(`${date}T00:00:00Z`)
const todayKey = (now: number) => new Date(now).toISOString().slice(0, 10)

function problemWithSlot(detail: string, slot: number) {
  const body = { title: 'VALIDATION_FAILED', status: 400, detail, code: 'VALIDATION_FAILED', extensions: { slot } }
  return HttpResponse.json(body, { status: 400, headers: { 'Content-Type': 'application/problem+json' } })
}

/** Contrôles de PUT /users/{id}/work-schedule ; renvoie la plage fautive (rang) et l'explication. */
function scheduleProblem(slots: WorkScheduleSlot[]): { slot: number; detail: string } | null {
  const pattern = /^([01]\d|2[0-3]):[0-5]\d$/
  if (slots.length > 14) return { slot: 14, detail: '14 plages au maximum.' }
  for (const [index, slot] of slots.entries()) {
    if (!Number.isInteger(slot.weekday) || slot.weekday < 1 || slot.weekday > 7) return { slot: index, detail: 'Le jour doit aller de 1 (lundi) à 7 (dimanche).' }
    if (!pattern.test(slot.startTime) || !pattern.test(slot.endTime)) return { slot: index, detail: 'Les heures doivent être au format HH:mm.' }
    if (slot.endTime <= slot.startTime) return { slot: index, detail: 'La fin de la plage doit être après son début, le même jour.' }
    const sameDay = slots.filter((other) => other.weekday === slot.weekday)
    if (sameDay.length > 2) return { slot: index, detail: 'Deux plages par jour au maximum.' }
    const overlap = slots.findIndex((other, otherIndex) => otherIndex < index && other.weekday === slot.weekday && slot.startTime < other.endTime && other.startTime < slot.endTime)
    if (overlap >= 0) return { slot: index, detail: 'Cette plage chevauche une autre plage du même jour.' }
  }
  return null
}

/**
 * Suivi en direct (GET /zones/:id/live, GET /zones/:id/tracks) et horaires de suivi des superviseurs généraux
 * (GET / PUT /users/:id/work-schedule). Réservés à l'administrateur. Les positions sont calculées à la volée :
 * rien avant ni après le planning, une position par minute.
 */
export function trackingHandlers(api: (path: string) => string, problem: Problem, data: TrackingMockData) {
  const isAdmin = (request: Request) => data.users().some((user) => user.id === mockCallerId(request) && user.roles.includes('ADMIN'))
  const forbidden = () => problem(403, 'FORBIDDEN', 'Réservé à l’administrateur.')

  return [
    http.get(api('/zones/:id/live'), ({ params, request }) => {
      if (!isAdmin(request)) return forbidden()
      const zone = data.findZone(String(params.id))
      if (!zone) return problem(404, 'NOT_FOUND', 'Zone introuvable.')
      const now = Date.now()
      const dayStart = dayStartOf(todayKey(now))
      const items: LivePersonResponse[] = subjectsOf(zone).flatMap((subject) => {
        const window = subject.windows(dayStart, true).find(({ start, end }) => start <= now && now < end)
        if (!window) return []
        const points = segmentPoints(subject, window, now)
        const last = points[points.length - 1]
        if (!last) return []
        const previous = points[points.length - 2]
        const heading = previous ? (Math.atan2(last.longitude - previous.longitude, last.latitude - previous.latitude) * 180 / Math.PI + 360) % 360 : undefined
        return [{
          ...identity(data.users(), subject),
          position: last,
          speedMps: previous ? 1.2 : undefined,
          headingDeg: heading === undefined ? undefined : Math.round(heading),
          windowEndAt: new Date(window.end).toISOString(),
          siteId: subject.siteId ?? null,
        }]
      })
      return HttpResponse.json({ serverTime: new Date(now).toISOString(), items })
    }),

    http.get(api('/zones/:id/tracks'), ({ params, request }) => {
      if (!isAdmin(request)) return forbidden()
      const zone = data.findZone(String(params.id))
      if (!zone) return problem(404, 'NOT_FOUND', 'Zone introuvable.')
      const query = new URL(request.url).searchParams
      const now = Date.now()
      const date = query.get('date') || todayKey(now)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(dayStartOf(date))) return problem(400, 'VALIDATION_FAILED', 'La date doit être au format AAAA-MM-JJ.')
      const since = query.get('since') ? Date.parse(query.get('since')!) : Number.NEGATIVE_INFINITY
      const userId = query.get('userId')
      const dayStart = dayStartOf(date)
      const today = dayStartOf(todayKey(now))
      const serverTime = new Date(now).toISOString()
      // Positions conservées 30 jours ; rien dans le futur.
      if (dayStart > today || dayStart < today - RETENTION_DAYS * DAY) return HttpResponse.json({ date, serverTime, truncated: false, items: [] })

      const all = subjectsOf(zone)
        .filter((subject) => !userId || subject.userId === userId)
        .flatMap((subject) => subject.windows(dayStart, dayStart === today).flatMap((window) =>
          segmentPoints(subject, window, now)
            .filter((point) => Date.parse(point.capturedAt) > since)
            .map((point) => ({ subject, window, point }))))
        .sort((a, b) => Date.parse(a.point.capturedAt) - Date.parse(b.point.capturedAt))
      const kept = all.slice(0, MAX_POINTS_PER_RESPONSE)
      const tracks = new Map<string, PersonTrack>()
      for (const { subject, window, point } of kept) {
        const track = tracks.get(subject.userId) ?? { ...identity(data.users(), subject), segments: [] }
        tracks.set(subject.userId, track)
        const windowStartAt = new Date(window.start).toISOString()
        let segment: TrackSegment | undefined = track.segments.find((item) => item.windowStartAt === windowStartAt)
        if (!segment) {
          segment = { windowStartAt, windowEndAt: new Date(window.end).toISOString(), points: [] }
          track.segments.push(segment)
        }
        segment.points.push(point)
      }
      return HttpResponse.json({ date, serverTime, truncated: all.length > kept.length, items: [...tracks.values()] })
    }),

    http.get(api('/users/:id/work-schedule'), ({ params, request }) => {
      if (!isAdmin(request)) return forbidden()
      const user = data.users().find((item) => item.id === String(params.id))
      if (!user) return problem(404, 'NOT_FOUND', 'Utilisateur introuvable.')
      if (!user.roles.includes('GENERAL_SUPERVISOR')) return problem(409, 'WORK_SCHEDULE_SUBJECT_INVALID', 'Ce compte n’est pas un superviseur général.')
      return HttpResponse.json({ userId: user.id, timezone: MOCK_COMPANY_TIMEZONE, slots: workSchedules.get(user.id) ?? [] })
    }),

    http.put(api('/users/:id/work-schedule'), async ({ params, request }) => {
      if (!isAdmin(request)) return forbidden()
      const user = data.users().find((item) => item.id === String(params.id))
      if (!user) return problem(404, 'NOT_FOUND', 'Utilisateur introuvable.')
      if (!user.roles.includes('GENERAL_SUPERVISOR')) return problem(409, 'WORK_SCHEDULE_SUBJECT_INVALID', 'Ce compte n’est pas un superviseur général.')
      const payload = (await request.json()) as UpdateWorkScheduleRequest
      if (!Array.isArray(payload?.slots)) return problem(400, 'VALIDATION_FAILED', 'La liste des plages est obligatoire.')
      const failure = scheduleProblem(payload.slots)
      if (failure) return problemWithSlot(failure.detail, failure.slot)
      const slots = [...payload.slots].sort((a, b) => a.weekday - b.weekday || a.startTime.localeCompare(b.startTime))
      workSchedules.set(user.id, slots)
      return HttpResponse.json({ userId: user.id, timezone: MOCK_COMPANY_TIMEZONE, slots, updatedAt: new Date().toISOString() })
    }),
  ]
}
