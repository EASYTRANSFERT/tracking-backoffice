/** Modules optionnels d'une entreprise, activés par l'opérateur KAYBIC (PUT /platform/tenants/{id}/modules). */
export type TenantModule = 'PAYROLL'

export interface SetTenantModulesRequest {
  /** Jeu complet des modules activés ; vide pour tous les couper. */
  modules: TenantModule[]
}

/** Nature d'un établissement de paiement. */
export type BankKind = 'BANK' | 'MOBILE_MONEY'
export type BankStatus = 'ACTIVE' | 'ARCHIVED'

/** Banque ou opérateur mobile money du catalogue de la plateforme. */
export interface BankResponse {
  id: string
  name: string
  /** Sigle, repris dans la colonne BANQUES de la fiche de paie. */
  code: string
  kind: BankKind
  /** ISO 3166-1 alpha-2. */
  country: string
  status: BankStatus
  createdAt: string
  updatedAt: string
}

export interface BankListResponse {
  items: BankResponse[]
}

export interface BankListQuery {
  kind?: BankKind
  /** Actives par défaut ; ARCHIVED pour l'onglet des archivées (opérateur seulement). */
  status?: BankStatus
}

/** POST /platform/banks. Nom et sigle uniques (409 BANK_NAME_TAKEN). */
export interface CreateBankRequest {
  name: string
  code: string
  kind: BankKind
  country?: string
}

export type UpdateBankRequest = Partial<CreateBankRequest>

/** Taux journalier d'une équipe : colonne « C.U » de la fiche de paie, en FCFA. */
export interface TeamPayRateResponse {
  teamId: string
  teamName?: string
  dailyRate: number
  currency: string
  updatedAt: string
}

export interface TeamPayRateListResponse {
  items: TeamPayRateResponse[]
}

export interface SetTeamPayRateRequest {
  dailyRate: number
}

export type BankDetailsRejectionReason =
  | 'PHONE_UNREADABLE'
  | 'PHONE_UNKNOWN'
  | 'PHONE_DUPLICATED_IN_FILE'
  | 'MATRICULE_MISMATCH'
  | 'ACCOUNT_EMPTY'
  | 'ACCOUNT_TOO_LONG'
  | 'BANK_EMPTY'
  | 'BANK_UNKNOWN'

/** Ligne refusée par l'import des coordonnées bancaires. */
export interface BankDetailsRejectedRow {
  /** Numéro de ligne dans le fichier, en-tête compris. */
  rowNumber: number
  reason: BankDetailsRejectionReason | (string & {})
  phone: string
  matricule: string
  accountNumber: string
  bank: string
}

/** Rapport de POST /payroll/bank-details/import, en simulation (dryRun) comme en application. */
export interface BankDetailsImportReport {
  read: number
  matched: number
  unchanged: number
  rejected: BankDetailsRejectedRow[]
  /** Faux en simulation, ou si le fichier a été refusé en bloc. */
  applied: boolean
}

/** Fichier téléchargé : contenu et nom proposé par le serveur. */
export interface DownloadedFile {
  blob: Blob
  filename: string
}
