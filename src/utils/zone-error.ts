import { apiCodeMessage, getApiErrorMessage } from '@/utils/api-error'

/** Refus métier des zones, et d'une mission rattachée à une zone. */
export const zoneRefusals: Record<string, string> = {
  ZONE_NAME_TAKEN: 'Une zone porte déjà ce nom : choisissez-en un autre.',
  ZONE_SUPERVISOR_INVALID: 'Chaque superviseur choisi doit être un compte non désactivé portant le rôle Superviseur général.',
  ZONE_ARCHIVED: 'Cette zone est archivée : elle ne peut plus être modifiée ni recevoir de mission.',
}

/** Message français d'une erreur sur une zone : le refus connu, sinon « <action> : <explication de l'API> ». */
export const zoneErrorMessage = (error: unknown, action: string) =>
  apiCodeMessage(error, zoneRefusals) ?? getApiErrorMessage(error, action)
