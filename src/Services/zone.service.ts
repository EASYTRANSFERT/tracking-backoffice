import { apiClient } from './api-client'
import { idempotencyHeaders } from './request-headers'

import type {
  CommuneSearchResponse,
  CreateZoneRequest,
  SetZoneGeneralSupervisorsRequest,
  UpdateZoneRequest,
  ZoneListQuery,
  ZoneLiveResponse,
  ZonePageResponse,
  ZoneResponse,
  ZoneSiteListQuery,
  ZoneTracksQuery,
  ZoneTracksResponse,
} from '@/types/zone'
import type { SitePageResponse } from '@/types/site'

/**
 * Zones de missions. Lecture : toutes pour l'administrateur, les siennes pour un superviseur général.
 * Écriture : administrateur uniquement.
 */
export const zoneService = {
  async list(query: ZoneListQuery = {}): Promise<ZonePageResponse> {
    const response = await apiClient.get<ZonePageResponse>('/zones', { params: query })
    return response.data
  },

  /** Communes de l'annuaire (2 à 100 caractères, 5 résultats au plus). Une requête par seconde au maximum. */
  async searchCommunes(query: string): Promise<CommuneSearchResponse> {
    const response = await apiClient.get<CommuneSearchResponse>('/zones/communes', { params: { query } })
    return response.data
  },

  async findOne(id: string): Promise<ZoneResponse> {
    const response = await apiClient.get<ZoneResponse>(`/zones/${id}`)
    return response.data
  },

  /** Sites de la zone, paginés comme GET /sites (une zone archivée reste consultable). */
  async listSites(id: string, query: ZoneSiteListQuery = {}): Promise<SitePageResponse> {
    const response = await apiClient.get<SitePageResponse>(`/zones/${id}/sites`, { params: query })
    return response.data
  },

  /** Position en direct des personnes dont le suivi est en cours (ADMIN). */
  async live(id: string): Promise<ZoneLiveResponse> {
    const response = await apiClient.get<ZoneLiveResponse>(`/zones/${id}/live`)
    return response.data
  },

  /** Traces d'une journée, une par plage de planning (ADMIN). Une page : voir loadZoneTracks pour `truncated`. */
  async tracks(id: string, query: ZoneTracksQuery = {}): Promise<ZoneTracksResponse> {
    const response = await apiClient.get<ZoneTracksResponse>(`/zones/${id}/tracks`, { params: query })
    return response.data
  },

  async create(payload: CreateZoneRequest): Promise<ZoneResponse> {
    const response = await apiClient.post<ZoneResponse>('/zones', payload, { headers: idempotencyHeaders() })
    return response.data
  },

  async update(id: string, payload: UpdateZoneRequest): Promise<ZoneResponse> {
    const response = await apiClient.patch<ZoneResponse>(`/zones/${id}`, payload, { headers: idempotencyHeaders() })
    return response.data
  },

  async setGeneralSupervisors(id: string, payload: SetZoneGeneralSupervisorsRequest): Promise<ZoneResponse> {
    const response = await apiClient.put<ZoneResponse>(`/zones/${id}/general-supervisors`, payload, { headers: idempotencyHeaders() })
    return response.data
  },

  /** Définitif : une zone archivée ne se rouvre pas et ses missions sortent du périmètre de ses superviseurs. */
  async archive(id: string): Promise<ZoneResponse> {
    const response = await apiClient.post<ZoneResponse>(`/zones/${id}/archive`, undefined, { headers: idempotencyHeaders() })
    return response.data
  },
}
