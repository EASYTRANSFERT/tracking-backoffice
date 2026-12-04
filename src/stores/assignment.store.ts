import { computed, ref } from 'vue'
import { defineStore } from 'pinia'

import { startOfWeek, weekRange } from '@/Components/sites/site-schedule'
import { assignmentService } from '@/Services/assignment.service'
import { siteService } from '@/Services/site.service'
import { mapSite } from '@/stores/mappers'
import { useAdministratorStore } from '@/stores/administrator.store'
import { readRejectedAssignmentReport } from '@/utils/assignment-import'
import { listAllPages } from '@/utils/pagination'
import type { EnterpriseUser, Site } from '@/types/administrator'
import type { AssignmentImportReport, AssignmentResponse, AssignmentSlot, ReassignAssignmentRequest, UpdateAssignmentRequest } from '@/types/assignment'

/** Planning d'un site : les membres de son équipe en lignes, les jours de la semaine en colonnes. */
export const useAssignmentStore = defineStore('assignment', () => {
  const siteId = ref<string | null>(null)
  const weekStart = ref(startOfWeek())
  const assignments = ref<AssignmentResponse[]>([])
  const members = ref<EnterpriseUser[]>([])
  /** Sites de l'équipe du site affiché : destinations possibles d'une réaffectation. */
  const teamSites = ref<Site[]>([])
  const isLoading = ref(false)
  const isSaving = ref(false)

  /**
   * Créneaux du site affiché indexés par agent puis par journée : les planifiés, et ceux annulés par une
   * réaffectation (gardés pour suivre le lien vers le nouveau site). Une simple annulation n'est pas montrée.
   */
  const byMemberAndDay = computed(() => {
    const grid: Record<string, Record<string, AssignmentResponse[]>> = {}
    for (const assignment of assignments.value) {
      if (assignment.siteId !== siteId.value) continue
      if (assignment.status !== 'PLANNED' && !assignment.reassignedToId) continue
      const days = (grid[assignment.userId] ??= {})
      ;(days[assignment.day] ??= []).push(assignment)
    }
    return grid
  })

  /** Seuls les agents de l'équipe du site peuvent y être planifiés. */
  async function loadTeamMembers(teamId: string) {
    members.value = await useAdministratorStore().listTeamMembers(teamId)
  }

  /** Sites actifs de l'équipe, sans doublon. */
  async function loadTeamSites(teamId: string) {
    const items = await listAllPages((page) => siteService.list({ ...page, teamId }))
    const unique = [...new Map(items.map((site) => [site.id, mapSite(site)])).values()]
    teamSites.value = unique.filter((site) => site.status !== 'inactive')
  }

  /** Créneau déjà chargé, sinon lu auprès de l'API (lien vers un créneau d'un autre site ou d'une autre semaine). */
  async function findAssignment(id: string) {
    return assignments.value.find((item) => item.id === id) ?? assignmentService.findOne(id)
  }


  async function loadWeek(nextSiteId: string, nextWeekStart = weekStart.value) {
    siteId.value = nextSiteId
    weekStart.value = nextWeekStart
    isLoading.value = true
    try {
      const range = weekRange(nextWeekStart)
      // Tous statuts : un créneau annulé par une réaffectation reste visible dans la grille (voir byMemberAndDay).
      const items = await listAllPages((page) => assignmentService.list({ ...page, siteId: nextSiteId, ...range }))
      // Ignore une réponse arrivée après un changement de semaine ou de site.
      if (siteId.value === nextSiteId && weekStart.value === nextWeekStart) assignments.value = items
    } finally {
      isLoading.value = false
    }
  }

  async function reload() {
    if (siteId.value) await loadWeek(siteId.value, weekStart.value)
  }

  async function plan(userIds: string[], slots: AssignmentSlot[]) {
    if (!siteId.value) throw new Error('Aucun site sélectionné.')
    isSaving.value = true
    try {
      const result = await assignmentService.create({ siteId: siteId.value, userIds, slots })
      await reload()
      return result.count
    } finally {
      isSaving.value = false
    }
  }

  async function reschedule(id: string, slot: AssignmentSlot) {
    isSaving.value = true
    try {
      const current = assignments.value.find((assignment) => assignment.id === id)
      const sameInstant = (a: string, b?: string) => b !== undefined && new Date(a).getTime() === new Date(b).getTime()
      const changes: UpdateAssignmentRequest = {}
      if (!sameInstant(slot.startAt, current?.startAt)) changes.startAt = slot.startAt
      if (!sameInstant(slot.endAt, current?.endAt)) changes.endAt = slot.endAt
      if (current && !Object.keys(changes).length) return current
      const updated = await assignmentService.update(id, changes)
      await reload()
      return updated
    } finally {
      isSaving.value = false
    }
  }

  async function cancel(id: string) {
    isSaving.value = true
    try {
      await assignmentService.cancel(id)
      assignments.value = assignments.value.filter((item) => item.id !== id)
    } finally {
      isSaving.value = false
    }
  }

  /** Après succès, l'ancien créneau est remplacé par `previous` et `next` rejoint le planning. */
  async function reassign(id: string, payload: ReassignAssignmentRequest) {
    isSaving.value = true
    try {
      const result = await assignmentService.reassign(id, payload)
      assignments.value = [
        ...assignments.value.filter((item) => item.id !== result.previous.id && item.id !== result.next.id),
        result.previous,
        result.next,
      ]
      return result
    } finally {
      isSaving.value = false
    }
  }

  /**
   * Import d'un classeur : simulation (dryRun) puis application. Un fichier refusé (422)
   * renvoie quand même son rapport ligne par ligne, pour l'afficher.
   */
  async function importFile(file: File, dryRun: boolean): Promise<AssignmentImportReport> {
    try {
      const report = await assignmentService.importFile(file, dryRun)
      if (report.applied) await reload()
      return report
    } catch (error) {
      const report = readRejectedAssignmentReport(error)
      if (report) return report
      throw error
    }
  }

  return {
    siteId, weekStart, assignments, members, teamSites, isLoading, isSaving, byMemberAndDay,
    loadTeamMembers, loadTeamSites, findAssignment, loadWeek, reload, plan, reschedule, cancel, reassign, importFile,
  }
})
