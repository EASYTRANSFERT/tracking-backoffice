import { http, HttpResponse } from 'msw'

import { mockCallerId } from '@/mocks/zone-handlers'
import type { DelegableRole, MyPermissionsResponse, PermissionCatalogResponse, PermissionDefinitionResponse, PermissionHolderResponse, PermissionKey, SetPermissionGrantsRequest } from '@/types/permission'
import type { UserResponse } from '@/types/user'

type Problem = (status: number, code: string, detail: string) => Response
type Page = <T>(request: Request, items: T[]) => { items: T[]; nextCursor: string | null }

/** Catalogue servi par l'API (trc-server, PERMISSION_CATALOG), dans l'ordre des colonnes. */
const catalog: PermissionDefinitionResponse[] = [
  { key: 'USERS_CREATE', group: 'Employés', action: 'Créer', routes: ['POST /users', 'POST /users/import'] },
  { key: 'USERS_UPDATE', group: 'Employés', action: 'Modifier', routes: ['PATCH /users/:id', 'PUT /users/:id/profile-photo'] },
  { key: 'TEAMS_CREATE', group: 'Équipes', action: 'Créer', routes: ['POST /teams'] },
  { key: 'TEAMS_UPDATE', group: 'Équipes', action: 'Modifier', routes: ['PATCH /teams/:id', 'POST /teams/:id/members', 'POST /teams/:id/members/remove'] },
  { key: 'SITES_CREATE', group: 'Sites', action: 'Créer', routes: ['POST /sites'] },
  { key: 'SITES_UPDATE', group: 'Sites', action: 'Modifier', routes: ['PATCH /sites/:id'] },
  { key: 'MISSIONS_CREATE', group: 'Missions', action: 'Créer', routes: ['POST /missions'] },
  { key: 'MISSIONS_UPDATE', group: 'Missions', action: 'Modifier', routes: ['PATCH /missions/:id'] },
  { key: 'PERIODS_CLOSE', group: 'Périodes', action: 'Clôturer', routes: ['POST /periods/:id/close'] },
  { key: 'PERIODS_REOPEN', group: 'Périodes', action: 'Rouvrir', routes: ['POST /periods/:id/reopen'] },
  { key: 'ADJUSTMENTS_VALIDATE', group: 'Régularisations', action: 'Valider', routes: ['POST /sessions/:id/adjustments'] },
  { key: 'DEVICES_REPLACE', group: 'Appareils', action: 'Remplacer', routes: ['POST /users/:id/device-replacement'] },
  { key: 'DEVICES_REVOKE', group: 'Appareils', action: 'Révoquer', routes: ['POST /devices/:id/revoke'] },
  { key: 'AUDIT_READ', group: 'Journal d’audit', action: 'Consulter', routes: ['GET /audit-logs'] },
]
const catalogKeys = new Set<string>(catalog.map((item) => item.key))
const delegableRoles: DelegableRole[] = ['SUPERVISOR', 'GENERAL_SUPERVISOR']

/** Droits délégués fictifs : le superviseur de démonstration (user-2) peut clôturer et rouvrir les périodes. */
const grants = new Map<string, PermissionKey[]>([['user-2', ['PERIODS_CLOSE', 'PERIODS_REOPEN']]])

/** Droits délégués enregistrés d'un compte, pour les routes fictives ouvertes par délégation. */
export const mockGrantsOf = (userId: string): PermissionKey[] => grants.get(userId) ?? []

/**
 * Droits délégués : « Gestion des droits » (catalogue, lignes, enregistrement avec step-up) et droits du compte connecté.
 * Comme l'API, un compte ne reçoit de droits que s'il est superviseur ou superviseur général non désactivé.
 */
export function permissionHandlers(api: (path: string) => string, problem: Problem, page: Page, users: () => UserResponse[]) {
  const canHold = (user: UserResponse | undefined) => Boolean(user && user.status !== 'DISABLED' && user.roles.some((role) => delegableRoles.includes(role as DelegableRole)))
  const holderOf = (user: UserResponse): PermissionHolderResponse => {
    const [firstName = '', ...rest] = user.names.split(' ')
    return { userId: user.id, firstName, lastName: rest.join(' '), email: user.email, roles: user.roles, status: user.status, permissions: grants.get(user.id) ?? [] }
  }

  return [
    http.get(api('/permissions/catalog'), () => HttpResponse.json<PermissionCatalogResponse>({ items: catalog, roles: delegableRoles })),

    http.get(api('/permissions/grants'), ({ request }) => {
      const params = new URL(request.url).searchParams
      const role = params.get('role')
      if (role && !delegableRoles.includes(role as DelegableRole)) return problem(400, 'VALIDATION_FAILED', 'Rôle inconnu.')
      const search = params.get('search')?.trim().toLocaleLowerCase('fr')
      const holders = users()
        .filter((user) => canHold(user) && (!role || user.roles.includes(role as DelegableRole)))
        .filter((user) => !search || `${user.names} ${user.email ?? ''}`.toLocaleLowerCase('fr').includes(search))
        .sort((a, b) => a.names.localeCompare(b.names, 'fr'))
        .map(holderOf)
      return HttpResponse.json(page(request, holders))
    }),

    http.put(api('/permissions/grants'), async ({ request }) => {
      // Le jeton « élevé » n'est délivré que par /auth/step-up.
      if (!request.headers.get('Authorization')?.startsWith('Bearer mock-elevated-token')) return problem(403, 'STEP_UP_REQUIRED', 'Cette opération exige une ré-authentification par code à usage unique.')
      const { items } = (await request.json()) as SetPermissionGrantsRequest
      if (!items?.length || items.some((item) => item.permissions.some((key) => !catalogKeys.has(key)))) return problem(400, 'VALIDATION_FAILED', 'Liste de droits invalide.')
      const invalid = items.filter((item) => !canHold(users().find((user) => user.id === item.userId))).map((item) => item.userId)
      if (invalid.length) {
        return HttpResponse.json(
          { title: 'Conflit', status: 409, code: 'PERMISSION_HOLDER_INVALID', detail: 'Les droits ne se délèguent qu’à un superviseur ou un superviseur général non désactivé de cette entreprise.', userIds: invalid },
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
        )
      }
      items.forEach((item) => grants.set(item.userId, catalog.map((entry) => entry.key).filter((key) => item.permissions.includes(key))))
      return HttpResponse.json({ items: items.map((item) => holderOf(users().find((user) => user.id === item.userId)!)) })
    }),

    http.get(api('/permissions/me'), ({ request }) => {
      const caller = users().find((user) => user.id === mockCallerId(request))
      // Vide pour l'administrateur : son rôle lui donne déjà tout.
      return HttpResponse.json<MyPermissionsResponse>({ roles: caller?.roles ?? [], permissions: canHold(caller) ? grants.get(caller!.id) ?? [] : [] })
    }),
  ]
}
