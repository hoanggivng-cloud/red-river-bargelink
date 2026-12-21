import type { F6AggregatedRouteSegment } from '../../utils/f6FullRouteMap'
import { formatDecimalVi } from '../../utils/numberFormat'
import { describeSegmentGeometry, getSegmentCategory, resolveWaterwayDisplayPieces } from './f6MapStyle'
import './f6RouteListCard.css'

export function F6RouteListCard({ segment, onSelect }: {
  segment: F6AggregatedRouteSegment
  onSelect: (id: string) => void
}) {
  const category = getSegmentCategory(segment)
  const tripCode = segment.tripLabel?.match(/(?:^|[_\s-])([JC]\d+)$/i)?.[1]?.toUpperCase()
  const method = category === 'barge'
    ? `Sà lan${tripCode ? ` · ${tripCode}` : ''}`
    : category === 'transfer' ? 'Trung chuyển' : 'Xe tải'
  const distance = formatDecimalVi(segment.distanceKm)
  const geometry = category === 'transfer' ? 'Minh họa'
    : category === 'barge' ? (resolveWaterwayDisplayPieces(segment) ? 'Tham chiếu GIS' : 'Thiếu hình học')
      : segment.geometryKind === 'osm_verified' ? (distance === null ? 'Đường bộ OSM' : `${distance} km OSM`)
        : 'Đường bộ minh họa'

  return (
    <button
      type="button"
      className={`f6-route-list-card f6-route-list-card--${category}`}
      title={segment.tripLabel ? `Chuyến ${segment.tripLabel}` : undefined}
      onClick={() => onSelect(segment.id)}
    >
      <span className="f6-route-list-card__header">
        <span className="f6-route-list-card__method">{method}</span>
        <span className="f6-route-list-card__geometry" title={describeSegmentGeometry(segment)}>{geometry}</span>
      </span>
      <strong className="f6-route-list-card__endpoints">
        {segment.fromCode} → {segment.toCode}
      </strong>
      <span className="f6-route-list-card__counts">
        {segment.lotCount} lô · {segment.containerCount ?? '—'} container · {segment.teuTotal ?? '—'} TEU
      </span>
    </button>
  )
}
