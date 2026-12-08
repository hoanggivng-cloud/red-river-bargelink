import { DATA_LABEL_META, type DataLabel } from '../../types/catalog'
import { formatDateTimeVn } from '../../utils/formatters'
import { ExternalLinkIcon } from '../icons/AppIcons'
import { StatusBadge } from '../ui/StatusBadge'

type ProvenanceBlockProps = {
  dataLabel: DataLabel
  sourceName: string
  sourceUrl: string | null
  sourceRetrievedAt: string | null
  createdAt: string
  updatedAt: string
}

export function ProvenanceBlock({
  dataLabel,
  sourceName,
  sourceUrl,
  sourceRetrievedAt,
  createdAt,
  updatedAt,
}: ProvenanceBlockProps) {
  const meta = DATA_LABEL_META[dataLabel]

  return (
    <div className="detail-section">
      <h3 className="detail-section__title">Truy vết nguồn &amp; thời gian</h3>
      <dl className="detail-list">
        <div className="detail-row">
          <dt>Nhãn dữ liệu</dt>
          <dd>
            <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
          </dd>
        </div>
        <div className="detail-row">
          <dt>Tên nguồn</dt>
          <dd>{sourceName}</dd>
        </div>
        <div className="detail-row">
          <dt>URL nguồn</dt>
          <dd>
            {sourceUrl ? (
              <a
                href={sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="external-link"
              >
                <span>{sourceUrl}</span>
                <ExternalLinkIcon size={13} />
              </a>
            ) : (
              <span className="text-muted">Chưa có URL</span>
            )}
          </dd>
        </div>
        <div className="detail-row">
          <dt>Lấy nguồn lúc (UTC+7)</dt>
          <dd>{formatDateTimeVn(sourceRetrievedAt)}</dd>
        </div>
        <div className="detail-row">
          <dt>Tạo lúc (UTC+7)</dt>
          <dd>{formatDateTimeVn(createdAt)}</dd>
        </div>
        <div className="detail-row">
          <dt>Cập nhật lúc (UTC+7)</dt>
          <dd>{formatDateTimeVn(updatedAt)}</dd>
        </div>
      </dl>
    </div>
  )
}
