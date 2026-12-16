import type { EirAuditItem } from '../../types/eir'
import { formatDateTimeVn } from '../../utils/formatters'
import './eirAuditTimeline.css'
export function EirAuditTimeline({ events }: { events: EirAuditItem[] }) {
  return (
    <section className="eir-audit" aria-label="Nhật ký quyết định EIR">
      <h3>Nhật ký quyết định review</h3>
      {!events.length ? (
        <p>Chưa có sự kiện xác nhận hoặc từ chối.</p>
      ) : (
        <ol>
          {events.map((event, index) => (
            <li key={`${event.revision}-${index}`}>
              <strong>
                {event.eventType === 'confirmed'
                  ? 'Đã xác nhận'
                  : event.eventType === 'rejected'
                    ? 'Đã từ chối'
                    : event.eventType}
              </strong>
              <p>
                {formatDateTimeVn(event.occurredAt)} (UTC+7) · Kết quả:{' '}
                {event.resultingStatus}
              </p>
              <p>
                {event.revision === 1 &&
                ['confirmed', 'rejected'].includes(event.eventType)
                  ? `pending → ${event.resultingStatus} · `
                  : ''}
                Phiên bản review: {event.revision} · OCR lần:{' '}
                {event.sourceAttemptNumber ?? 'Chưa có thông tin'}
              </p>
              <p>
                Người thao tác:{' '}
                {event.actorVerification === 'unverified'
                  ? 'Chưa xác minh'
                  : event.actorVerification === 'verified' && event.actorSource === 'session'
                    ? 'Đã xác minh bởi Backend (danh tính không được công bố)'
                    : 'Chưa có thông tin xác minh'}
              </p>
              <p>Nguồn thao tác: {event.actorSource ?? 'Chưa có thông tin'}</p>
              {event.reason && <p>Lý do từ chối: {event.reason}</p>}
            </li>
          ))}
        </ol>
      )}
      <p className="field-hint">
        Xác minh danh tính không xác minh dữ liệu synthetic. Hồ sơ local_demo vẫn chưa xác minh.
        Chỉ ghi quyết định xác nhận/từ chối; chưa phải nhật ký toàn bộ vòng đời
        OCR.
      </p>
    </section>
  )
}
