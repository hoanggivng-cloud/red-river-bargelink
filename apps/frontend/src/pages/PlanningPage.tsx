import { useEffect, useState } from 'react'
import { BreakevenPanel } from '../components/planning/BreakevenPanel'
import { WeeklyPlanningPanel } from '../components/planning/WeeklyPlanningPanel'
import { ResearchOptimizerPanel } from '../components/planning/ResearchOptimizerPanel'
import { PageHeader } from '../components/ui/PageHeader'
import { getHashQueryParam, navigateToHash } from '../config/navigation'
import { useDataMode } from '../context/useDataMode'

type PlanningTab = 'f4' | 'f5'

function getPlanningTabFromHash(): PlanningTab {
  return getHashQueryParam(window.location.hash, 'tab') === 'f5' ? 'f5' : 'f4'
}

export function PlanningPage() {
  const { dataMode, mockVersion } = useDataMode()
  const [activeTab, setActiveTab] = useState<PlanningTab>(getPlanningTabFromHash)

  useEffect(() => {
    const handleHashChange = () => {
      setActiveTab(getPlanningTabFromHash())
    }
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  return (
    <div className="page-stack">
      <PageHeader
        title="Lập kế hoạch vận tải"
        subtitle="Tính hòa vốn nhanh hoặc cấu hình phương án vận tải tuần theo chi phí, rủi ro và phát thải."
        stageLabel={
          activeTab === 'f4'
            ? dataMode === 'mock'
              ? 'Dữ liệu mô phỏng'
              : 'Hòa vốn'
            : dataMode === 'mock'
              ? 'Dữ liệu mô phỏng'
              : 'Ghi kế hoạch chưa khả dụng'
        }
        stageTone={dataMode === 'mock' ? 'warning' : 'info'}
        actions={
          <div className="segmented" role="tablist" aria-label="Chế độ lập kế hoạch">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'f4'}
              className={
                activeTab === 'f4'
                  ? 'segmented__btn segmented__btn--active'
                  : 'segmented__btn'
              }
              onClick={() => navigateToHash('#/planning?tab=f4')}
            >
              Hòa vốn nhanh
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'f5'}
              className={
                activeTab === 'f5'
                  ? 'segmented__btn segmented__btn--active'
                  : 'segmented__btn'
              }
              onClick={() => navigateToHash('#/planning?tab=f5')}
            >
              Kế hoạch tuần
            </button>
          </div>
        }
      />

      {activeTab === 'f4' ? (
        <BreakevenPanel key={`f4-${dataMode}-${mockVersion}`} />
      ) : (
        <WeeklyPlanningPanel key={`f5-${dataMode}-${mockVersion}`} />
      )}
      <ResearchOptimizerPanel />
    </div>
  )
}
