import {
  EIR_MAX_FILE_BYTES,
  EIR_MAX_IMAGE_PIXELS,
  OCR_CONTRACT_VERSION,
  type EirExtractedFields,
  type EirFieldError,
  type EirSuggestion,
  type EirValidateResponse,
} from '../types/eir'

export type ClientEirFileCheckResult =
  | {
      ok: true
      detectedMimeType: 'application/pdf' | 'image/jpeg' | 'image/png'
      kindLabel: string
    }
  | {
      ok: false
      code: 'FILE_TOO_LARGE' | 'UNSUPPORTED_MEDIA_TYPE' | 'UNREADABLE_DOCUMENT'
      message: string
    }

function startsWithBytes(buf: Uint8Array, sig: number[]): boolean {
  if (buf.length < sig.length) return false
  return sig.every((byte, idx) => buf[idx] === byte)
}

async function readImageDimensions(
  file: File,
): Promise<{ width: number; height: number }> {
  const url = URL.createObjectURL(file)
  try {
    const dims = await new Promise<{ width: number; height: number }>(
      (resolve, reject) => {
        const img = new Image()
        img.onload = () => {
          resolve({ width: img.naturalWidth, height: img.naturalHeight })
        }
        img.onerror = () => {
          reject(new Error('UNREADABLE_IMAGE'))
        }
        img.src = url
      },
    )
    return dims
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * Mirrors TV3 upload guards from services/ocr/src/bargelink_ocr/detect.py & limits.py:
 * - <= 10 MB
 * - Magic-byte inspection (PDF / JPEG / PNG), not extension or MIME alone
 * - Image pixel count <= 25 MP
 */
export async function validateClientEirUpload(
  file: File,
): Promise<ClientEirFileCheckResult> {
  if (file.size <= 0) {
    return {
      ok: false,
      code: 'UNREADABLE_DOCUMENT',
      message: 'Tệp rỗng hoặc không đọc được nội dung.',
    }
  }
  if (file.size > EIR_MAX_FILE_BYTES) {
    return {
      ok: false,
      code: 'FILE_TOO_LARGE',
      message: 'File vượt quá giới hạn 10 MB theo OCR contract.',
    }
  }

  let head: Uint8Array
  try {
    head = new Uint8Array(await file.slice(0, 16).arrayBuffer())
  } catch {
    return {
      ok: false,
      code: 'UNREADABLE_DOCUMENT',
      message: 'Không đọc được nội dung tệp.',
    }
  }

  // %PDF-
  if (startsWithBytes(head, [0x25, 0x50, 0x44, 0x46, 0x2d])) {
    return {
      ok: true,
      detectedMimeType: 'application/pdf',
      kindLabel: 'PDF (xác định qua magic bytes %PDF-)',
    }
  }

  // FF D8 FF (JPEG)
  const isJpeg = startsWithBytes(head, [0xff, 0xd8, 0xff])
  // 89 50 4E 47 0D 0A 1A 0A (PNG)
  const isPng = startsWithBytes(
    head,
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  )

  if (!isJpeg && !isPng) {
    return {
      ok: false,
      code: 'UNSUPPORTED_MEDIA_TYPE',
      message: 'Chỉ hỗ trợ PDF, JPEG, PNG (xác định theo nội dung file).',
    }
  }

  try {
    const { width, height } = await readImageDimensions(file)
    if (width * height > EIR_MAX_IMAGE_PIXELS) {
      return {
        ok: false,
        code: 'FILE_TOO_LARGE',
        message: 'Ảnh có quá nhiều điểm ảnh (giới hạn 25 MP theo OCR contract).',
      }
    }
  } catch {
    return {
      ok: false,
      code: 'UNREADABLE_DOCUMENT',
      message: 'Không đọc được file ảnh JPEG/PNG.',
    }
  }

  return {
    ok: true,
    detectedMimeType: isJpeg ? 'image/jpeg' : 'image/png',
    kindLabel: isJpeg
      ? 'Ảnh JPEG (xác định qua magic bytes)'
      : 'Ảnh PNG (xác định qua magic bytes)',
  }
}

// ---- Mock Mode validation mirroring TV3 iso6346.py / catalog.py / suggestions.py / validation.py ----

const PREFIX_RE = /^[A-Z]{3}[UJZ][0-9]{6}$/
const LETTER_VALUES: Record<string, number> = {
  A: 10,
  B: 12,
  C: 13,
  D: 14,
  E: 15,
  F: 16,
  G: 17,
  H: 18,
  I: 19,
  J: 20,
  K: 21,
  L: 23,
  M: 24,
  N: 25,
  O: 26,
  P: 27,
  Q: 28,
  R: 29,
  S: 30,
  T: 31,
  U: 32,
  V: 34,
  W: 35,
  X: 36,
  Y: 37,
  Z: 38,
}

const KNOWN_ISSUERS = ['ICD001', 'PORT001'] as const

const TEXTUAL_DRY_TEU: Record<string, 1 | 2> = {
  '20GP': 1,
  '20DC': 1,
  '20DV': 1,
  '20ST': 1,
  '40GP': 2,
  '40DC': 2,
  '40DV': 2,
  '40HC': 2,
  '40HQ': 2,
  '40ST': 2,
}

const ISO_SIZE_TYPE_RE = /^([0-9A-Z])([0-9A-Z])([A-Z])([0-9])$/
const UTC_PATTERN_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})Z$/

const LOOKALIKES: Record<string, string> = {
  O: '0',
  '0': 'O',
  I: '1',
  '1': 'I',
  S: '5',
  '5': 'S',
  B: '8',
  '8': 'B',
}

export function isValidIso6346(containerNumber: string): boolean {
  if (containerNumber.length !== 11 || !/^\d$/.test(containerNumber[10])) {
    return false
  }
  const prefix = containerNumber.slice(0, 10)
  if (!PREFIX_RE.test(prefix)) return false
  let total = 0
  for (let i = 0; i < 10; i += 1) {
    const ch = prefix[i]
    const val = /\d/.test(ch) ? Number(ch) : LETTER_VALUES[ch]
    total += val * 2 ** i
  }
  return (total % 11) % 10 === Number(containerNumber[10])
}

function suggestContainerMock(value: string): EirSuggestion | null {
  const upper = value.trim().toUpperCase()
  if (!upper || isValidIso6346(upper)) return null
  const positions: number[] = []
  for (let i = 0; i < upper.length; i += 1) {
    if (upper[i] in LOOKALIKES) positions.push(i)
  }
  const found = new Set<string>()
  const testSwap = (indices: number[]) => {
    const chars = upper.split('')
    for (const idx of indices) {
      chars[idx] = LOOKALIKES[chars[idx]]
    }
    const candidate = chars.join('')
    if (isValidIso6346(candidate)) found.add(candidate)
  }
  for (let i = 0; i < positions.length; i += 1) {
    testSwap([positions[i]])
    for (let j = i + 1; j < positions.length; j += 1) {
      testSwap([positions[i], positions[j]])
    }
  }
  if (found.size !== 1) return null
  const [onlyCandidate] = Array.from(found)
  return {
    field: 'container_number',
    value: onlyCandidate,
    reason:
      'Thay ký tự dễ nhầm (O/0, I/1, S/5, B/8) cho đúng một số hợp lệ ISO 6346; cần người dùng tự kiểm tra và xác nhận.',
  }
}

function foldLookalike(raw: string): string {
  const map: Record<string, string> = {
    O: '0',
    I: '1',
    L: '1',
    S: '5',
    B: '8',
  }
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .split('')
    .map((ch) => map[ch] ?? ch)
    .join('')
}

function suggestIssuerMock(value: string): EirSuggestion | null {
  const matches = KNOWN_ISSUERS.filter(
    (code) => foldLookalike(code) === foldLookalike(value),
  )
  if (matches.length !== 1) return null
  return {
    field: 'issuer_code',
    value: matches[0],
    reason:
      'Nơi phát giống mã trong danh mục sau khi đổi ký tự dễ nhầm (O/0, I/1, S/5, B/8); cần người dùng tự kiểm tra và xác nhận.',
  }
}

export function classifySizeTypeMock(code: string): {
  known: boolean
  teu: 1 | 2 | null
  dry: boolean
} {
  const normalized = code.trim().toUpperCase()
  if (normalized in TEXTUAL_DRY_TEU) {
    return { known: true, teu: TEXTUAL_DRY_TEU[normalized], dry: true }
  }
  const m = ISO_SIZE_TYPE_RE.exec(normalized)
  if (!m) return { known: false, teu: null, dry: false }
  const length = m[1]
  const group = m[3]
  const teu = length === '2' ? 1 : length === '4' ? 2 : null
  return { known: true, teu, dry: group === 'G' }
}

export function parseStrictUtcTimestamp(raw: string): Date | null {
  const m = UTC_PATTERN_RE.exec(raw)
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  const hour = Number(m[4])
  const minute = Number(m[5])
  const second = Number(m[6])
  const d = new Date(Date.UTC(year, month - 1, day, hour, minute, second))
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day ||
    d.getUTCHours() !== hour ||
    d.getUTCMinutes() !== minute ||
    d.getUTCSeconds() !== second
  ) {
    return null
  }
  return d
}

/**
 * Mock Mode mirror of POST /v1/validate from services/ocr/src/bargelink_ocr/validation.py.
 * Used ONLY in Mock Mode when testing re-validation after user edits.
 */
export function validateEirFieldsMock(
  fields: EirExtractedFields,
): EirValidateResponse {
  const errors: EirFieldError[] = []
  const suggestions: EirSuggestion[] = []

  const addMissing = (field: string) => {
    errors.push({
      field,
      code: 'MISSING_FIELD',
      message: `Không tìm thấy trường ${field} trên phiếu.`,
      blocking: true,
    })
  }

  if (!fields.container_number) {
    addMissing('container_number')
  } else if (!isValidIso6346(fields.container_number)) {
    const c = fields.container_number
    const isCheckDigitOnly =
      c.length === 11 && PREFIX_RE.test(c.slice(0, 10)) && /\d/.test(c[10])
    errors.push({
      field: 'container_number',
      code: isCheckDigitOnly ? 'ISO6346_CHECK_DIGIT' : 'ISO6346_SYNTAX',
      message: isCheckDigitOnly
        ? 'Chữ số kiểm tra ISO 6346 không khớp.'
        : 'Số container sai cú pháp ISO 6346 (3 chữ + U/J/Z + 7 số).',
      blocking: true,
    })
    const hint = suggestContainerMock(c)
    if (hint) suggestions.push(hint)
  }

  if (!fields.size_type_code) {
    addMissing('size_type_code')
  } else {
    const info = classifySizeTypeMock(fields.size_type_code)
    if (!info.known) {
      errors.push({
        field: 'size_type_code',
        code: 'UNKNOWN_SIZE_TYPE',
        message: 'Mã kích cỡ/loại không hợp lệ.',
        blocking: true,
      })
    } else if (!info.dry || info.teu === null) {
      errors.push({
        field: 'size_type_code',
        code: 'OUT_OF_SCOPE_EQUIPMENT',
        message: 'Chỉ hỗ trợ container khô 20/40 ft.',
        blocking: true,
      })
    } else if (fields.teu !== info.teu) {
      errors.push({
        field: 'size_type_code',
        code: 'TEU_MISMATCH',
        message: 'TEU không khớp mã kích cỡ.',
        blocking: true,
      })
    }
  }

  if (!fields.issuer_code) {
    addMissing('issuer_code')
  } else if (
    !KNOWN_ISSUERS.includes(
      fields.issuer_code as (typeof KNOWN_ISSUERS)[number],
    )
  ) {
    errors.push({
      field: 'issuer_code',
      code: 'UNKNOWN_ISSUER',
      message: 'Nơi phát không có trong danh mục.',
      blocking: true,
    })
    const issuerHint = suggestIssuerMock(fields.issuer_code)
    if (issuerHint) suggestions.push(issuerHint)
  }

  if (!fields.transaction_type) {
    addMissing('transaction_type')
  }

  if (!fields.event_time_utc) {
    addMissing('event_time_utc')
  } else {
    const parsed = parseStrictUtcTimestamp(fields.event_time_utc)
    const minTime = Date.UTC(2020, 0, 1, 0, 0, 0)
    const maxTime = Date.now() + 30 * 24 * 60 * 60 * 1000
    if (!parsed) {
      errors.push({
        field: 'event_time_utc',
        code: 'INVALID_TIME',
        message: 'Định dạng thời gian UTC phải là YYYY-MM-DDTHH:MM:SSZ.',
        blocking: true,
      })
    } else if (parsed.getTime() < minTime || parsed.getTime() > maxTime) {
      errors.push({
        field: 'event_time_utc',
        code: 'TIME_OUT_OF_RANGE',
        message: 'Ngày giờ nằm ngoài khoảng hợp lý.',
        blocking: true,
      })
    }
  }

  if (fields.vehicle_mode === null || fields.vehicle_mode === 'unknown') {
    errors.push({
      field: 'vehicle_mode',
      code: 'VEHICLE_UNKNOWN',
      message: 'Chưa phân loại được xe hay sà lan.',
      blocking: false,
    })
  }

  return {
    contract_version: OCR_CONTRACT_VERSION,
    validation_errors: errors,
    suggestions,
    can_confirm: !errors.some((e) => e.blocking),
  }
}
