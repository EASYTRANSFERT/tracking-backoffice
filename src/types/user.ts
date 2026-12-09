export type ApiUserRole =
  | 'OPERATOR'
  | 'ADMIN'
  | 'SUPERVISOR'
  /** Suit, en lecture seule, les missions des zones où il est désigné. */
  | 'GENERAL_SUPERVISOR'
  | 'TEAM_LEAD'
  | 'AGENT'

export type ApiUserStatus =
  | 'PENDING_ACTIVATION'
  | 'ACTIVE'
  | 'DISABLED'

export interface UserResponse {
  id: string
  matricule: string
  names: string
  email?: string
  phone: string
  roles: ApiUserRole[]
  teamId?: string
  status: ApiUserStatus
  createdAt: string
  updatedAt: string
  /** Compte back-office : vrai si le courriel d'invitation (choix du mot de passe) est parti. */
  invitationSent?: boolean
  /** URL signée temporaire, absente si le compte n'a pas de photo. Ne pas la stocker. */
  profilePhotoUrl?: string
  /** Durée de validité de profilePhotoUrl, en secondes (300 par défaut). */
  profilePhotoUrlExpiresIn?: number
  /** RIB ou numéro mobile money. Rendu à l'administrateur seulement. */
  accountNumber?: string
  /** Banque du compte (GET /banks). Rendue à l'administrateur seulement. */
  bankId?: string
}

export interface CreateUserRequest {
  names: string
  email?: string
  phone: string
  /** Un chef d'équipe se crée avec ['AGENT', 'TEAM_LEAD'] : le champ accepte une liste. */
  role: ApiUserRole | ApiUserRole[]
  teamId?: string
  password?: string
  /** RIB ou numéro mobile money, 64 caractères au plus. Facultatif. */
  accountNumber?: string
  /** Banque choisie dans GET /banks (422 BANK_INVALID sinon). Facultative. */
  bankId?: string
}

export interface CreateTenantUserRequest extends CreateUserRequest {
  role: 'ADMIN'
}

/** Ni le rôle (PUT /users/{id}/roles) ni le mot de passe (PATCH /users/{id}/password, le sien seulement) ne se changent ici ; seuls les champs modifiés sont envoyés. */
export type UpdateUserRequest = Partial<Omit<CreateUserRequest, 'role' | 'password' | 'accountNumber' | 'bankId'>> & {
  /** `null` efface le numéro de compte. */
  accountNumber?: string | null
  /** `null` retire la banque. */
  bankId?: string | null
}

export interface UpdatePasswordRequest {
  currentPassword: string
  newPassword: string
}

export interface UserListQuery {
  cursor?: string
  limit?: number
  status?: ApiUserStatus
  role?: ApiUserRole
  teamId?: string
}

export interface UserPageResponse {
  items: UserResponse[]
  nextCursor?: string | null
}

/** Ligne refusée par l'import des matricules (rien n'est écrit tant qu'il en reste une). */
export interface MatriculeImportRejectedRow {
  /** Numéro de ligne dans le fichier, en-tête compris. */
  rowNumber: number
  reason: 'PHONE_UNREADABLE' | 'PHONE_UNKNOWN' | 'PHONE_DUPLICATED_IN_FILE' | 'MATRICULE_EMPTY' | 'MATRICULE_DUPLICATED_IN_FILE' | 'MATRICULE_ALREADY_USED' | string
  name: string
  phone: string
  matricule: string
}

/** Avertissement : l'import s'applique quand même (c'est le téléphone qui fait foi). */
export interface MatriculeImportWarning {
  rowNumber: number
  reason: 'NAME_DIFFERS' | string
  phone: string
}

/** Rapport de POST /users/matricules/import, en simulation (dryRun) comme en application. */
export interface MatriculeImportReport {
  read: number
  matched: number
  unchanged: number
  rejected: MatriculeImportRejectedRow[]
  warnings: MatriculeImportWarning[]
  /** Faux en simulation, ou si le fichier a été refusé en bloc. */
  applied: boolean
}

/** Le jeu complet des rôles est transmis, pas un delta ; OPERATOR n'est pas attribuable. */
export interface UpdateUserRolesRequest {
  roles: ApiUserRole[]
}

/** Plage d'horaires de suivi d'un superviseur général : `weekday` 1 = lundi … 7 = dimanche, heures `HH:mm` de l'entreprise. */
export interface WorkScheduleSlot {
  weekday: number
  startTime: string
  endTime: string
}

/** GET /users/{id}/work-schedule. Liste vide : le superviseur général n'est jamais suivi. */
export interface WorkScheduleResponse {
  userId?: string
  /** Fuseau de l'entreprise, dans lequel s'entendent les heures. */
  timezone: string
  slots: WorkScheduleSlot[]
  updatedAt?: string
}

/**
 * PUT /users/{id}/work-schedule : la liste complète remplace la précédente. Deux plages par jour au plus, 14 au total,
 * sans chevauchement. 400 VALIDATION_FAILED (`extensions.slot`), 409 WORK_SCHEDULE_SUBJECT_INVALID.
 */
export interface UpdateWorkScheduleRequest {
  slots: WorkScheduleSlot[]
}
