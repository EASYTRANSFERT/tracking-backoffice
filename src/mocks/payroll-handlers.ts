import { http, HttpResponse } from 'msw'

import { MOCK_MODULES_TENANT_ID, tenantModuleDisabledResponse } from '@/mocks/tenant-module-mock'
import { isTenantModule } from '@/utils/tenant-modules'
import type { BankDetailsImportReport, BankDetailsRejectedRow, BankResponse, CreateBankRequest, TeamPayRateResponse, UpdateBankRequest } from '@/types/payroll'
import type { PeriodResponse } from '@/types/period'
import type { TenantResponse } from '@/types/platform'
import type { TeamResponse } from '@/types/team'
import type { UserResponse } from '@/types/user'

type Problem = (status: number, code: string, detail: string) => Response

/** Entreprise de l'administrateur de démonstration : c'est elle qui a le module Paie (src/stores/auth.store.ts). */
export const MOCK_PAYROLL_TENANT_ID = MOCK_MODULES_TENANT_ID

const now = () => new Date().toISOString()
const created = '2026-11-02T08:00:00.000Z'
const bank = (id: string, name: string, code: string, kind: BankResponse['kind'], status: BankResponse['status'] = 'ACTIVE'): BankResponse => ({ id, name, code, kind, country: 'CI', status, createdAt: created, updatedAt: created })

const banks: BankResponse[] = [
  bank('bnk_mock_boa', 'Bank of Africa', 'B.O.A', 'BANK'),
  bank('bnk_mock_sgci', 'Société Générale Côte d’Ivoire', 'SGCI', 'BANK'),
  bank('bnk_mock_eco', 'Ecobank', 'ECO', 'BANK'),
  bank('bnk_mock_nsia', 'NSIA Banque', 'NSIA', 'BANK'),
  bank('bnk_mock_bicici', 'BICICI', 'BICICI', 'BANK', 'ARCHIVED'),
  bank('bnk_mock_om', 'Orange Money', 'OM', 'MOBILE_MONEY'),
  bank('bnk_mock_mtn', 'MTN Mobile Money', 'MOMO', 'MOBILE_MONEY'),
  bank('bnk_mock_wave', 'Wave', 'WAVE', 'MOBILE_MONEY'),
]
const rates: TeamPayRateResponse[] = [
  { teamId: 'team-1', teamName: 'Équipe Nord', dailyRate: 5000, currency: 'XOF', updatedAt: '2026-11-20T08:00:00.000Z' },
]

/** Nom et sigle ramenés à leurs lettres et chiffres, en minuscules, comme le serveur. */
const matchKey = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/gi, '').toLowerCase()
const normalizePhone = (value: string) => value.replace(/[\s().-]/g, '')
/** Banque active du catalogue, ou undefined : sert à la fiche employé (422 BANK_INVALID). */
export const findActiveMockBank = (id: string) => banks.find((item) => item.id === id && item.status === 'ACTIVE')

interface PayrollMockContext {
  tenants: () => TenantResponse[]
  users: () => UserResponse[]
  teams: () => TeamResponse[]
  periods: () => PeriodResponse[]
}

/** Catalogue des banques (opérateur et administrateur) et module Paie de l'administrateur. */
export function payrollHandlers(api: (path: string) => string, problem: Problem, context: PayrollMockContext) {
  const moduleDisabled = () => {
    const tenant = context.tenants().find((item) => item.id === MOCK_PAYROLL_TENANT_ID)
    return tenant?.modules?.includes('PAYROLL') ? null : tenantModuleDisabledResponse('PAYROLL')
  }
  const nameClash = (name: string, code: string, exceptId?: string) => {
    const keys = new Set([matchKey(name), matchKey(code)])
    return banks.find((item) => item.id !== exceptId && [matchKey(item.name), matchKey(item.code)].some((key) => keys.has(key)))
  }
  const sortByName = (list: BankResponse[]) => [...list].sort((left, right) => left.name.localeCompare(right.name, 'fr'))

  return [
    // --- Modules de l'entreprise ---
    http.put(api('/platform/tenants/:id/modules'), async ({ params, request }) => {
      const tenant = context.tenants().find((item) => item.id === String(params.id))
      if (!tenant) return problem(404, 'NOT_FOUND', 'L’entreprise demandée n’existe pas.')
      const { modules } = (await request.json()) as { modules: string[] }
      // La liste remplace l'existante : un module absent est coupé (le back-office envoie toujours la liste complète).
      if (!Array.isArray(modules) || modules.some((module) => !isTenantModule(module))) return problem(400, 'VALIDATION_FAILED', 'Module inconnu.')
      Object.assign(tenant, { modules: [...new Set(modules)].sort(), updatedAt: now() })
      return HttpResponse.json(tenant)
    }),

    // --- Catalogue des banques : opérateur ---
    http.get(api('/platform/banks'), ({ request }) => {
      const query = new URL(request.url).searchParams
      const status = query.get('status') ?? 'ACTIVE'
      const kind = query.get('kind')
      return HttpResponse.json({ items: sortByName(banks.filter((item) => item.status === status && (!kind || item.kind === kind))) })
    }),
    http.post(api('/platform/banks'), async ({ request }) => {
      const payload = (await request.json()) as CreateBankRequest
      const clash = nameClash(payload.name, payload.code)
      if (clash) return problem(409, 'BANK_NAME_TAKEN', `« ${clash.name} » porte déjà ce nom ou ce sigle.`)
      const item: BankResponse = { ...bank(`bnk_mock_${Date.now()}`, payload.name, payload.code, payload.kind), country: (payload.country ?? 'CI').toUpperCase(), createdAt: now(), updatedAt: now() }
      banks.push(item)
      return HttpResponse.json(item, { status: 201 })
    }),
    http.patch(api('/platform/banks/:id'), async ({ params, request }) => {
      const item = banks.find((entry) => entry.id === String(params.id))
      if (!item) return problem(404, 'NOT_FOUND', 'Banque introuvable.')
      const payload = (await request.json()) as UpdateBankRequest
      const clash = nameClash(payload.name ?? item.name, payload.code ?? item.code, item.id)
      if (clash) return problem(409, 'BANK_NAME_TAKEN', `« ${clash.name} » porte déjà ce nom ou ce sigle.`)
      Object.assign(item, payload, { updatedAt: now() })
      return HttpResponse.json(item)
    }),
    ...(['archive', 'restore'] as const).map((action) => http.post(api(`/platform/banks/:id/${action}`), ({ params }) => {
      const item = banks.find((entry) => entry.id === String(params.id))
      if (!item) return problem(404, 'NOT_FOUND', 'Banque introuvable.')
      Object.assign(item, { status: action === 'archive' ? 'ARCHIVED' : 'ACTIVE', updatedAt: now() })
      return HttpResponse.json(item)
    })),

    // --- Catalogue des banques : administrateur (sans le module) ---
    http.get(api('/banks'), () => HttpResponse.json({ items: sortByName(banks.filter((item) => item.status === 'ACTIVE')) })),

    // --- Module Paie ---
    http.get(api('/payroll/team-rates'), () => moduleDisabled() ?? HttpResponse.json({ items: rates })),
    http.put(api('/payroll/team-rates/:teamId'), async ({ params, request }) => {
      const refusal = moduleDisabled()
      if (refusal) return refusal
      const team = context.teams().find((item) => item.id === String(params.teamId))
      if (!team) return problem(404, 'NOT_FOUND', 'Équipe introuvable.')
      const { dailyRate } = (await request.json()) as { dailyRate: number }
      if (!Number.isInteger(dailyRate) || dailyRate < 0 || dailyRate > 10_000_000) return problem(400, 'VALIDATION_FAILED', 'Le taux doit être un montant entier en FCFA.')
      const rate: TeamPayRateResponse = { teamId: team.id, teamName: team.name, dailyRate, currency: 'XOF', updatedAt: now() }
      const index = rates.findIndex((item) => item.teamId === team.id)
      if (index >= 0) rates[index] = rate
      else rates.push(rate)
      return HttpResponse.json(rate)
    }),
    http.get(api('/payroll/periods/:periodId/sheet'), ({ params }) => {
      const refusal = moduleDisabled()
      if (refusal) return refusal
      const period = context.periods().find((item) => item.id === String(params.periodId))
      if (!period) return problem(404, 'NOT_FOUND', 'Période introuvable.')
      const filename = `fiche-de-paie-${period.teamId ?? 'equipe'}-${period.from}.xlsx`
      return new HttpResponse('fiche de paie de démonstration', {
        headers: {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Access-Control-Expose-Headers': 'Content-Disposition',
        },
      })
    }),

    // Import des comptes : en mode démo, seul le CSV est lu (téléphone ; matricule ; numéro de compte ; banque).
    http.post(api('/payroll/bank-details/import'), async ({ request }) => {
      const refusal = moduleDisabled()
      if (refusal) return refusal
      const dryRun = new URL(request.url).searchParams.get('dryRun') === 'true'
      const file = (await request.formData()).get('file')
      // Pas d'instanceof File : la classe File de l'environnement de test n'est pas celle de MSW.
      if (!file || typeof file === 'string') return problem(400, 'BANK_DETAILS_IMPORT_FILE_INVALID', 'Aucun fichier reçu. Déposez le classeur sous le champ « file » d’un envoi multipart.')
      if (!file.name.toLowerCase().endsWith('.csv')) return problem(400, 'BANK_DETAILS_IMPORT_FILE_INVALID', 'En mode démonstration, seul un fichier CSV peut être lu.')
      const lines = (await file.text()).replace(/^﻿/, '').split(/\r?\n/).filter((line) => line.trim())
      if (lines.length < 2) return problem(400, 'BANK_DETAILS_IMPORT_FILE_INVALID', 'Le fichier ne contient aucune ligne de données.')

      const users = context.users()
      const report: BankDetailsImportReport = { read: lines.length - 1, matched: 0, unchanged: 0, rejected: [], applied: false }
      const changes: { user: UserResponse; accountNumber: string; bankId: string }[] = []
      const seen = new Set<string>()
      lines.slice(1).forEach((line, index) => {
        const [phone = '', matricule = '', accountNumber = '', bankName = ''] = line.split(/[;,\t]/).map((cell) => cell.trim())
        const row: Omit<BankDetailsRejectedRow, 'reason'> = { rowNumber: index + 2, phone, matricule, accountNumber, bank: bankName }
        const reject = (reason: BankDetailsRejectedRow['reason']) => { report.rejected.push({ ...row, reason }) }
        const normalized = normalizePhone(phone)
        if (!/^\+?\d{8,15}$/.test(normalized)) return reject('PHONE_UNREADABLE')
        if (seen.has(normalized)) return reject('PHONE_DUPLICATED_IN_FILE')
        seen.add(normalized)
        const user = users.find((item) => normalizePhone(item.phone) === normalized)
        if (!user) return reject('PHONE_UNKNOWN')
        if (matricule && matricule !== user.matricule) return reject('MATRICULE_MISMATCH')
        if (!accountNumber) return reject('ACCOUNT_EMPTY')
        if (accountNumber.length > 64) return reject('ACCOUNT_TOO_LONG')
        if (!bankName) return reject('BANK_EMPTY')
        const match = banks.find((item) => item.status === 'ACTIVE' && [matchKey(item.name), matchKey(item.code)].includes(matchKey(bankName)))
        if (!match) return reject('BANK_UNKNOWN')
        if (user.accountNumber === accountNumber && user.bankId === match.id) report.unchanged += 1
        else changes.push({ user, accountNumber, bankId: match.id })
      })
      report.matched = changes.length

      // Tout ou rien : au moindre refus, rien n'est modifié (422, rapport à la racine du problem details).
      if (report.rejected.length && !dryRun) {
        const { read, matched, rejected } = report
        return HttpResponse.json(
          { title: 'BANK_DETAILS_IMPORT_REJECTED', status: 422, code: 'BANK_DETAILS_IMPORT_REJECTED', detail: 'Aucune coordonnée bancaire n’a été modifiée : corrigez les lignes signalées et redéposez le fichier.', read, matched, rejected },
          { status: 422, headers: { 'Content-Type': 'application/problem+json' } },
        )
      }
      if (!dryRun) {
        for (const change of changes) Object.assign(change.user, { accountNumber: change.accountNumber, bankId: change.bankId, updatedAt: now() })
      }
      return HttpResponse.json({ ...report, applied: !dryRun })
    }),
  ]
}
