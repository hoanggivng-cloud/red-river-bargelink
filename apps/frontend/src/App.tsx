import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { AppShell } from './components/layout/AppShell'
import { StateNotice } from './components/ui/StateNotice'
import {
  getHashForPage,
  getPageById,
  getPageFromHash,
  type PageId,
} from './config/navigation'
import {
  clearDemoSession,
  readDemoSession,
  startDemoSession,
  type UiSession,
} from './context/authSession'
import { DataModeProvider } from './context/DataModeContext'
import { useDataMode } from './context/useDataMode'
import { useHealthStatus } from './hooks/useHealthStatus'
import { LoginPage } from './pages/LoginPage'
import { OverviewPage } from './pages/OverviewPage'
import { SystemStatusPage } from './pages/SystemStatusPage'
import { clearStoredDataMode, readStoredDataMode } from './context/dataModePreference'
import './App.css'

const CatalogPage = lazy(() => import('./pages/CatalogPage').then(({ CatalogPage }) => ({ default: CatalogPage })))
const ComparisonPage = lazy(() => import('./pages/ComparisonPage').then(({ ComparisonPage }) => ({ default: ComparisonPage })))
const EirPage = lazy(() => import('./pages/EirPage').then(({ EirPage }) => ({ default: EirPage })))
const PlanningPage = lazy(() => import('./pages/PlanningPage').then(({ PlanningPage }) => ({ default: PlanningPage })))
const ResultsPage = lazy(() => import('./pages/ResultsPage').then(({ ResultsPage }) => ({ default: ResultsPage })))
const ShipmentsPage = lazy(() => import('./pages/ShipmentsPage').then(({ ShipmentsPage }) => ({ default: ShipmentsPage })))
const WhatIfPage = lazy(() => import('./pages/WhatIfPage').then(({ WhatIfPage }) => ({ default: WhatIfPage })))

function isLoginHash(hash: string): boolean {
  return hash.replace(/^#\/?/, '').split('?')[0].trim() === 'login'
}

function isSystemStatusHash(hash: string): boolean {
  return hash.replace(/^#\/?/, '').split('?')[0].trim() === 'system-status'
}

class PageErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <StateNotice
        kind="error"
        title="Không thể mở màn hình"
        description="Hãy tải lại trang hoặc chọn màn hình khác trong menu."
        actionLabel="Tải lại trang"
        onAction={() => window.location.reload()}
      />
    )
  }
}

function AppContent({
  uiSession,
  onStartDemoSession,
  onClearDemoSession,
}: {
  uiSession: UiSession | null
  onStartDemoSession: (session: UiSession) => void
  onClearDemoSession: () => void
}) {
  const [hash, setHash] = useState<string>(() => window.location.hash)
  const { setDataMode } = useDataMode()
  const { state: healthState, refresh: refreshHealth } = useHealthStatus()

  const activePage: PageId = getPageFromHash(hash)
  const showSystemStatus = isSystemStatusHash(hash)
  const isBrowser = typeof document !== 'undefined'
  const showLoginScreen = isLoginHash(hash) || (isBrowser && uiSession === null)

  useEffect(() => {
    if (!window.location.hash) {
      const initialHash = uiSession ? getHashForPage(activePage) : '#/login'
      window.history.replaceState(null, '', initialHash)
    }

    const handleHashChange = () => {
      setHash(window.location.hash)
    }

    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [activePage, uiSession])

  const currentPage = getPageById(activePage)

  useEffect(() => {
    document.title = showLoginScreen
      ? 'Đăng nhập · Điều phối Vận tải'
      : `${showSystemStatus ? 'Trạng thái hệ thống' : currentPage.name} · Điều phối Vận tải`
  }, [currentPage.name, showLoginScreen, showSystemStatus])

  const handleEnterDemo = (rememberMe: boolean) => {
    const nextSession = startDemoSession(rememberMe)
    setDataMode('mock')
    onStartDemoSession(nextSession)
    if (!hash || isLoginHash(hash)) {
      window.location.hash = '#/overview'
      setHash('#/overview')
    }
  }

  const handleLogout = () => {
    clearDemoSession()
    clearStoredDataMode()
    onClearDemoSession()
    window.location.hash = '#/login'
    setHash('#/login')
  }

  const renderPage = () => {
    if (showSystemStatus) {
      return <SystemStatusPage healthState={healthState} onRefresh={refreshHealth} />
    }
    switch (activePage) {
      case 'overview':
        return <OverviewPage />
      case 'shipments':
        return <ShipmentsPage />
      case 'eir':
        return <EirPage />
      case 'planning':
        return <PlanningPage />
      case 'results':
        return <ResultsPage />
      case 'comparison':
        return <ComparisonPage />
      case 'what-if':
        return <WhatIfPage />
      case 'catalog':
        return <CatalogPage />
    }
  }

  return showLoginScreen ? (
    <LoginPage onEnterDemo={handleEnterDemo} />
  ) : (
    <AppShell
      activePage={activePage}
      currentPage={currentPage}
      isSystemStatus={showSystemStatus}
      healthState={healthState}
      session={uiSession}
      onLogout={handleLogout}
    >
      <PageErrorBoundary key={activePage}>
        <Suspense fallback={
          <StateNotice
            kind="loading"
            title={`Đang mở ${currentPage.name}…`}
            description="Đang tải màn hình đã chọn."
          />
        }>
          {renderPage()}
        </Suspense>
      </PageErrorBoundary>
    </AppShell>
  )
}

export default function App() {
  const [uiSession, setUiSession] = useState<UiSession | null>(() => readDemoSession())
  // A signed-in demo session restores the data source chosen before a reload
  // (UI preference only); a fresh demo login starts in Simulation.
  const initialMode =
    typeof document !== 'undefined' && uiSession !== null
      ? readStoredDataMode() ?? 'mock'
      : 'api'

  return (
    <DataModeProvider initialMode={initialMode}>
      <AppContent
        uiSession={uiSession}
        onStartDemoSession={setUiSession}
        onClearDemoSession={() => setUiSession(null)}
      />
    </DataModeProvider>
  )
}
