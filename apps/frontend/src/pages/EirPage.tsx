import { lazy, Suspense, useEffect, useState } from 'react'
import { EirWorkspace } from '../components/eir/EirWorkspace'
import { PageHeader } from '../components/ui/PageHeader'
import { SectionCard } from '../components/ui/SectionCard'
import { StateNotice } from '../components/ui/StateNotice'
import { getHashQueryParam } from '../config/navigation'
import { useDataMode } from '../context/useDataMode'

const MockEirTravelTimePanel = lazy(() => import('../components/eir/MockEirTravelTimePanel')
  .then(({ MockEirTravelTimePanel }) => ({ default: MockEirTravelTimePanel })))

function isStatisticsRoute() {
  return getHashQueryParam(window.location.hash, 'tab') === 'statistics'
}

export function EirPage() {
  const { dataMode, mockVersion } = useDataMode()
  const [view, setView] = useState(() => {
    const statistics = isStatisticsRoute()
    return { statistics, openedWorkspace: !statistics }
  })

  useEffect(() => {
    const handleHashChange = () => {
      const statistics = isStatisticsRoute()
      setView((previous) => ({ statistics, openedWorkspace: previous.openedWorkspace || !statistics }))
    }
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  return (
    <div className="page-stack">
      <PageHeader
        featureCode="F3 · F10 · EIR"
        title={view.statistics ? 'Thống kê thời gian vận chuyển từ EIR' : 'Số hóa & đối soát phiếu EIR'}
        subtitle={view.statistics
          ? 'Xem mẫu OCR 0.3-proposed, giữ riêng node, mode, season và data status trong luồng demo.'
          : 'Tải chứng từ PDF/JPEG/PNG, xem song song bản gốc và trường trích xuất OCR, kiểm tra lại lỗi ISO 6346 trước khi xác nhận.'}
        stageLabel={view.statistics
          ? dataMode === 'mock' ? 'F10 · Ví dụ TV3' : 'F10 API · BLOCKED'
          : dataMode === 'mock' ? 'F3 · MOCK TV3' : 'F3 UI · Chờ Backend'}
        stageTone={dataMode === 'mock' ? 'warning' : 'info'}
        actions={(
          <nav className="segmented" aria-label="Chế độ EIR">
            <a href="#/eir" aria-current={!view.statistics ? 'page' : undefined} className={`segmented__btn${!view.statistics ? ' segmented__btn--active' : ''}`}>
              Số hóa EIR
            </a>
            <a href="#/eir?tab=statistics" aria-current={view.statistics ? 'page' : undefined} className={`segmented__btn${view.statistics ? ' segmented__btn--active' : ''}`}>
              Thống kê thời gian
            </a>
          </nav>
        )}
      />

      {view.openedWorkspace && (
        <div hidden={view.statistics}>
          <EirWorkspace key={`eir-${dataMode}-${mockVersion}`} />
        </div>
      )}
      {view.statistics && (dataMode === 'mock' ? (
        <Suspense fallback={<StateNotice kind="loading" title="Đang tải ví dụ thống kê EIR…" description="Đang mở dữ liệu Mock của TV3." />}>
          <MockEirTravelTimePanel key={mockVersion} />
        </Suspense>
      ) : (
        <SectionCard title="Nguồn dữ liệu thống kê">
          <StateNotice
            kind="empty"
            title="Thống kê F10 chưa khả dụng qua API"
            description="Đang chờ endpoint, DTO NestJS và dữ liệu ghép cặp EIR đã xác nhận. Ví dụ synthetic của TV3 có trong Mock Mode."
          />
        </SectionCard>
      ))}
    </div>
  )
}
