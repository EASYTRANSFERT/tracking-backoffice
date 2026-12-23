import type { REJECTION_LABELS } from '@/utils/employee-import'
import type { ApiProblemDetails } from '@/types/api'

export type EmployeeRejectionReason = keyof typeof REJECTION_LABELS

/** Colonnes obligatoires, telles que l'API les nomme dans `missing`. */
export type EmployeeRequiredColumn = 'lastName' | 'firstName' | 'phone' | 'role'

/** Ligne refusée : rien n'est créé tant qu'il en reste une. Les valeurs sont celles écrites dans le fichier. */
export interface EmployeeRejection {
  /** Numéro de ligne dans Excel, en-tête compris. */
  rowNumber: number
  /** Un seul motif par ligne : d'autres erreurs peuvent apparaître après correction. */
  reason: EmployeeRejectionReason
  lastName: string
  firstName: string
  phone: string
  role: string
  team: string
}

export interface ImportedEmployee {
  rowNumber: number
  userId: string
  matricule: string
  /** Prénoms puis nom. */
  names: string
  role: 'AGENT' | 'TEAM_LEAD' | 'SUPERVISOR' | 'GENERAL_SUPERVISOR'
  teamId?: string
  /** Agent ou chef d'équipe : créé sans photo, à déposer ensuite. */
  photoRequired: boolean
}

/** Rapport de POST …/users/import, en aperçu (dryRun) comme à l'import réel. */
export interface EmployeeImportReport {
  read: number
  valid: number
  rejected: EmployeeRejection[]
  teamsToCreate: string[]
  /** Faux en aperçu, ou si le fichier a été refusé en bloc. */
  applied: boolean
  /** Vide en aperçu. */
  created: ImportedEmployee[]
  invitationsSent: number
  /** Identifiants des comptes dont l'invitation n'est pas partie. */
  invitationsFailed: string[]
}

/** Erreur de l'import : l'API range ses champs supplémentaires à la racine du problem details. */
export interface EmployeeImportProblem extends ApiProblemDetails {
  requestId?: string
  read?: number
  valid?: number
  /** 422 EMPLOYEE_IMPORT_REJECTED. */
  rejected?: EmployeeRejection[]
  /** 400 : colonnes obligatoires absentes de l'en-tête. */
  missing?: string[]
  /** 413 : nombre de lignes du fichier. */
  rows?: number
}
