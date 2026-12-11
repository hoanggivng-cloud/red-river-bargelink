import { useEffect, useState } from 'react'
import { BreakevenPanel } from '../components/planning/BreakevenPanel'
import { WeeklyPlanningPanel } from '../components/planning/WeeklyPlanningPanel'
import { ResearchOptimizerPanel } from '../components/planning/ResearchOptimizerPanel'
import { HybridScenarioExplorer } from '../components/research/HybridScenarioExplorer'
import { PageHeader } from '../components/ui/PageHeader'
import { getHashQueryParam, navigateToHash } from '../config/navigation'
import { useDataMode } from '../context/useDataMode'

type PlanningTab = 'f4' | 'f5' | 'hybrid'

function getPlanningTabFromHash(): PlanningTab {
  const tab = getHashQueryParam(window.location.hash, 'tab')
  return tab === 'f5' || tab === 'hybrid' ? tab : 'f4'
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
          activeTab === 'hybrid'
            ? 'Nghiên cứu offline'
            : activeTab === 'f4'
            ? dataMode === 'mock'
              ? 'Dữ liệu mô phỏng'
              : 'Hòa vốn'
            : dataMode === 'mock'
              ? 'Dữ liệu mô phỏng'
              : 'Ghi kế hoạch chưa khả dụng'
        }
        stageTone={activeTab === 'hybrid' ? 'info' : dataMode === 'mock' ? 'warning' : 'info'}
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
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'hybrid'}
              className={
                activeTab === 'hybrid'
                  ? 'segmented__btn segmented__btn--active'
                  : 'segmented__btn'
              }
              onClick={() => navigateToHash('#/planning?tab=hybrid')}
            >
              Nghiên cứu Hybrid
            </button>
          </div>
        }
      />

      {activeTab === 'hybrid' ? (
        <HybridScenarioExplorer />
      ) : (
        <>
          {activeTab === 'f4' ? (
            <BreakevenPanel key={`f4-${dataMode}-${mockVersion}`} />
          ) : (
            <WeeklyPlanningPanel key={`f5-${dataMode}-${mockVersion}`} />
          )}
          <ResearchOptimizerPanel />
        </>
      )}
    </div>
  )
}
