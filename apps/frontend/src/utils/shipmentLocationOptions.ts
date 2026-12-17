import { NODE_TYPE_LABELS, type LocationRecord } from '../types/catalog'
import type { ShipmentRecord } from '../types/shipments'
export function isShipmentLocationSelectable(
  location: LocationRecord,
): boolean {
  const provenance = location.tv2Provenance
  if (!provenance) return true
  return (
    provenance.verificationStatus !== 'PENDING' &&
    provenance.fieldVerified &&
    provenance.logisticsReady
  )
}

/** Mirror the existing Backend TV2 readiness contract; isActive is not a new gate. */
export function shipmentLocationOptions(
  locations: LocationRecord[],
  editing: ShipmentRecord | null,
) {
  const loaded = new Map(locations.map((location) => [location.id, location]))
  const eligible = [...loaded.values()].filter(isShipmentLocationSelectable)
  const options = eligible.map((loc) => ({
    id: loc.id,
    label: `${loc.code} · ${loc.name} · ${NODE_TYPE_LABELS[loc.nodeType]}`,
    isSelectable: true,
  }))
  if (editing)
    for (const node of [editing.originNode, editing.destinationNode])
      if (!options.some((o) => o.id === node.id))
        options.push({
          id: node.id,
          label: `${node.code} · ${node.name} · Địa điểm đang lưu — chỉ xem, chưa đủ điều kiện vận hành`,
          isSelectable: false,
        })
  return {
    options,
    eligibleCount: eligible.length,
    excludedCount: loaded.size - eligible.length,
  }
}
