import { isAxiosError } from 'axios'

import { apiErrorCode, getApiErrorMessage } from '@/utils/api-error'
import { readRejectedPayload } from '@/utils/import-rejection'
import { roleLabels } from '@/utils/user-role'
import type { EmployeeImportProblem, EmployeeImportReport, EmployeeRequiredColumn, ImportedEmployee } from '@/types/employee-import'

export const EMPLOYEE_IMPORT_MAX_BYTES = 2 * 1024 * 1024
export const EMPLOYEE_IMPORT_ACCEPT = '.xlsx,.csv'
export const FILE_TOO_LARGE_MESSAGE = 'Fichier trop volumineux : 2 Mo et 5 000 lignes maximum'

/** EMAIL_UNAVAILABLE reste neutre : il ne doit pas laisser entendre que l'adresse existe dans une autre entreprise. */
export const REJECTION_LABELS = {
  NAME_MISSING: 'Nom ou prénoms manquants',
  NAME_TOO_LONG: 'Nom complet trop long (100 caractères maximum)',
  PHONE_UNREADABLE: 'Numéro de téléphone absent ou invalide',
  PHONE_DUPLICATED_IN_FILE: 'Numéro déjà présent plus haut dans le fichier',
  PHONE_ALREADY_USED: 'Numéro déjà utilisé par un employé',
  ROLE_EMPTY: 'Fonction manquante',
  ROLE_UNKNOWN: 'Fonction non reconnue',
  ROLE_NOT_ASSIGNABLE: 'Cette fonction ne peut pas être attribuée par cet import',
  ROLE_MODULE_DISABLED: "Le module Zones et suivi en direct n'est pas activé",
  EMAIL_INVALID: 'Adresse e-mail invalide',
  EMAIL_REQUIRED: 'Adresse e-mail obligatoire pour cette fonction',
  EMAIL_DUPLICATED_IN_FILE: 'Adresse e-mail déjà présente plus haut dans le fichier',
  EMAIL_UNAVAILABLE: 'Cette adresse e-mail ne peut pas être utilisée',
  TEAM_UNKNOWN: "Équipe introuvable : créez-la, ou ajoutez son chef d'équipe au fichier",
  TEAM_AMBIGUOUS: 'Plusieurs équipes correspondent à ce nom : écrivez le nom exact',
  TEAM_LEAD_AMBIGUOUS: "Plusieurs chefs d'équipe pour cette nouvelle équipe : gardez-en un seul",
  TEAM_NAME_TOO_LONG: "Nom d'équipe trop long (100 caractères maximum)",
  TEAM_OUT_OF_SCOPE: "Cette équipe n'est pas dans votre périmètre",
  MATRICULE_TOO_LONG: 'Matricule trop long (32 caractères maximum)',
  MATRICULE_DUPLICATED_IN_FILE: 'Matricule déjà présent plus haut dans le fichier',
  MATRICULE_ALREADY_USED: 'Matricule déjà attribué',
} as const

/** Un motif inconnu (API plus récente) est affiché tel quel. */
export const rejectionLabel = (reason: string) => (REJECTION_LABELS as Record<string, string>)[reason] ?? reason

const COLUMN_LABELS: Record<EmployeeRequiredColumn, string> = { lastName: 'Nom', firstName: 'Prénoms', phone: 'Téléphone', role: 'Fonction' }
export const columnLabel = (column: string) => (COLUMN_LABELS as Record<string, string>)[column] ?? column

export const importedRoleLabels: Record<ImportedEmployee['role'], string> = {
  AGENT: roleLabels.agent, TEAM_LEAD: roleLabels.teamLeader, SUPERVISOR: roleLabels.supervisor, GENERAL_SUPERVISOR: roleLabels.generalSupervisor,
}

/** Contrôle avant l'envoi : extension et taille. Renvoie le message à afficher, ou null si le fichier peut partir. */
export function employeeFileProblem(file: Pick<File, 'name' | 'size'>): string | null {
  if (!/\.(xlsx|csv)$/i.test(file.name)) return 'Format non pris en charge : choisissez un fichier .xlsx ou .csv'
  if (file.size > EMPLOYEE_IMPORT_MAX_BYTES) return FILE_TOO_LARGE_MESSAGE
  if (!file.size) return 'Ce fichier est vide'
  return null
}

/** Rapport d'un fichier refusé en bloc (422 EMPLOYEE_IMPORT_REJECTED) : l'API n'y joint que read, valid et rejected. */
export function readRejectedEmployeeReport(error: unknown): EmployeeImportReport | null {
  const candidate = readRejectedPayload<EmployeeImportReport>(error)
  if (!candidate) return null
  return {
    read: candidate.read ?? 0,
    valid: candidate.valid ?? 0,
    rejected: candidate.rejected as EmployeeImportReport['rejected'],
    teamsToCreate: [],
    applied: false,
    created: [],
    invitationsSent: 0,
    invitationsFailed: [],
  }
}

const CONFLICT_CODES = ['USER_PHONE_TAKEN', 'USER_EMAIL_TAKEN', 'USER_MATRICULE_TAKEN', 'TEAM_NAME_TAKEN']

/** Valeur prise entre l'aperçu et l'import par une autre création : rien n'est créé, l'aperçu est à refaire. */
export const isImportConflict = (error: unknown) => CONFLICT_CODES.includes(apiErrorCode(error) ?? '')

/** Sans réponse de l'API, ou sur une erreur 5xx, on ne sait pas si l'import a eu lieu. */
export const isImportOutcomeUnknown = (error: unknown) =>
  isAxiosError(error) && (!error.response || error.response.status >= 500)

/**
 * Message d'un appel refusé. On se fie au statut HTTP, pas au champ `status` du corps :
 * TENANT_STATUS_CONFLICT y écrit le statut de l'entreprise.
 */
export function employeeImportErrorMessage(error: unknown, action: string): string {
  if (!isAxiosError<EmployeeImportProblem>(error) || !error.response) return getApiErrorMessage(error, action)
  const { status, data } = error.response
  const code = apiErrorCode(error)
  const detail = data?.detail?.trim()

  if (status === 413) return FILE_TOO_LARGE_MESSAGE
  if (status === 403 && code === 'FORBIDDEN') return "Vous n'avez pas le droit d'importer des employés"
  if (status === 404 && code === 'NOT_FOUND') return 'Entreprise introuvable'
  if (code === 'EMPLOYEE_IMPORT_FILE_INVALID') {
    // Le `detail` cite alors les noms techniques des colonnes : on les donne en français.
    if (data.missing?.length) return `${data.missing.length > 1 ? 'Colonnes introuvables' : 'Colonne introuvable'} dans la première ligne du fichier : ${data.missing.map(columnLabel).join(', ')}`
    if (detail) return detail
  }
  if (code === 'TENANT_STATUS_CONFLICT') return detail || 'Le contrat de cette entreprise est résilié : aucun employé ne peut y être créé.'
  if (isImportConflict(error) && detail) return detail
  return getApiErrorMessage(error, action)
}
