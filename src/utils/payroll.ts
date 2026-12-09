import { apiErrorCode, getApiErrorMessage } from '@/utils/api-error'
import { readRejectedPayload } from '@/utils/import-rejection'
import type { BankDetailsImportReport, BankKind, BankResponse, TeamPayRateResponse, TenantModule } from '@/types/payroll'

export const PAYROLL_MODULE: TenantModule = 'PAYROLL'
export const MODULE_DISABLED_CODE = 'TENANT_MODULE_DISABLED'
export const MODULE_DISABLED_MESSAGE = 'Module Paie non activé, contactez KAYBIC.'
/** Longueur maximale d'un numéro de compte (RIB ou numéro mobile money). */
export const ACCOUNT_NUMBER_MAX_LENGTH = 64

/** Le module figure-t-il dans la liste `modules` de l'entreprise ? */
export const hasModule = (modules: readonly string[] | null | undefined, module: TenantModule) => Boolean(modules?.includes(module))

/** 403 TENANT_MODULE_DISABLED : l'opérateur a coupé le module, ou ne l'a jamais activé. */
export const isModuleDisabledError = (error: unknown) => apiErrorCode(error) === MODULE_DISABLED_CODE

/** Message d'échec d'une action du module Paie ; module coupé : le message « Module Paie non activé ». */
export const payrollErrorMessage = (error: unknown, action: string) => isModuleDisabledError(error) ? MODULE_DISABLED_MESSAGE : getApiErrorMessage(error, action)

/** Corps de PUT /platform/tenants/{id}/modules après bascule d'un module : la liste complète, sans doublon. */
export function toggledModules(current: readonly TenantModule[] | undefined, module: TenantModule, enabled: boolean): TenantModule[] {
  const others = (current ?? []).filter((item) => item !== module)
  return enabled ? [...others, module] : others
}

// --- Import des coordonnées bancaires -------------------------------------------------------

const bankDetailsReasonLabels: Record<string, string> = {
  PHONE_UNREADABLE: 'Numéro de téléphone illisible',
  PHONE_UNKNOWN: 'Aucun employé avec ce numéro',
  PHONE_DUPLICATED_IN_FILE: 'Numéro présent plusieurs fois dans le fichier',
  MATRICULE_MISMATCH: 'Le matricule ne correspond pas à celui de l’employé',
  ACCOUNT_EMPTY: 'Numéro de compte vide',
  ACCOUNT_TOO_LONG: `Numéro de compte trop long (${ACCOUNT_NUMBER_MAX_LENGTH} caractères au plus)`,
  BANK_EMPTY: 'Banque non renseignée',
  BANK_UNKNOWN: 'Banque inconnue : nom ou sigle absent du catalogue',
}

/** Motif de refus d'une ligne, en français ; un motif inconnu est affiché tel quel. */
export const bankDetailsReasonLabel = (reason: string) => bankDetailsReasonLabels[reason] ?? reason

/** Rapport d'un fichier refusé en bloc (422 BANK_DETAILS_IMPORT_REJECTED) : rien n'a été modifié. */
export function readRejectedBankDetailsReport(error: unknown): BankDetailsImportReport | null {
  const candidate = readRejectedPayload<BankDetailsImportReport>(error)
  if (!candidate) return null
  return {
    read: candidate.read ?? 0,
    matched: candidate.matched ?? 0,
    unchanged: candidate.unchanged ?? 0,
    rejected: candidate.rejected as BankDetailsImportReport['rejected'],
    applied: false,
  }
}

/** Modèle à remplir : une ligne d'en-tête et les quatre colonnes attendues par l'API. */
export const BANK_DETAILS_IMPORT_TEMPLATE = 'telephone;matricule;numero de compte;banque\n+2250700000000;EMP-104;CI032 01009 002553030018 73;B.O.A\n'

// --- Taux journaliers -----------------------------------------------------------------------

export interface TeamRateRow {
  teamId: string
  teamName: string
  /** null : aucun taux fixé, la colonne C.U de la fiche de paie restera vide. */
  dailyRate: number | null
  updatedAt?: string
}

/**
 * Croise toutes les équipes (GET /teams) avec les taux fixés (GET /payroll/team-rates), qui ne
 * listent que les équipes dont le taux existe. Un taux d'une équipe disparue est ignoré.
 */
export function mergeTeamRates(teams: readonly { id: string; name: string }[], rates: readonly TeamPayRateResponse[]): TeamRateRow[] {
  const rateByTeam = new Map(rates.map((rate) => [rate.teamId, rate]))
  return teams
    .map((team) => {
      const rate = rateByTeam.get(team.id)
      return { teamId: team.id, teamName: team.name, dailyRate: rate?.dailyRate ?? null, updatedAt: rate?.updatedAt }
    })
    .sort((left, right) => left.teamName.localeCompare(right.teamName, 'fr', { sensitivity: 'base' }))
}

export const teamsWithoutRate = (rows: readonly TeamRateRow[]) => rows.filter((row) => row.dailyRate === null)

/** Taux saisi : entier positif ou nul, 10 000 000 FCFA au plus (bornes de l'API). */
export function parseDailyRate(value: string | number | null | undefined): number | null {
  const text = String(value ?? '').replace(/[\s  ]/g, '')
  if (!/^\d+$/.test(text)) return null
  const amount = Number(text)
  return amount <= 10_000_000 ? amount : null
}

const fcfa = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 })
export const formatFcfa = (amount: number) => `${fcfa.format(amount)} FCFA`

// --- Catalogue des banques ------------------------------------------------------------------

export const bankKindLabels: Record<BankKind, string> = { BANK: 'Banque', MOBILE_MONEY: 'Mobile Money' }

export type BankSelectItem =
  | { type: 'subheader'; title: string }
  | { title: string; value: string; subtitle?: string }

const bankGroups: { kind: BankKind; title: string }[] = [
  { kind: 'BANK', title: 'Banques' },
  { kind: 'MOBILE_MONEY', title: 'Mobile Money' },
]

export const bankLabel = (bank: Pick<BankResponse, 'name' | 'code'>) => bank.code && bank.code !== bank.name ? `${bank.name} (${bank.code})` : bank.name

/**
 * Options d'une liste de choix de la banque, groupées Banques puis Mobile Money et triées par nom.
 * Un groupe vide n'a pas d'en-tête.
 */
export function groupBankOptions(banks: readonly BankResponse[]): BankSelectItem[] {
  return bankGroups.flatMap(({ kind, title }) => {
    const members = banks
      .filter((bank) => bank.kind === kind)
      .sort((left, right) => left.name.localeCompare(right.name, 'fr', { sensitivity: 'base' }))
      .map((bank) => ({ title: bankLabel(bank), value: bank.id }))
    return members.length ? [{ type: 'subheader' as const, title }, ...members] : []
  })
}

/** 409 BANK_NAME_TAKEN : message à afficher sous le nom et le sigle. */
export const BANK_NAME_TAKEN_MESSAGE = 'Ce nom ou ce sigle est déjà pris par une autre banque.'
export const isBankNameTaken = (error: unknown) => apiErrorCode(error) === 'BANK_NAME_TAKEN'

// --- Coordonnées bancaires de la fiche employé ----------------------------------------------

export interface BankDetails {
  accountNumber?: string | null
  bankId?: string | null
}

const clean = (value: string | null | undefined) => value?.trim() || undefined

/** Création : seuls les champs renseignés partent ; les deux sont facultatifs. */
export function bankDetailsForCreate(input: BankDetails): { accountNumber?: string; bankId?: string } {
  const accountNumber = clean(input.accountNumber)
  const bankId = clean(input.bankId)
  return { ...(accountNumber ? { accountNumber } : {}), ...(bankId ? { bankId } : {}) }
}

/**
 * Modification (PATCH /users/{id}) : un champ inchangé ne part pas, un champ vidé part à `null`
 * pour être effacé côté serveur.
 */
export function bankDetailsChanges(current: BankDetails, next: BankDetails): { accountNumber?: string | null; bankId?: string | null } {
  const changes: { accountNumber?: string | null; bankId?: string | null } = {}
  for (const key of ['accountNumber', 'bankId'] as const) {
    const before = clean(current[key])
    const after = clean(next[key])
    if (before !== after) changes[key] = after ?? null
  }
  return changes
}

/** Nom du fichier lu dans Content-Disposition (`filename*=UTF-8''…` ou `filename="…"`), ou null. */
export function filenameFromDisposition(header: string | null | undefined): string | null {
  if (!header) return null
  const extended = /filename\*\s*=\s*(?:UTF-8'')?([^;]+)/i.exec(header)?.[1]
  if (extended) {
    try { return decodeURIComponent(extended.trim().replace(/^"|"$/g, '')) } catch { /* nom brut ci-dessous */ }
  }
  return /filename\s*=\s*"?([^";]+)"?/i.exec(header)?.[1]?.trim() || null
}
