/**
 * Jetons du mode démonstration, au format JWT (non signé) avec les mêmes claims que l'API :
 * sub, roles et tid (entreprise). Sans tid, les pages qui lisent l'entreprise depuis le jeton
 * (Paramètres de l'entreprise, nom de l'entreprise) ne peuvent rien charger.
 * `stepUp` marque le jeton délivré par /auth/step-up (ré-authentification TOTP récente).
 */
export interface MockTokenClaims {
  sub: string
  roles: string[]
  tid?: string
  stepUp?: boolean
}

const encode = (value: object) => btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

export function mockAccessToken(claims: MockTokenClaims) {
  return `${encode({ alg: 'none', typ: 'JWT' })}.${encode(claims)}.mock`
}

export const mockRefreshToken = (userId: string) => `mock-refresh-token:${userId}:${Date.now()}`

/** Utilisateur d'un jeton de renouvellement fictif. */
export const mockRefreshTokenUserId = (token: string) => (token.startsWith('mock-refresh-token:') ? token.split(':')[1] : undefined)

/** Claims du jeton porté par l'en-tête Authorization, ou null. */
export function mockRequestClaims(request: Request): MockTokenClaims | null {
  const payload = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '').split('.')[1]
  if (!payload) return null
  try { return JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as MockTokenClaims }
  catch { return null }
}
