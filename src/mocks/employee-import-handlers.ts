import { http, HttpResponse } from 'msw'

import { mockGrantsOf } from '@/mocks/permission-handlers'
import { MOCK_MODULES_TENANT_ID } from '@/mocks/tenant-module-mock'
import { mockCallerId } from '@/mocks/zone-handlers'
import type { EmployeeImportReport, EmployeeRejection, EmployeeRejectionReason, ImportedEmployee } from '@/types/employee-import'
import type { TenantResponse } from '@/types/platform'
import type { SiteResponse } from '@/types/site'
import type { TeamResponse } from '@/types/team'
import type { UserResponse } from '@/types/user'

type Problem = (status: number, code: string, detail: string) => Response

interface EmployeeImportMockContext {
  tenants: () => TenantResponse[]
  users: () => UserResponse[]
  teams: () => TeamResponse[]
  sites: () => SiteResponse[]
}
interface Directory { users: UserResponse[]; teams: TeamResponse[] }

const MAX_ROWS = 5000
const MAX_BYTES = 2 * 1024 * 1024

/** Mêmes graphies que trc-server (EMPLOYEE_COLUMNS), en-têtes ramenés à leurs lettres et chiffres. */
const columnNames = {
  lastName: ['nom', 'noms', 'nomdefamille', 'lastname', 'surname'],
  firstName: ['prenom', 'prenoms', 'firstname', 'firstnames', 'givenname'],
  phone: ['telephone', 'tel', 'phone', 'mobile', 'contact', 'numero', 'numerodetelephone'],
  email: ['email', 'mail', 'courriel', 'adresseemail', 'adresseelectronique'],
  role: ['fonction', 'role', 'poste', 'profil'],
  team: ['equipe', 'team', 'brigade'],
  matricule: ['matricule', 'matricules'],
}
type Column = keyof typeof columnNames
const requiredColumns: Column[] = ['lastName', 'firstName', 'phone', 'role']

const importRoles: Record<string, ImportedEmployee['role']> = {
  agent: 'AGENT', chefdequipe: 'TEAM_LEAD', teamlead: 'TEAM_LEAD', superviseur: 'SUPERVISOR', supervisor: 'SUPERVISOR', superviseurgeneral: 'GENERAL_SUPERVISOR', generalsupervisor: 'GENERAL_SUPERVISOR',
}
const refusedRoles = ['administrateur', 'admin', 'operateur', 'operator']

const matchKey = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')

/** Numéro ivoirien en E.164, ou numéro étranger déjà écrit en international ; undefined s'il est illisible. */
function normalizePhone(raw: string) {
  const digits = raw.replace(/[^\d+]/g, '')
  const national = digits.replace(/^\+/, '').replace(/^00/, '').replace(/^225/, '')
  const repaired = /^[1-9]\d{8}$/.test(national) ? `0${national}` : national
  if (/^\d{10}$/.test(repaired)) return `+225${repaired}`
  return /^\+[1-9]\d{7,14}$/.test(digits) ? digits : undefined
}

function problemWith(status: number, code: string, detail: string, extensions: object) {
  return HttpResponse.json({ title: code, status, code, detail, ...extensions }, { status, headers: { 'Content-Type': 'application/problem+json' } })
}

/**
 * Import d'employés (POST /users/import et POST /platform/tenants/:id/users/import) et renvoi d'invitation.
 * En mode démo, seul le CSV est lu. Une adresse contenant « echec » simule une invitation qui n'est pas partie.
 */
export function employeeImportHandlers(api: (path: string) => string, problem: Problem, context: EmployeeImportMockContext) {
  // L'entreprise de démonstration partage les listes des écrans ; les autres ont les leurs, vides au départ.
  const directories = new Map<string, Directory>()
  const directoryOf = (tenantId: string): Directory => {
    if (tenantId === MOCK_MODULES_TENANT_ID) return { users: context.users(), teams: context.teams() }
    if (!directories.has(tenantId)) directories.set(tenantId, { users: [], teams: [] })
    return directories.get(tenantId)!
  }
  const callerOf = (request: Request) => context.users().find((user) => user.id === mockCallerId(request))
  // Le jeton « élevé » du step-up ne dit pas qui appelle : seuls l'administrateur et l'opérateur en demandent un ici.
  const isElevated = (request: Request) => Boolean(request.headers.get('Authorization')?.startsWith('Bearer mock-elevated-token'))
  let sequence = 0

  async function importEmployees(request: Request, tenantId: string, supervisorId?: string) {
    // Comme l'API : toute valeur non vide vaut vrai, même « false ». Seule l'absence du paramètre importe vraiment.
    const dryRun = Boolean(new URL(request.url).searchParams.get('dryRun'))
    const invalid = (detail: string, extensions: object = {}, status = 400) => problemWith(status, 'EMPLOYEE_IMPORT_FILE_INVALID', detail, extensions)
    const file = (await request.formData()).get('file')
    // Pas d'instanceof File : la classe File de l'environnement de test n'est pas celle de MSW.
    if (!file || typeof file === 'string') return invalid('Aucun fichier reçu. Déposez le classeur sous le champ « file » d’un envoi multipart.')
    if (file.size > MAX_BYTES) return problem(413, 'INTERNAL_ERROR', 'File too large')
    if (!file.name.toLowerCase().endsWith('.csv')) return invalid('En mode démonstration, seul un fichier CSV peut être lu.')

    const lines = (await file.text()).replace(/^\uFEFF/, '').split(/\r?\n/)
    const separator = (lines[0]!.match(/;/g)?.length ?? 0) > (lines[0]!.match(/,/g)?.length ?? 0) ? ';' : ','
    const header = lines[0]!.split(separator).map((cell) => matchKey(cell.replace(/\([^)]*\)/g, '')))
    const indexes = Object.fromEntries(Object.entries(columnNames).map(([column, names]) => [column, header.findIndex((cell) => names.includes(cell))])) as Record<Column, number>
    const missing = requiredColumns.filter((column) => indexes[column] < 0)
    if (missing.length) return invalid(`Colonnes introuvables dans l'en-tête : ${missing.join(', ')}. Le fichier doit porter au moins le nom, les prénoms, le téléphone et la fonction.`, { missing })

    const rows = lines.slice(1).flatMap((line, index) => {
      const cells = line.split(separator).map((cell) => cell.replace(/\s+/g, ' ').trim())
      if (cells.every((cell) => !cell)) return []
      const read = (column: Column) => (indexes[column] < 0 ? '' : cells[indexes[column]] ?? '')
      return [{ rowNumber: index + 2, lastName: read('lastName'), firstName: read('firstName'), phone: read('phone'), email: read('email').toLowerCase(), role: read('role'), team: read('team'), matricule: read('matricule') }]
    })
    if (!rows.length) return invalid('Le fichier ne contient aucune ligne de données sous l’en-tête.')
    if (rows.length > MAX_ROWS) return invalid(`Au plus ${MAX_ROWS} lignes par fichier ; celui-ci en compte ${rows.length}.`, { rows: rows.length }, 413)

    const directory = directoryOf(tenantId)
    const trackingEnabled = Boolean(context.tenants().find((tenant) => tenant.id === tenantId)?.modules?.includes('TRACKING'))
    const ownTeamIds = supervisorId ? context.sites().filter((site) => site.managerId === supervisorId).map((site) => site.teamId) : null
    type Row = (typeof rows)[number]
    const roleOf = (row: Row) => importRoles[matchKey(row.role)]
    const leadsOf = (team: string) => rows.filter((row) => matchKey(row.team) === matchKey(team) && roleOf(row) === 'TEAM_LEAD')
    const teamsNamed = (name: string) => {
      const exact = directory.teams.filter((team) => team.name.trim() === name)
      return exact.length ? exact : directory.teams.filter((team) => matchKey(team.name) === matchKey(name))
    }
    const seen = { phones: new Set<string>(), emails: new Set<string>(), matricules: new Set<string>() }

    function check(row: Row): EmployeeRejectionReason | null {
      if (!row.lastName || !row.firstName) return 'NAME_MISSING'
      if (`${row.firstName} ${row.lastName}`.length > 100) return 'NAME_TOO_LONG'
      const phone = normalizePhone(row.phone)
      if (!phone) return 'PHONE_UNREADABLE'
      if (seen.phones.has(phone)) return 'PHONE_DUPLICATED_IN_FILE'
      seen.phones.add(phone)
      if (directory.users.some((user) => normalizePhone(user.phone) === phone)) return 'PHONE_ALREADY_USED'
      if (!row.role) return 'ROLE_EMPTY'
      if (refusedRoles.includes(matchKey(row.role))) return 'ROLE_NOT_ASSIGNABLE'
      const role = roleOf(row)
      if (!role) return 'ROLE_UNKNOWN'
      if (ownTeamIds && role !== 'AGENT' && role !== 'TEAM_LEAD') return 'ROLE_NOT_ASSIGNABLE'
      if (role === 'GENERAL_SUPERVISOR' && !trackingEnabled) return 'ROLE_MODULE_DISABLED'
      if (row.email) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) return 'EMAIL_INVALID'
        if (seen.emails.has(row.email)) return 'EMAIL_DUPLICATED_IN_FILE'
        seen.emails.add(row.email)
        // Adresse unique sur toute la plateforme.
        if ([context.users(), ...[...directories.values()].map((item) => item.users)].flat().some((user) => user.email?.toLowerCase() === row.email)) return 'EMAIL_UNAVAILABLE'
      } else if (role === 'SUPERVISOR') return 'EMAIL_REQUIRED'
      if (row.team) {
        const matches = teamsNamed(row.team)
        if (matches.length > 1) return 'TEAM_AMBIGUOUS'
        if (matches[0]) {
          if (ownTeamIds && !ownTeamIds.includes(matches[0].id)) return 'TEAM_OUT_OF_SCOPE'
        } else {
          const leads = leadsOf(row.team)
          if (ownTeamIds || !leads.length) return 'TEAM_UNKNOWN'
          if (leads.length > 1) return 'TEAM_LEAD_AMBIGUOUS'
          if (leads[0]!.team.length > 100) return 'TEAM_NAME_TOO_LONG'
        }
      }
      if (row.matricule) {
        if (row.matricule.length > 32) return 'MATRICULE_TOO_LONG'
        if (seen.matricules.has(row.matricule)) return 'MATRICULE_DUPLICATED_IN_FILE'
        seen.matricules.add(row.matricule)
        if (directory.users.some((user) => user.matricule === row.matricule)) return 'MATRICULE_ALREADY_USED'
      }
      return null
    }

    const rejected: EmployeeRejection[] = []
    const accepted: Row[] = []
    for (const row of rows) {
      const reason = check(row)
      const { rowNumber, lastName, firstName, phone, role, team } = row
      if (reason) rejected.push({ rowNumber, reason, lastName, firstName, phone, role, team })
      else accepted.push(row)
    }
    // Le nom retenu pour une équipe nouvelle est celui écrit sur la ligne de son chef.
    const newTeams = new Map(accepted.filter((row) => row.team && !teamsNamed(row.team).length).map((row) => [matchKey(row.team), leadsOf(row.team)[0]!]))
    const report: EmployeeImportReport = {
      read: rows.length, valid: accepted.length, rejected, teamsToCreate: [...newTeams.values()].map((lead) => lead.team),
      applied: false, created: [], invitationsSent: 0, invitationsFailed: [],
    }
    if (dryRun) return HttpResponse.json(report)
    if (rejected.length) return problemWith(422, 'EMPLOYEE_IMPORT_REJECTED', 'Aucun employé n’a été créé : corrigez les lignes signalées et redéposez le fichier.', { read: report.read, valid: report.valid, rejected })

    const timestamp = new Date().toISOString()
    const nextId = (prefix: string) => `${prefix}_mock_import_${(sequence += 1)}`
    const userIds = new Map(accepted.map((row) => [row.rowNumber, nextId('usr')]))
    const createdTeamIds = new Map<string, string>()
    for (const [key, lead] of newTeams) {
      const team: TeamResponse = { id: nextId('tea'), name: lead.team, leadUserId: userIds.get(lead.rowNumber)!, createdAt: timestamp, updatedAt: timestamp }
      createdTeamIds.set(key, team.id)
      directory.teams.unshift(team)
    }
    for (const row of accepted) {
      const role = roleOf(row)!
      const id = userIds.get(row.rowNumber)!
      const teamId = row.team ? createdTeamIds.get(matchKey(row.team)) ?? teamsNamed(row.team)[0]?.id : undefined
      const user: UserResponse = {
        id, matricule: row.matricule || `GEN-${String(sequence).padStart(3, '0')}-${row.rowNumber}`, names: `${row.firstName} ${row.lastName}`,
        email: row.email || undefined, phone: normalizePhone(row.phone)!, roles: role === 'TEAM_LEAD' ? ['AGENT', 'TEAM_LEAD'] : [role], teamId,
        status: role === 'TEAM_LEAD' || role === 'GENERAL_SUPERVISOR' ? 'PENDING_ACTIVATION' : 'ACTIVE', createdAt: timestamp, updatedAt: timestamp,
      }
      directory.users.unshift(user)
      report.created.push({ rowNumber: row.rowNumber, userId: id, matricule: user.matricule, names: user.names, role, teamId, photoRequired: role === 'AGENT' || role === 'TEAM_LEAD' })
      if (role === 'SUPERVISOR') {
        if (row.email.includes('echec')) report.invitationsFailed.push(id)
        else report.invitationsSent += 1
      }
    }
    return HttpResponse.json({ ...report, applied: true })
  }

  const forbidden = () => problem(403, 'FORBIDDEN', 'Votre rôle ne permet pas d’accéder à cette ressource.')
  const invite = (user: UserResponse | undefined) => {
    if (!user) return problem(404, 'NOT_FOUND', 'Le compte n’existe pas.')
    if (!user.email || !user.roles.some((role) => role === 'SUPERVISOR' || role === 'ADMIN')) return problem(409, 'PASSWORD_SETUP_NOT_ALLOWED', 'Ce compte ne se connecte pas par adresse électronique et mot de passe.')
    return new HttpResponse(null, { status: 202 })
  }

  return [
    http.post(api('/users/import'), ({ request }) => {
      const caller = callerOf(request)
      if (isElevated(request) || caller?.roles.includes('ADMIN')) return importEmployees(request, MOCK_MODULES_TENANT_ID)
      if (caller && mockGrantsOf(caller.id).includes('USERS_CREATE')) return importEmployees(request, MOCK_MODULES_TENANT_ID, caller.id)
      return forbidden()
    }),
    http.post(api('/platform/tenants/:id/users/import'), ({ request, params }) => {
      if (!isElevated(request) && !callerOf(request)?.roles.includes('OPERATOR')) return forbidden()
      const tenant = context.tenants().find((item) => item.id === String(params.id))
      if (!tenant) return problem(404, 'NOT_FOUND', 'Cette entreprise n’existe pas.')
      // Comme l'API, l'extension `status` (statut de l'entreprise) écrase le statut HTTP dans le corps.
      if ((tenant.status as string) === 'TERMINATED') return problemWith(409, 'TENANT_STATUS_CONFLICT', 'Le contrat de cette entreprise est résilié : aucun compte ne peut y être créé.', { status: tenant.status })
      return importEmployees(request, tenant.id)
    }),
    http.post(api('/users/:userId/invitation'), ({ params }) => invite(context.users().find((user) => user.id === String(params.userId)))),
    // Comptes importés dans une autre entreprise que celle de démonstration ; sinon, le gestionnaire suivant répond.
    http.post(api('/platform/tenants/:id/users/:userId/invitation'), ({ params }) => {
      const user = directories.get(String(params.id))?.users.find((item) => item.id === String(params.userId))
      return user ? invite(user) : undefined
    }),
  ]
}
