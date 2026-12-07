import { AxiosError } from 'axios'
import { describe, expect, it } from 'vitest'

import { mapSite } from '@/stores/mappers'
import {
  createGeometry, distanceToPathM, geometryProblem, hasEnoughPoints, pathLengthM, sectionCorridor,
  sectionProblem, siteKindOf, toleranceLabel, updateGeometry,
} from '@/utils/site-geometry'
import { siteGeometryError } from '@/utils/site-geometry-error'
import type { SiteResponse } from '@/types/site'

const start = { latitude: 5.3401, longitude: -4.0712 }
const middle = { latitude: 5.3409, longitude: -4.0698 }
const end = { latitude: 5.3416, longitude: -4.0681 }
const triangle = [start, middle, { latitude: 5.3395, longitude: -4.0690 }]

const response = (overrides: Partial<SiteResponse>): SiteResponse => ({
  id: 'sit_1', name: 'Voie Siporex', radiusM: 50, status: 'ACTIVE', createdAt: '', updatedAt: '', ...overrides,
})
const badRequest = (data: object) => new AxiosError('bad request', 'ERR_BAD_REQUEST', undefined, undefined, { status: 400, data } as never)

describe('type de site', () => {
  it('reads kind, falling back to a surface for older responses or a section without path', () => {
    expect(siteKindOf({ kind: 'SECTION', path: [start, end] })).toBe('SECTION')
    expect(siteKindOf({})).toBe('AREA')
    expect(siteKindOf({ kind: 'SECTION' })).toBe('AREA')
  })

  it('needs 3 points for a zone and 2 for a section', () => {
    expect(hasEnoughPoints('AREA', 2)).toBe(false)
    expect(hasEnoughPoints('AREA', 3)).toBe(true)
    expect(hasEnoughPoints('SECTION', 1)).toBe(false)
    expect(hasEnoughPoints('SECTION', 2)).toBe(true)
  })

  it('labels the tolerance by kind', () => {
    expect(toleranceLabel('AREA')).toBe('Tolérance autour de la zone (m)')
    expect(toleranceLabel('SECTION')).toBe('Largeur admise de chaque côté du tracé (m)')
  })
})

describe('validation d’un tronçon', () => {
  it('accepts two distinct points', () => {
    expect(sectionProblem([start, end])).toBeNull()
    expect(pathLengthM([start, end])).toBeGreaterThan(200)
  })

  it('refuses a single point, coincident points and a path under one metre', () => {
    expect(sectionProblem([start])).toMatch(/au moins 2 points/)
    expect(sectionProblem([start, { ...start }])).toMatch(/confondus/)
    expect(sectionProblem([start, { latitude: start.latitude + 0.000001, longitude: start.longitude }])).toMatch(/confondus/)
  })
})

describe('corps de requête', () => {
  it('sends area for a zone and path for a section on creation, in the same order', () => {
    expect(createGeometry('AREA', triangle)).toEqual({ kind: 'AREA', area: triangle })
    const withAddress = { ...start, address: 'Départ' }
    const body = createGeometry('SECTION', [withAddress, end])
    expect(body).toEqual({ kind: 'SECTION', path: [start, end] })
    expect(body).not.toHaveProperty('area')
  })

  it('sends only the field of the kind on update, never kind, and nothing when unchanged', () => {
    expect(updateGeometry('SECTION', [start, middle, end], [start, end])).toEqual({ path: [start, middle, end] })
    expect(updateGeometry('AREA', triangle, [])).toEqual({ area: triangle })
    expect(updateGeometry('SECTION', [start, end], [start, end])).toEqual({})
    expect(updateGeometry('SECTION', [start], [start, end])).toEqual({})
    expect(updateGeometry('AREA', [start, end], triangle)).toEqual({})
  })
})

describe('contrôles de l’API (handlers MSW)', () => {
  it('refuses the wrong field for the kind and a missing field on creation', () => {
    expect(geometryProblem('SECTION', { area: triangle })).toMatchObject({ field: 'area' })
    expect(geometryProblem('AREA', { path: [start, end] })).toMatchObject({ field: 'path' })
    expect(geometryProblem('SECTION', {})).toMatchObject({ field: 'path' })
    expect(geometryProblem('AREA', {})).toMatchObject({ field: 'area' })
    expect(geometryProblem('SECTION', {}, 'update')).toBeNull()
  })

  it('refuses a section of one point and a zone of two', () => {
    expect(geometryProblem('SECTION', { path: [start] })).toMatchObject({ field: 'path' })
    expect(geometryProblem('AREA', { area: [start, end] })).toMatchObject({ field: 'area' })
    expect(geometryProblem('SECTION', { path: [start, end] })).toBeNull()
    expect(geometryProblem('AREA', { area: triangle })).toBeNull()
  })
})

describe('erreur de géométrie de l’API', () => {
  it('returns the detail of a 400 on area or path', () => {
    const error = badRequest({ code: 'VALIDATION_FAILED', detail: 'Le tronçon doit mesurer au moins un mètre.', extensions: { field: 'path' } })
    expect(siteGeometryError(error)).toBe('Le tronçon doit mesurer au moins un mètre.')
  })

  it('ignores other fields and other errors', () => {
    expect(siteGeometryError(badRequest({ code: 'VALIDATION_FAILED', detail: 'Nom requis.', extensions: { field: 'name' } }))).toBeNull()
    expect(siteGeometryError(new Error('boom'))).toBeNull()
  })
})

describe('mapSite', () => {
  it('keeps the path of a section in order and its kind', () => {
    const site = mapSite(response({ kind: 'SECTION', path: [start, middle, end] }))
    expect(site.kind).toBe('SECTION')
    expect(site.points?.map(({ latitude, longitude }) => ({ latitude, longitude }))).toEqual([start, middle, end])
    expect(site.latitude).toBe(start.latitude.toFixed(6))
  })

  it('treats a site without kind as a surface', () => {
    const site = mapSite(response({ area: triangle }))
    expect(site.kind).toBe('AREA')
    expect(site.points).toHaveLength(3)
  })
})

describe('couloir d’un tronçon', () => {
  it('has one rectangle per segment and one disc per point, all turning the same way', () => {
    const rings = sectionCorridor([start, middle, end], 50)
    expect(rings).toHaveLength(2 + 3)
    const orientations = rings.map((ring) => Math.sign(ring.reduce((sum, point, index) => {
      const next = ring[(index + 1) % ring.length]!
      return sum + point.longitude * next.latitude - next.longitude * point.latitude
    }, 0)))
    expect(new Set(orientations)).toEqual(new Set([1]))
  })

  it('stays at the given distance of the path, on both sides and around the ends', () => {
    const [rectangle, startDisc, endDisc] = sectionCorridor([start, end], 50)
    // Les deux côtés du segment sont à 50 m du tracé.
    rectangle!.forEach((point) => expect(distanceToPathM(point, [start, end])).toBeCloseTo(50, 0))
    // Aucun point du couloir n'est au-delà de 50 m ; aux extrémités, les disques vont jusqu'à 50 m.
    sectionCorridor([start, end], 50).flat().forEach((point) => expect(distanceToPathM(point, [start, end])).toBeLessThan(50.5))
    const farthest = (ring: typeof startDisc) => Math.max(...ring!.map((point) => distanceToPathM(point, [start, end])))
    expect(farthest(startDisc)).toBeCloseTo(50, 0)
    expect(farthest(endDisc)).toBeCloseTo(50, 0)
  })

  it('is empty without a positive radius or points', () => {
    expect(sectionCorridor([start, end], 0)).toEqual([])
    expect(sectionCorridor([], 50)).toEqual([])
  })

  it('measures the distance to the path, ends included', () => {
    expect(distanceToPathM(start, [start, end])).toBe(0)
    const beyondStart = { latitude: start.latitude, longitude: start.longitude - 0.0009 }
    expect(distanceToPathM(beyondStart, [start, end])).toBeGreaterThan(90)
  })
})
