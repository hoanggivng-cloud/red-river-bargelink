import { useEffect, useState, type FormEvent } from 'react'
import { ApiClientError, formatApiError, isAbortError } from '../../api/client'
import { useDataMode } from '../../context/useDataMode'
import {
  isFixtureCompatibleWithProfile,
  MOCK_BREAKEVEN_RESPONSES,
  MOCK_BREAKEVEN_SCENARIOS,
} from '../../data/mockBreakevenFixtures'
import {
  FEE_BASIS_LABELS,
  FEE_KIND_LABELS,
  NODE_TYPE_LABELS,
  TRANSPORT_MODE_LABELS,
  type LocationRecord,
  type TariffRecord,
} from '../../types/catalog'
import type {
  BreakevenAppliesTo,
  BreakevenExecutionMode,
  BreakevenResponse,
  BreakevenStatus,
  MockBreakevenScenarioKey,
} from '../../types/breakeven'
import { POSTGRES_INTEGER_MAX, type ShipmentRecord } from '../../types/shipments'
import {
  buildInsufficientInputResponse,
  CONTAINER_PROFILE_LABELS,
  detectTariffContainerTag,
  isIcdOrFirstMileTariff,
  resolveContainerProfile,
} from '../../utils/breakevenHelpers'
import { formatShortEntityId, formatVndString } from '../../utils/formatters'
import { AlertCircleIcon, InfoIcon, RefreshIcon } from '../icons/AppIcons'
import { SectionCard } from '../ui/SectionCard'
import { StateNotice } from '../ui/StateNotice'
import { StatusBadge, type BadgeTone } from '../ui/StatusBadge'

type InputSourceMode = 'shipment' | 'manual'

const STATUS_BADGE_MAP: Record<
  BreakevenStatus,
  { label: string; tone: BadgeTone }
> = {
  OK: { label: 'OK — Có điểm hòa vốn', tone: 'success' },
  NO_BREAKEVEN: { label: 'NO_BREAKEVEN — Không hòa vốn', tone: 'warning' },
  INSUFFICIENT_DATA: {
    label: 'INSUFFICIENT_DATA — Thiếu dữ liệu',
    tone: 'warning',
  },
  BARGE_RISK_INFEASIBLE: {
    label: 'BARGE_RISK_INFEASIBLE — Vượt rủi ro β',
    tone: 'danger',
  },
  BARGE_CAPACITY_INFEASIBLE: {
    label: 'BARGE_CAPACITY_INFEASIBLE — Vượt sức chở',
    tone: 'danger',
  },
}

const APPLIES_TO_LABELS: Record<BreakevenAppliesTo, string> = {
  ROAD: 'Đường bộ',
  MULTIMODAL: 'Đa phương thức',
  COMMON: 'Chi phí chung',
  PENDING: 'Chờ TV2 (D11)',
}

function parseNonNegativeInt(raw: string): number | null {
  const trimmed = raw.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const value = Number(trimmed)
  if (!Number.isSafeInteger(value) || value < 0 || value > POSTGRES_INTEGER_MAX) {
    return null
  }
  return value
}

export function BreakevenPanel() {
  const { dataService, dataMode, mockSimulation } = useDataMode()

  const [executionMode, setExecutionMode] =
    useState<BreakevenExecutionMode>('input_check')
  const [inputMode, setInputMode] = useState<InputSourceMode>('shipment')
  const [selectedShipmentId, setSelectedShipmentId] = useState('')
  const [originNodeId, setOriginNodeId] = useState('')
  const [destinationNodeId, setDestinationNodeId] = useState('')
  const [containers20ft, setContainers20ft] = useState('1')
  const [containers40ft, setContainers40ft] = useState('0')
  const [selectedTariffIds, setSelectedTariffIds] = useState<string[]>([])
  const [riskBetaText, setRiskBetaText] = useState('')
  const [penaltyText, setPenaltyText] = useState('')

  const [mockScenario, setMockScenario] =
    useState<MockBreakevenScenarioKey>('OK')

  const [shipments, setShipments] = useState<ShipmentRecord[]>([])
  const [locations, setLocations] = useState<LocationRecord[]>([])
  const [tariffs, setTariffs] = useState<TariffRecord[]>([])
  const [catalogLoadError, setCatalogLoadError] = useState<string | null>(null)
  const [catalogLoadedKey, setCatalogLoadedKey] = useState('')

  const [validationError, setValidationError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<{
    title: string
    message: string
  } | null>(null)
  const [result, setResult] = useState<BreakevenResponse | null>(null)
  const [incompatibleFixtureNotice, setIncompatibleFixtureNotice] = useState<{
    title: string
    description: string
  } | null>(null)
  const [readyNotice, setReadyNotice] = useState<{
    title: string
    description: string
  } | null>(null)
  const [staleNotice, setStaleNotice] = useState<string | null>(null)
  const [fixtureInputGapHint, setFixtureInputGapHint] = useState<string | null>(
    null,
  )

  const depsKey = `${dataMode}-${mockSimulation}`
  const loadingDeps = catalogLoadedKey !== depsKey

  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      dataService.listShipments({ page: 1, limit: 100 }, controller.signal),
      dataService.listAllLocations(controller.signal),
      dataService.listTariffs({ page: 1, limit: 100 }, controller.signal),
    ])
      .then(([shpRes, locList, trfRes]) => {
        if (controller.signal.aborted) return
        setShipments(shpRes.data)
        setLocations(locList)
        setTariffs(trfRes.data)
        setCatalogLoadError(null)
        setCatalogLoadedKey(depsKey)
      })
      .catch((error: unknown) => {
        if (isAbortError(error) || controller.signal.aborted) return
        setCatalogLoadError(formatApiError(error).message)
        setCatalogLoadedKey(depsKey)
      })

    return () => controller.abort()
  }, [dataService, depsKey])

  const selectedShipment =
    shipments.find((s) => s.id === selectedShipmentId) ?? null

  const manualN20 = parseNonNegativeInt(containers20ft)
  const manualN40 = parseNonNegativeInt(containers40ft)
  const manualCount =
    manualN20 !== null && manualN40 !== null ? manualN20 + manualN40 : null
  const manualTeu =
    manualN20 !== null && manualN40 !== null ? manualN20 + 2 * manualN40 : null

  const activeN20 =
    inputMode === 'shipment' ? (selectedShipment?.containers20ft ?? 0) : (manualN20 ?? 0)
  const activeN40 =
    inputMode === 'shipment' ? (selectedShipment?.containers40ft ?? 0) : (manualN40 ?? 0)
  const activeProfile = resolveContainerProfile(activeN20, activeN40)

  const selectedTariffs = tariffs.filter((t) => selectedTariffIds.includes(t.id))
  const roadTariffs = tariffs.filter((t) => t.mode === 'road')
  const waterwayTariffs = tariffs.filter((t) => t.mode === 'waterway')

  const effectiveMode: BreakevenExecutionMode =
    dataMode === 'mock' ? executionMode : 'input_check'

  const clearPreviousOutcome = () => {
    const hadOutcome = Boolean(
      result ||
        submitError ||
        incompatibleFixtureNotice ||
        readyNotice ||
        fixtureInputGapHint,
    )
    if (!hadOutcome) return
    setResult(null)
    setSubmitError(null)
    setIncompatibleFixtureNotice(null)
    setReadyNotice(null)
    setFixtureInputGapHint(null)
    setStaleNotice(
      'Đầu vào hoặc kịch bản vừa thay đổi — kết quả trước đó đã được gỡ để tránh đối chiếu nhầm. Hãy bấm nút thực hiện lại.',
    )
  }

  const toggleTariff = (id: string) => {
    clearPreviousOutcome()
    setValidationError(null)
    setSelectedTariffIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    )
  }

  const validateInputs = (): string | null => {
    if (inputMode === 'shipment') {
      if (!selectedShipment) {
        return 'Vui lòng chọn một lô hàng từ danh sách F2 (hoặc chuyển sang nhập thông số lô).'
      }
    } else {
      if (!originNodeId || !destinationNodeId) {
        return 'Vui lòng chọn điểm xuất phát và điểm đến từ danh mục.'
      }
      if (originNodeId === destinationNodeId) {
        return 'Điểm xuất phát và điểm đến phải khác nhau.'
      }
      if (
        manualN20 === null ||
        manualN40 === null ||
        manualN20 + manualN40 <= 0
      ) {
        return 'Số lượng container 20 ft và 40 ft phải nguyên không âm và có tổng lớn hơn 0.'
      }
    }

    if (riskBetaText.trim()) {
      const beta = Number(riskBetaText.trim())
      if (!Number.isFinite(beta) || beta < 0 || beta > 1) {
        return 'Ngưỡng rủi ro β phải nằm trong khoảng [0, 1] hoặc để trống.'
      }
    }

    if (penaltyText.trim() && !/^\d{1,18}$/.test(penaltyText.trim())) {
      return 'Tiền phạt lỡ tàu π phải là số nguyên VND không âm (hoặc để trống theo D14).'
    }

    return null
  }

  const runBreakeven = async () => {
    if (submitting) return
    const err = validateInputs()
    setValidationError(err)
    setSubmitError(null)
    setIncompatibleFixtureNotice(null)
    setReadyNotice(null)
    setStaleNotice(null)
    setFixtureInputGapHint(null)

    if (err || !activeProfile) {
      setResult(null)
      return
    }

    const hasPenalty = penaltyText.trim().length > 0

    // Never send requests to unimplemented POST /api/v1/hoa-von in API Mode.
    if (dataMode === 'api') {
      setResult(null)
      setSubmitError({
        title: 'API F4 chưa tồn tại trên Backend (đề xuất D1)',
        message:
          'Endpoint POST /api/v1/hoa-von trên NestJS và POST /v1/breakeven trên Python Optimizer chưa có implementation trong nhánh hiện tại. Frontend không gửi request tới endpoint chưa tồn tại và không tự bật allow_synthetic.',
      })
      return
    }

    setSubmitting(true)
    try {
      const delayMs = mockSimulation === 'slow' ? 1200 : 180
      await new Promise<void>((resolve) => window.setTimeout(resolve, delayMs))

      if (mockSimulation === 'error') {
        throw new ApiClientError({
          kind: 'http',
          statusCode: 500,
          message:
            '[MOCK ERROR] Mô phỏng lỗi hệ thống khi kiểm thử trạng thái lỗi F4.',
        })
      }

      if (effectiveMode === 'input_check') {
        const insufficientDraft = buildInsufficientInputResponse({
          containerProfile: activeProfile,
          selectedTariffs,
          hasPenalty,
          isMockMode: true,
        })

        if (insufficientDraft.missing_items.length > 0) {
          setResult(insufficientDraft)
          return
        }

        setResult(null)
        setReadyNotice({
          title: 'Đầu vào đạt điều kiện tối thiểu — chưa có Optimizer để tính',
          description:
            'Các thông số lô hàng, biểu phí tham chiếu và tiền phạt π đã đầy đủ để tạo request F4. Tuy nhiên, POST /api/v1/hoa-von và Python Optimizer chưa được triển khai trong nhánh hiện tại nên Frontend không tự tính công thức hòa vốn bằng TypeScript. Hãy chuyển sang tab "Xem kết quả mẫu (Fixture D3)" nếu muốn kiểm thử giao diện các trạng thái phản hồi.',
        })
        return
      }

      // Fixture preview mode (static UI-only demonstration of proposed D3 responses)
      if (mockScenario === 'HTTP_502_UNAVAILABLE') {
        throw new ApiClientError({
          kind: 'http',
          statusCode: 502,
          code: 'OPTIMIZER_UNAVAILABLE',
          message:
            '[MOCK 502 OPTIMIZER_UNAVAILABLE] Không kết nối được tới Python Optimizer qua NestJS (theo bảng ánh xạ D3).',
        })
      }

      if (mockScenario === 'HTTP_504_TIMEOUT') {
        throw new ApiClientError({
          kind: 'timeout',
          statusCode: 504,
          code: 'OPTIMIZER_TIMEOUT',
          message:
            '[MOCK 504 OPTIMIZER_TIMEOUT] Quá thời gian chờ tính hòa vốn (theo bảng ánh xạ D3/D13).',
        })
      }

      if (mockSimulation === 'empty') {
        setResult(MOCK_BREAKEVEN_RESPONSES.INSUFFICIENT_DATA)
        return
      }

      const selectedScenarioMeta = MOCK_BREAKEVEN_SCENARIOS.find(
        (sc) => sc.key === mockScenario,
      )
      if (
        selectedScenarioMeta &&
        !isFixtureCompatibleWithProfile(
          selectedScenarioMeta.fixtureScope,
          activeProfile,
        )
      ) {
        setResult(null)
        setIncompatibleFixtureNotice({
          title: `Chưa có kết quả mẫu "${mockScenario}" cho cơ cấu "${CONTAINER_PROFILE_LABELS[activeProfile]}"`,
          description:
            mockScenario === 'OK'
              ? 'Fixture OK hiện chỉ cố định cho 1 container 20 ft tham chiếu. Hệ thống không gắn dữ liệu mẫu 20 ft cho lô 40 ft hoặc lô hỗn hợp và không tự nhân đôi đơn giá 20 ft.'
              : 'Fixture NO_BREAKEVEN hiện chỉ cố định cho 1 container 40 ft tham chiếu, không áp dụng cho lô 20 ft hoặc lô hỗn hợp.',
        })
        return
      }

      if (
        (mockScenario === 'OK' || mockScenario === 'NO_BREAKEVEN') &&
        (selectedTariffs.length === 0 || !hasPenalty)
      ) {
        setFixtureInputGapHint(
          'Lưu ý đối chiếu: Bạn đang để trống biểu phí hoặc tiền phạt π. Khi gọi API thật (D14), Optimizer sẽ trả INSUFFICIENT_DATA thay vì kết quả mẫu dưới đây.',
        )
      }

      setResult(MOCK_BREAKEVEN_RESPONSES[mockScenario])
    } catch (error: unknown) {
      const formatted = formatApiError(error)
      setResult(null)
      setSubmitError({
        title: formatted.title,
        message: formatted.message,
      })
    } finally {
      setSubmitting(false)
    }
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    void runBreakeven()
  }

  const statusMeta = result ? STATUS_BADGE_MAP[result.status] : null

  return (
    <div className="page-stack">
      <div className="f4-contract-notice" role="note">
        <InfoIcon size={18} />
        <div>
          <strong>Trạng thái hợp đồng F4 (D1–D3, D8–D11, D14):</strong>{' '}
          <code>POST /api/v1/hoa-von</code> (NestJS) và{' '}
          <code>POST /v1/breakeven</code> (Optimizer) hiện mới ở mức đề xuất,
          chưa có trên nhánh này. Giao diện tách riêng{' '}
          <strong>kiểm tra đầu vào thực tế</strong> với{' '}
          <strong>xem fixture cố định</strong>, không tự viết công thức hòa vốn
          bằng TypeScript và không tự nhân đôi giá 20 ft thành 40 ft.
        </div>
      </div>

      <div className="two-col-grid">
        <SectionCard
          title="Đầu vào tính hòa vốn nhanh (F4)"
          description="Chọn lô hàng F2 hoặc nhập thông số lô, đối chiếu biểu phí và kiểm tra điều kiện D11/D14."
          headerRight={
            dataMode === 'mock' ? (
              <StatusBadge tone="warning" dot>
                {effectiveMode === 'fixture_preview'
                  ? 'MOCK · Fixture cố định'
                  : 'MOCK · Kiểm tra đầu vào'}
              </StatusBadge>
            ) : (
              <StatusBadge tone="warning">Chờ POST /api/v1/hoa-von</StatusBadge>
            )
          }
        >
          <form className="catalog-form" noValidate onSubmit={handleSubmit}>
            {dataMode === 'mock' && (
              <div className="f4-mode-box">
                <span className="f4-mode-box__label">
                  Chế độ thực hiện trong Mock Mode:
                </span>
                <div
                  className="segmented"
                  role="tablist"
                  aria-label="Chế độ kiểm thử F4"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveMode === 'input_check'}
                    className={
                      effectiveMode === 'input_check'
                        ? 'segmented__btn segmented__btn--active'
                        : 'segmented__btn'
                    }
                    onClick={() => {
                      clearPreviousOutcome()
                      setValidationError(null)
                      setExecutionMode('input_check')
                    }}
                  >
                    Theo đầu vào (Preflight)
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={effectiveMode === 'fixture_preview'}
                    className={
                      effectiveMode === 'fixture_preview'
                        ? 'segmented__btn segmented__btn--active'
                        : 'segmented__btn'
                    }
                    onClick={() => {
                      clearPreviousOutcome()
                      setValidationError(null)
                      setExecutionMode('fixture_preview')
                    }}
                  >
                    Xem kết quả mẫu (Fixture D3)
                  </button>
                </div>
                <p className="field-hint">
                  {effectiveMode === 'input_check'
                    ? 'Kiểm tra đủ/thiếu dữ liệu đầu vào từ lô hàng, biểu phí và tiền phạt π vừa chọn (trả INSUFFICIENT_DATA khi thiếu).'
                    : 'Hiển thị phản hồi mẫu cố định theo D3 để kiểm thử UI. Kết quả mẫu KHÔNG được tính toán từ lô hàng hay biểu phí bạn chọn.'}
                </p>
              </div>
            )}

            <div className="segmented" role="group" aria-label="Nguồn thông số lô hàng">
              <button
                type="button"
                className={
                  inputMode === 'shipment'
                    ? 'segmented__btn segmented__btn--active'
                    : 'segmented__btn'
                }
                onClick={() => {
                  clearPreviousOutcome()
                  setInputMode('shipment')
                  setValidationError(null)
                }}
              >
                Chọn lô hàng F2
              </button>
              <button
                type="button"
                className={
                  inputMode === 'manual'
                    ? 'segmented__btn segmented__btn--active'
                    : 'segmented__btn'
                }
                onClick={() => {
                  clearPreviousOutcome()
                  setInputMode('manual')
                  setValidationError(null)
                }}
              >
                Nhập thông số lô
              </button>
            </div>

            {loadingDeps && (
              <StateNotice
                kind="loading"
                title="Đang tải lô hàng, địa điểm và biểu phí…"
                description={
                  dataMode === 'mock'
                    ? 'Đang đọc dữ liệu từ MockDataService (synthetic).'
                    : 'Đang đọc từ NestJS /api/v1.'
                }
              />
            )}

            {!loadingDeps && catalogLoadError && (
              <StateNotice
                kind="error"
                title="Không tải được dữ liệu danh mục / lô hàng"
                description={catalogLoadError}
              />
            )}

            {inputMode === 'shipment' ? (
              <div className="form-field">
                <span>
                  Lô hàng xuất khẩu (từ F2) <abbr title="Bắt buộc">*</abbr>
                </span>
                <select
                  className="field-select"
                  value={selectedShipmentId}
                  disabled={submitting || shipments.length === 0}
                  onChange={(e) => {
                    clearPreviousOutcome()
                    setSelectedShipmentId(e.target.value)
                    setValidationError(null)
                  }}
                >
                  <option value="">
                    {shipments.length === 0
                      ? '— Chưa có lô hàng nào —'
                      : '— Chọn một lô hàng —'}
                  </option>
                  {shipments.map((s) => (
                    <option key={s.id} value={s.id}>
                      {(s.referenceCode ?? `Lô ${formatShortEntityId(s.id)}`)} ·{' '}
                      {s.originNode.name} → {s.destinationNode.name} (
                      {s.containers20ft}×20ft, {s.containers40ft}×40ft ·{' '}
                      {s.teuTotal} TEU)
                    </option>
                  ))}
                </select>
                {selectedShipment && (
                  <div className="teu-preview-bar">
                    <div>
                      <span>Hành trình &amp; quy mô</span>
                      <strong>
                        {selectedShipment.originNode.name} →{' '}
                        {selectedShipment.destinationNode.name}
                      </strong>
                    </div>
                    <div>
                      <span>Cơ cấu container / TEU</span>
                      <strong>
                        {selectedShipment.containers20ft}×20ft +{' '}
                        {selectedShipment.containers40ft}×40ft ={' '}
                        {selectedShipment.teuTotal} TEU
                      </strong>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <>
                <div className="form-grid-2">
                  <label className="form-field">
                    <span>
                      Điểm xuất phát <abbr title="Bắt buộc">*</abbr>
                    </span>
                    <select
                      className="field-select"
                      value={originNodeId}
                      disabled={submitting || locations.length === 0}
                      onChange={(e) => {
                        clearPreviousOutcome()
                        setOriginNodeId(e.target.value)
                      }}
                    >
                      <option value="">— Chọn điểm đi —</option>
                      {locations.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.name} ({NODE_TYPE_LABELS[loc.nodeType]})
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="form-field">
                    <span>
                      Cảng / Điểm đến <abbr title="Bắt buộc">*</abbr>
                    </span>
                    <select
                      className="field-select"
                      value={destinationNodeId}
                      disabled={submitting || locations.length === 0}
                      onChange={(e) => {
                        clearPreviousOutcome()
                        setDestinationNodeId(e.target.value)
                      }}
                    >
                      <option value="">— Chọn điểm đến —</option>
                      {locations.map((loc) => (
                        <option key={loc.id} value={loc.id}>
                          {loc.name} ({NODE_TYPE_LABELS[loc.nodeType]})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="form-grid-2">
                  <label className="form-field">
                    <span>Container 20 ft</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      className="field-input cell-mono"
                      value={containers20ft}
                      disabled={submitting}
                      onChange={(e) => {
                        clearPreviousOutcome()
                        setContainers20ft(e.target.value)
                      }}
                    />
                  </label>

                  <label className="form-field">
                    <span>Container 40 ft</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      className="field-input cell-mono"
                      value={containers40ft}
                      disabled={submitting}
                      onChange={(e) => {
                        clearPreviousOutcome()
                        setContainers40ft(e.target.value)
                      }}
                    />
                  </label>
                </div>

                <div className="teu-preview-bar">
                  <div>
                    <span>Tổng container</span>
                    <strong>{manualCount ?? '—'}</strong>
                  </div>
                  <div>
                    <span>Tổng TEU (20ft=1, 40ft=2)</span>
                    <strong>
                      {manualTeu !== null ? `${manualTeu} TEU` : '—'}
                    </strong>
                  </div>
                </div>
              </>
            )}

            {activeProfile && (
              <div className="f4-profile-strip">
                <span>Phân loại cỡ container đầu vào:</span>
                <StatusBadge
                  tone={activeProfile === 'mixed' ? 'warning' : 'info'}
                >
                  {CONTAINER_PROFILE_LABELS[activeProfile]}
                </StatusBadge>
              </div>
            )}

            <div className="form-grid-2">
              <label className="form-field">
                <span>Ngưỡng rủi ro β (tùy chọn, [0, 1])</span>
                <input
                  type="text"
                  className="field-input cell-mono"
                  value={riskBetaText}
                  disabled={submitting}
                  onChange={(e) => {
                    clearPreviousOutcome()
                    setRiskBetaText(e.target.value)
                  }}
                  placeholder="Để trống nếu chưa ràng buộc"
                />
              </label>

              <label className="form-field">
                <span>Tiền phạt lỡ tàu π (VND/cont, D14)</span>
                <input
                  type="text"
                  inputMode="numeric"
                  className="field-input cell-mono"
                  value={penaltyText}
                  disabled={submitting}
                  onChange={(e) => {
                    clearPreviousOutcome()
                    setPenaltyText(e.target.value)
                  }}
                  placeholder="Để trống sẽ trả INSUFFICIENT_DATA"
                />
              </label>
            </div>

            <div className="f4-tariff-picker">
              <div className="f4-tariff-picker__head">
                <strong>Biểu phí tham chiếu từ Danh mục F1</strong>
                <span>Đã chọn {selectedTariffIds.length} khoản</span>
              </div>
              <p className="field-hint">
                Phân nhóm theo <strong>phương thức vận tải</strong> (Đường bộ /
                Đường thủy). Phạm vi áp dụng{' '}
                <code>COMMON / ROAD / MULTIMODAL</code> (D11) đang{' '}
                <strong>chờ TV2 xác nhận</strong>; giao diện không tự gộp đầu
                kéo <code>KCN → ICD</code> hay nâng hạ ICD vào xe tải thẳng và
                không tự cộng tổng trên Frontend (D2).
              </p>

              {tariffs.length === 0 ? (
                <p className="text-muted">
                  Chưa có biểu phí nào trong nguồn dữ liệu hiện tại. Khi thiếu
                  biểu phí, Optimizer trả <code>INSUFFICIENT_DATA</code> (D3).
                </p>
              ) : (
                <div className="f4-tariff-groups">
                  {[
                    {
                      key: 'road',
                      title: `${TRANSPORT_MODE_LABELS.road} (${roadTariffs.length})`,
                      items: roadTariffs,
                    },
                    {
                      key: 'waterway',
                      title: `${TRANSPORT_MODE_LABELS.waterway} (${waterwayTariffs.length})`,
                      items: waterwayTariffs,
                    },
                  ].map((group) => (
                    <div key={group.key} className="f4-tariff-group">
                      <p className="f4-tariff-groups__label">{group.title}</p>
                      <div className="f4-tariff-list">
                        {group.items.map((t) => {
                          const containerTag = detectTariffContainerTag(t)
                          const icdOrFirstMile = isIcdOrFirstMileTariff(t)
                          return (
                            <label key={t.id} className="f4-tariff-item">
                              <input
                                type="checkbox"
                                checked={selectedTariffIds.includes(t.id)}
                                disabled={submitting}
                                onChange={() => toggleTariff(t.id)}
                              />
                              <div className="f4-tariff-item__body">
                                <div className="f4-tariff-item__title">
                                  <span>{t.name}</span>
                                  <strong className="cell-mono">
                                    {formatVndString(t.amountVnd)}
                                  </strong>
                                </div>
                                <div className="f4-tariff-item__meta">
                                  <span>{FEE_KIND_LABELS[t.feeKind]}</span>
                                  <span>·</span>
                                  <span>{FEE_BASIS_LABELS[t.basis]}</span>
                                  {containerTag !== 'unspecified' && (
                                    <>
                                      <span>·</span>
                                      <span>
                                        Áp dụng mẫu:{' '}
                                        {containerTag === '20ft'
                                          ? '20 ft'
                                          : '40 ft'}
                                      </span>
                                    </>
                                  )}
                                  <span>·</span>
                                  <span>Phạm vi D11: Chờ TV2</span>
                                </div>
                                {icdOrFirstMile && (
                                  <div className="f4-tariff-item__note">
                                    Phí chặng đầu / tại ICD — không xếp vào
                                    phương án xe tải trực tiếp.
                                  </div>
                                )}
                              </div>
                            </label>
                          )
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {tariffs.length > 0 && (
                <details className="f4-tech-details">
                  <summary>Xem mã kỹ thuật biểu phí (F1)</summary>
                  <ul>
                    {tariffs.map((t) => (
                      <li key={`tech-${t.id}`}>
                        <code>{t.code}</code> — {t.name}
                        {t.route ? ` (tuyến ${t.route.code})` : ''}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>

            {dataMode === 'mock' && effectiveMode === 'fixture_preview' && (
              <div className="f4-mock-selector">
                <label className="form-field">
                  <span>
                    Kịch bản phản hồi D3 cố định (UI-only Mock fixture)
                  </span>
                  <select
                    className="field-select"
                    value={mockScenario}
                    disabled={submitting}
                    onChange={(e) => {
                      clearPreviousOutcome()
                      setMockScenario(
                        e.target.value as MockBreakevenScenarioKey,
                      )
                    }}
                  >
                    {MOCK_BREAKEVEN_SCENARIOS.map((sc) => (
                      <option key={sc.key} value={sc.key}>
                        {sc.label}
                      </option>
                    ))}
                  </select>
                  <span className="field-hint">
                    {
                      MOCK_BREAKEVEN_SCENARIOS.find(
                        (sc) => sc.key === mockScenario,
                      )?.description
                    }
                  </span>
                </label>
              </div>
            )}

            {validationError && (
              <div className="form-error-banner" role="alert">
                <AlertCircleIcon size={16} />
                <span>{validationError}</span>
              </div>
            )}

            <div className="form-skeleton__actions">
              <button
                type="submit"
                className="btn btn--primary"
                disabled={submitting}
              >
                {submitting ? (
                  <>
                    <RefreshIcon size={15} className="spin" />
                    <span>Đang xử lý…</span>
                  </>
                ) : dataMode === 'mock' &&
                  effectiveMode === 'fixture_preview' ? (
                  <span>Xem kết quả mẫu D3</span>
                ) : (
                  <span>Kiểm tra &amp; chạy tính hòa vốn</span>
                )}
              </button>
            </div>
          </form>
        </SectionCard>

        <SectionCard
          title="Kết quả hòa vốn & diễn giải (D2 / D3 / D9)"
          description="Làm nổi bật kết quả chính, tách rõ phạm vi mẫu cố định và giữ nguyên chuỗi phân số D9."
          headerRight={
            statusMeta ? (
              <StatusBadge tone={statusMeta.tone} dot>
                {statusMeta.label}
              </StatusBadge>
            ) : (
              <StatusBadge tone="neutral">Chưa có kết quả</StatusBadge>
            )
          }
        >
          {staleNotice && !submitting && (
            <div className="f4-stale-banner" role="status">
              <InfoIcon size={16} />
              <span>{staleNotice}</span>
            </div>
          )}

          {submitting && (
            <StateNotice
              kind="loading"
              title="Đang xử lý yêu cầu tính hòa vốn…"
              description={
                dataMode === 'mock'
                  ? effectiveMode === 'fixture_preview'
                    ? 'Đang nạp fixture phản hồi D3 cố định (UI-only).'
                    : 'Đang kiểm tra tính đầy đủ của dữ liệu đầu vào theo D3/D14.'
                  : 'Đang chờ phản hồi từ NestJS Backend.'
              }
            />
          )}

          {!submitting && submitError && (
            <StateNotice
              kind="error"
              title={submitError.title}
              description={submitError.message}
              actionLabel="Thử lại"
              onAction={() => {
                void runBreakeven()
              }}
            />
          )}

          {!submitting && !submitError && incompatibleFixtureNotice && (
            <div className="f4-warning-box" role="status">
              <AlertCircleIcon size={20} />
              <div>
                <p className="f4-warning-box__title">
                  {incompatibleFixtureNotice.title}
                </p>
                <p className="f4-warning-box__desc">
                  {incompatibleFixtureNotice.description}
                </p>
              </div>
            </div>
          )}

          {!submitting && !submitError && readyNotice && (
            <StateNotice
              kind="empty"
              title={readyNotice.title}
              description={readyNotice.description}
            />
          )}

          {!submitting &&
            !submitError &&
            !incompatibleFixtureNotice &&
            !readyNotice &&
            !result && (
              <StateNotice
                kind="empty"
                title={
                  dataMode === 'api'
                    ? 'API Mode: Chưa tích hợp POST /api/v1/hoa-von'
                    : effectiveMode === 'input_check'
                      ? 'Chế độ kiểm tra theo đầu vào (Preflight)'
                      : 'Chế độ xem kết quả mẫu cố định (Fixture D3)'
                }
                description={
                  dataMode === 'api'
                    ? 'Backend chưa triển khai endpoint F4 (D1). Bạn có thể chuyển sang Mock Mode ở thanh trên cùng để kiểm tra thiếu/đủ đầu vào hoặc xem fixture D3.'
                    : effectiveMode === 'input_check'
                      ? 'Chọn lô hàng, biểu phí và tiền phạt π rồi bấm nút để kiểm tra điều kiện đầu vào (sẽ trả INSUFFICIENT_DATA nếu thiếu dữ liệu bắt buộc).'
                      : 'Chọn lô hàng khớp cỡ container của fixture và bấm "Xem kết quả mẫu D3" để đối chiếu giao diện các trạng thái.'
                }
              />
            )}

          {!submitting && !submitError && result && (
            <div className="f4-result-stack">
              <div className="f4-result-badges">
                {result.data_status === 'synthetic' && (
                  <StatusBadge tone="warning" dot>
                    DỮ LIỆU MÔ PHỎNG (SYNTHETIC / MOCK)
                  </StatusBadge>
                )}
                {result.fixture_container_label && (
                  <StatusBadge tone="info">
                    {result.fixture_container_label}
                  </StatusBadge>
                )}
              </div>

              {fixtureInputGapHint && (
                <div className="f4-stale-banner" role="note">
                  <InfoIcon size={16} />
                  <span>{fixtureInputGapHint}</span>
                </div>
              )}

              <div className="f4-breakeven-box">
                <div className="f4-breakeven-box__metric">
                  <span>Điểm hòa vốn (breakeven_point · chuỗi D9)</span>
                  <strong className="cell-mono">
                    {result.breakeven_point ?? 'Chưa có dữ liệu'}
                  </strong>
                </div>
                <div className="f4-pstar-row">
                  <span>Chỉ số p* (breakeven_p_star)</span>
                  <strong>
                    {result.breakeven_p_star ??
                      'Chưa đồng nhất với điểm hòa vốn (chờ TV1 xác nhận D9)'}
                  </strong>
                </div>
                <p className="f4-breakeven-box__interp">
                  {result.interpretation}
                </p>
                {result.breakeven_point !== null && (
                  <p className="field-hint">
                    Giữ nguyên chuỗi nguyên bản từ contract (D9); giao diện không
                    tự gán đơn vị hoặc ý nghĩa cho giá trị này.
                  </p>
                )}
              </div>

              <div className="f4-cost-compare">
                <article className="kpi-tile">
                  <span className="kpi-tile__label">
                    Chi phí Đường bộ (tham chiếu)
                  </span>
                  <strong className="kpi-tile__value cell-mono">
                    {result.road_total_vnd !== null
                      ? formatVndString(result.road_total_vnd)
                      : 'Chưa có dữ liệu'}
                  </strong>
                  <span className="kpi-tile__hint">
                    Không biến null thành 0
                  </span>
                </article>

                <article className="kpi-tile">
                  <span className="kpi-tile__label">
                    Chi phí Đa phương thức (tham chiếu)
                  </span>
                  <strong className="kpi-tile__value cell-mono">
                    {result.multimodal_total_vnd !== null
                      ? formatVndString(result.multimodal_total_vnd)
                      : 'Chưa có dữ liệu'}
                  </strong>
                  <span className="kpi-tile__hint">
                    Không biến null thành 0
                  </span>
                </article>
              </div>

              {result.cost_scope_label && (
                <p className="f4-scope-note">{result.cost_scope_label}</p>
              )}

              {result.missing_items.length > 0 && (
                <div className="f4-missing-box" role="status">
                  <strong>
                    Danh sách hạng mục còn thiếu (<code>missing_items</code> theo
                    đề xuất D3/D14):
                  </strong>
                  <ul>
                    {result.missing_items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {result.breakdown.length > 0 && (
                <div className="detail-section">
                  <h3 className="detail-section__title">
                    Chi tiết khoản phí (breakdown D2 / D11)
                  </h3>
                  <div className="table-wrap">
                    <table className="data-table f4-breakdown-table">
                      <thead>
                        <tr>
                          <th scope="col">Khoản phí</th>
                          <th scope="col">Phạm vi</th>
                          <th scope="col">Đơn vị</th>
                          <th scope="col">Số tiền (VND)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.breakdown.map((row) => (
                          <tr key={row.item_id}>
                            <td>
                              <div className="cell-primary">{row.label}</div>
                              <div className="cell-secondary">
                                Cỡ cont:{' '}
                                {row.container_type === 'all'
                                  ? 'Tất cả'
                                  : row.container_type === '20ft'
                                    ? '20 ft'
                                    : '40 ft'}
                              </div>
                            </td>
                            <td>{APPLIES_TO_LABELS[row.applies_to]}</td>
                            <td>{FEE_BASIS_LABELS[row.basis]}</td>
                            <td className="cell-mono">
                              {formatVndString(row.amount_vnd)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <details className="f4-tech-details">
                    <summary>
                      Chi tiết mã kỹ thuật &amp; nguồn khoản phí (D2 / D11)
                    </summary>
                    <p className="field-hint">
                      Contract đề xuất: <code>{result.contract_version}</code>
                    </p>
                    <ul>
                      {result.breakdown.map((row) => (
                        <li key={`meta-${row.item_id}`}>
                          <code>{row.item_id}</code> · Trạng thái:{' '}
                          <code>{row.status}</code> · Nguồn:{' '}
                          <code>{row.source_id}</code>
                        </li>
                      ))}
                    </ul>
                  </details>
                </div>
              )}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  )
}
