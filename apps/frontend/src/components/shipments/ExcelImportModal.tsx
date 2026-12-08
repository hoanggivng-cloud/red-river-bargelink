import { useState, type ChangeEvent } from 'react'
import {
  ApiClientError,
  formatApiError,
  type ImportIssue,
  type ImportRowCounts,
} from '../../api/client'
import { useDataMode } from '../../context/useDataMode'
import type { ExcelImportSuccessResponse } from '../../types/shipments'
import { AlertCircleIcon, CheckCircleIcon, InfoIcon } from '../icons/AppIcons'
import { ModalDialog } from '../ui/ModalDialog'
import { StatusBadge } from '../ui/StatusBadge'

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024

type ExcelImportModalProps = {
  open: boolean
  onClose: () => void
  onImported: (result: ExcelImportSuccessResponse) => void
}

type ImportErrorState = {
  title: string
  message: string
  code: string | null
  totalRows?: number
  rowCounts?: ImportRowCounts
  issues: ImportIssue[]
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`
}

function RowCountsSummary({ counts }: { counts: ImportRowCounts }) {
  return (
    <div className="import-counts-grid">
      <div className="import-count-chip">
        <span>Locations</span>
        <strong>{counts.Locations}</strong>
      </div>
      <div className="import-count-chip">
        <span>Routes</span>
        <strong>{counts.Routes}</strong>
      </div>
      <div className="import-count-chip">
        <span>Tariffs</span>
        <strong>{counts.Tariffs}</strong>
      </div>
      <div className="import-count-chip import-count-chip--primary">
        <span>Shipments</span>
        <strong>{counts.Shipments}</strong>
      </div>
    </div>
  )
}

export function ExcelImportModal({
  open,
  onClose,
  onImported,
}: ExcelImportModalProps) {
  const { dataService, dataMode } = useDataMode()
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState<string | null>(null)
  const [dryRunResult, setDryRunResult] =
    useState<ExcelImportSuccessResponse | null>(null)
  const [errorState, setErrorState] = useState<ImportErrorState | null>(null)
  const [confirmedRealImport, setConfirmedRealImport] = useState(false)
  const [runningMode, setRunningMode] = useState<'dryRun' | 'commit' | null>(
    null,
  )

  const busy = runningMode !== null

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null
    setDryRunResult(null)
    setErrorState(null)
    setConfirmedRealImport(false)

    if (!file) {
      setSelectedFile(null)
      setFileError(null)
      return
    }

    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      setSelectedFile(null)
      setFileError('Chỉ chấp nhận tệp định dạng .xlsx theo mẫu của nhóm.')
      return
    }
    if (file.size === 0) {
      setSelectedFile(null)
      setFileError('Tệp .xlsx đang rỗng (0 bytes).')
      return
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setSelectedFile(null)
      setFileError(
        `Dung lượng tệp (${formatBytes(file.size)}) vượt quá giới hạn tối đa 5 MiB.`,
      )
      return
    }

    setSelectedFile(file)
    setFileError(null)
  }

  const handleError = (error: unknown, committing = false) => {
    const formatted = formatApiError(error)
    if (error instanceof ApiClientError && error.payload) {
      const payload = error.payload
      const issues = Array.isArray(payload.errors) ? payload.errors : []
      setErrorState({
        title: formatted.title,
        message: formatted.message,
        code: error.code,
        totalRows: payload.totalRows,
        rowCounts: payload.rowCounts,
        issues,
      })
      return
    }
    setErrorState({
      title: formatted.title,
      message: committing && formatted.isOffline
        ? `${formatted.message} Hãy kiểm tra các bản ghi trước khi thử lại.`
        : formatted.message,
      code: null,
      issues: [],
    })
  }

  const runDryRun = async () => {
    if (!selectedFile || busy) return
    setRunningMode('dryRun')
    setErrorState(null)
    setDryRunResult(null)
    setConfirmedRealImport(false)
    try {
      const result = await dataService.importExcelWorkbook(selectedFile, true)
      setDryRunResult(result)
    } catch (error: unknown) {
      handleError(error)
    } finally {
      setRunningMode(null)
    }
  }

  const runCommitImport = async () => {
    if (!selectedFile || !dryRunResult || !confirmedRealImport || busy) return
    setRunningMode('commit')
    setErrorState(null)
    try {
      const result = await dataService.importExcelWorkbook(selectedFile, false)
      onImported(result)
    } catch (error: unknown) {
      handleError(error, true)
      setDryRunResult(null)
      setConfirmedRealImport(false)
    } finally {
      setRunningMode(null)
    }
  }

  const hasNonShipmentRows =
    dryRunResult !== null &&
    (dryRunResult.rowCounts.Locations > 0 ||
      dryRunResult.rowCounts.Routes > 0 ||
      dryRunResult.rowCounts.Tariffs > 0)

  return (
    <ModalDialog
      open={open}
      title="Import workbook Excel (.xlsx)"
      subtitle="Tích hợp POST /api/v1/imports/excel (dryRun=true kiểm tra trước khi ghi thật)."
      onClose={() => {
        if (!busy) onClose()
      }}
      footer={
        <div className="dialog-actions">
          <button
            type="button"
            className="btn btn--secondary"
            disabled={busy}
            onClick={onClose}
          >
            Đóng
          </button>
          <button
            type="button"
            className="btn btn--secondary"
            disabled={!selectedFile || busy}
            onClick={runDryRun}
          >
            {runningMode === 'dryRun'
              ? 'Đang kiểm tra (dry-run)…'
              : '1. Kiểm tra dữ liệu (dryRun=true)'}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            disabled={!dryRunResult || !confirmedRealImport || busy}
            onClick={runCommitImport}
          >
            {runningMode === 'commit'
              ? 'Đang nhập dữ liệu…'
              : '2. Xác nhận nhập thật (dryRun=false)'}
          </button>
        </div>
      }
    >
      <div className="import-modal">
        {dataMode === 'mock' && (
          <div className="form-note">
            <strong>Chế độ MOCK DATA:</strong> Kết quả{' '}
            <code>dryRun=true/false</code> ở chế độ này chỉ mô phỏng phản hồi
            giao diện (UI-only), <strong>không</strong> kiểm tra nội dung
            workbook bằng Backend ExcelJS và không ghi vào PostgreSQL.
          </div>
        )}
        <div className="import-contract-box">
          <div className="import-contract-box__head">
            <InfoIcon size={16} />
            <strong>
              Lưu ý hợp đồng &amp; phạm vi (Excel Import v1 — PROPOSED TV5)
            </strong>
            <StatusBadge tone="warning">Chưa chốt Lead</StatusBadge>
          </div>
          <ul>
            <li>
              Contract <code>POST /api/v1/imports/excel</code> hiện là đề xuất
              của TV5 trong <code>docs/api/excel-import-v1.md</code>, chưa được
              Technical Lead phê duyệt chính thức.
            </li>
            <li>
              Chế độ ghi là <strong>insert-only</strong> trong 1 transaction{' '}
              <code>Serializable</code>; lỗi ở bất kỳ dòng nào sẽ rollback toàn
              bộ và không ghi đè bản ghi đã tồn tại.
            </li>
            <li>
              <strong>Phạm vi nhiều sheet:</strong> Importer hỗ trợ đồng thời 4
              sheet (<code>Locations</code>, <code>Routes</code>,{' '}
              <code>Tariffs</code>, <code>Shipments</code>). Nếu chỉ muốn nhập
              lô hàng, hãy để trống các sheet danh mục trong workbook mẫu; không
              nhập nhầm dữ liệu nghiên cứu chưa duyệt vào cơ sở dữ liệu dùng
              chung.
            </li>
          </ul>
          <div className="import-template-row">
            <span>
              Mẫu chuẩn: <code>docs/templates/excel-import-v1.xlsx</code> (bản
              sao nguyên vẹn phía Frontend, TV5 v1 đề xuất)
            </span>
            <a
              href="/templates/excel-import-v1.xlsx"
              download="excel-import-v1.xlsx"
              className="btn btn--secondary btn--sm"
            >
              Tải workbook mẫu (.xlsx)
            </a>
          </div>
        </div>

        <label className="form-field">
          <span>Chọn tệp Excel (.xlsx, tối đa 5 MiB)</span>
          <input
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="file-input"
            disabled={busy}
            onChange={handleFileChange}
          />
          {selectedFile && (
            <span className="field-hint">
              Đã chọn: <strong>{selectedFile.name}</strong> (
              {formatBytes(selectedFile.size)})
            </span>
          )}
          {fileError && <span className="field-error">{fileError}</span>}
        </label>

        {errorState && (
          <div className="import-error-panel" role="alert">
            <div className="import-error-panel__head">
              <AlertCircleIcon size={18} />
              <div>
                <strong>{errorState.title}</strong>
                <p>{errorState.message}</p>
              </div>
              {errorState.code && (
                <StatusBadge tone="danger">{errorState.code}</StatusBadge>
              )}
            </div>

            {errorState.rowCounts && (
              <div className="import-counts-wrap">
                <p className="import-counts-caption">
                  Tổng dòng dữ liệu phát hiện:{' '}
                  <strong>{errorState.totalRows ?? 'Chưa rõ'}</strong>
                </p>
                <RowCountsSummary counts={errorState.rowCounts} />
              </div>
            )}

            {errorState.issues.length > 0 && (
              <div className="table-wrap import-issues-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Sheet</th>
                      <th scope="col">Dòng</th>
                      <th scope="col">Trường</th>
                      <th scope="col">Lỗi chi tiết</th>
                    </tr>
                  </thead>
                  <tbody>
                    {errorState.issues.map((issue, idx) => (
                      <tr
                        key={`${issue.sheet}-${issue.row}-${issue.field}-${idx}`}
                      >
                        <td>
                          <code className="code-pill">{issue.sheet}</code>
                        </td>
                        <td className="cell-mono">{issue.row}</td>
                        <td className="cell-mono">{issue.field}</td>
                        <td>{issue.message}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {dryRunResult && (
          <div className="import-success-panel" role="status">
            <div className="import-success-panel__head">
              <CheckCircleIcon size={18} />
              <div>
                <strong>
                  Kiểm tra dry-run đạt ({dryRunResult.totalRows} dòng hợp lệ)
                </strong>
                <p>
                  Chưa có dữ liệu nào được ghi vào database (
                  <code>dryRun=true</code>).
                </p>
              </div>
              <StatusBadge tone="success">{dryRunResult.status}</StatusBadge>
            </div>

            <RowCountsSummary counts={dryRunResult.rowCounts} />

            {hasNonShipmentRows && (
              <div className="form-note">
                <strong>Cảnh báo phạm vi workbook:</strong> File có chứa dữ liệu
                thuộc các sheet danh mục (<code>Locations</code>:{' '}
                {dryRunResult.rowCounts.Locations}, <code>Routes</code>:{' '}
                {dryRunResult.rowCounts.Routes}, <code>Tariffs</code>:{' '}
                {dryRunResult.rowCounts.Tariffs}). Khi xác nhận nhập thật,
                Backend sẽ chèn thêm các bản ghi danh mục đó cùng lúc với{' '}
                <code>Shipments</code>.
              </div>
            )}

            <label className="checkbox-field">
              <input
                type="checkbox"
                checked={confirmedRealImport}
                disabled={busy}
                onChange={(e) => setConfirmedRealImport(e.target.checked)}
              />
              <span>
                Tôi đã rà soát số dòng trên và xác nhận nhập thật (insert-only)
                vào cơ sở dữ liệu.
              </span>
            </label>
          </div>
        )}
      </div>
    </ModalDialog>
  )
}
