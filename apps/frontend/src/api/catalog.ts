import {
  apiDelete,
  apiGet,
  apiPatch,
  apiPost,
  buildQueryString,
  type PaginatedResponse,
} from './client'
import type {
  CreateLocationInput,
  CreateRouteInput,
  CreateTariffInput,
  ListLocationsQuery,
  ListRoutesQuery,
  ListTariffsQuery,
  LocationRecord,
  RouteRecord,
  TariffRecord,
  UpdateLocationInput,
  UpdateRouteInput,
  UpdateTariffInput,
} from '../types/catalog'

export function listLocations(
  query: ListLocationsQuery,
  signal?: AbortSignal,
): Promise<PaginatedResponse<LocationRecord>> {
  const qs = buildQueryString(query)
  return apiGet<PaginatedResponse<LocationRecord>>(`/locations${qs}`, signal)
}

export async function listAllLocations(
  signal?: AbortSignal,
): Promise<LocationRecord[]> {
  const first = await listLocations({ page: 1, limit: 100 }, signal)
  const all = [...first.data]
  const totalPages = first.meta.totalPages
  for (let p = 2; p <= totalPages; p += 1) {
    const next = await listLocations({ page: p, limit: 100 }, signal)
    all.push(...next.data)
  }
  return all
}

export function getLocation(id: string, signal?: AbortSignal): Promise<LocationRecord> {
  return apiGet<LocationRecord>(`/locations/${encodeURIComponent(id)}`, signal)
}

export function createLocation(
  input: CreateLocationInput,
  signal?: AbortSignal,
): Promise<LocationRecord> {
  return apiPost<LocationRecord, CreateLocationInput>('/locations', input, signal)
}

export function updateLocation(
  id: string,
  input: UpdateLocationInput,
  signal?: AbortSignal,
): Promise<LocationRecord> {
  return apiPatch<LocationRecord, UpdateLocationInput>(
    `/locations/${id}`,
    input,
    signal,
  )
}

export function deleteLocation(id: string, signal?: AbortSignal): Promise<void> {
  return apiDelete(`/locations/${id}`, signal)
}

export function listRoutes(
  query: ListRoutesQuery,
  signal?: AbortSignal,
): Promise<PaginatedResponse<RouteRecord>> {
  const qs = buildQueryString(query)
  return apiGet<PaginatedResponse<RouteRecord>>(`/routes${qs}`, signal)
}

export function getRoute(id: string, signal?: AbortSignal): Promise<RouteRecord> {
  return apiGet<RouteRecord>(`/routes/${encodeURIComponent(id)}`, signal)
}

export function createRoute(
  input: CreateRouteInput,
  signal?: AbortSignal,
): Promise<RouteRecord> {
  return apiPost<RouteRecord, CreateRouteInput>('/routes', input, signal)
}

export function updateRoute(
  id: string,
  input: UpdateRouteInput,
  signal?: AbortSignal,
): Promise<RouteRecord> {
  return apiPatch<RouteRecord, UpdateRouteInput>(`/routes/${id}`, input, signal)
}

export function deleteRoute(id: string, signal?: AbortSignal): Promise<void> {
  return apiDelete(`/routes/${id}`, signal)
}

export function listTariffs(
  query: ListTariffsQuery,
  signal?: AbortSignal,
): Promise<PaginatedResponse<TariffRecord>> {
  const qs = buildQueryString(query)
  return apiGet<PaginatedResponse<TariffRecord>>(`/tariffs${qs}`, signal)
}

export function getTariff(id: string, signal?: AbortSignal): Promise<TariffRecord> {
  return apiGet<TariffRecord>(`/tariffs/${encodeURIComponent(id)}`, signal)
}

export function createTariff(
  input: CreateTariffInput,
  signal?: AbortSignal,
): Promise<TariffRecord> {
  return apiPost<TariffRecord, CreateTariffInput>('/tariffs', input, signal)
}

export function updateTariff(
  id: string,
  input: UpdateTariffInput,
  signal?: AbortSignal,
): Promise<TariffRecord> {
  return apiPatch<TariffRecord, UpdateTariffInput>(
    `/tariffs/${id}`,
    input,
    signal,
  )
}

export function deleteTariff(id: string, signal?: AbortSignal): Promise<void> {
  return apiDelete(`/tariffs/${id}`, signal)
}
