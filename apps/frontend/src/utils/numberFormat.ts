/**
 * Display-boundary number formatting for Vietnamese users (vi-VN).
 *
 * Contract values (VND, kgCO₂e, probabilities) arrive as exact decimal strings
 * such as "18350000", "360.000" or "0.0320" where "." is the decimal point.
 * vi-VN uses "." for thousands and "," for decimals, so printing those strings
 * verbatim makes "360.000 kgCO₂e" read as three hundred sixty thousand. Every
 * screen must therefore format through these helpers; calculations keep the
 * raw strings. Strings are handled with BigInt (no floating point), missing
 * values are distinguished from zero, and values are never rescaled.
 */

export const NO_DATA = 'Chưa có dữ liệu'

const DECIMAL_STRING = /^([+-]?)(\d+)(?:\.(\d+))?$/

type Decimal = { negative: boolean; units: bigint; scale: number }

function parseDecimal(raw: unknown): Decimal | null {
  if (typeof raw === 'bigint') return { negative: raw < 0n, units: raw < 0n ? -raw : raw, scale: 0 }
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) return null
    return parseDecimal(numberToPlainString(raw))
  }
  if (typeof raw !== 'string') return null
  const match = DECIMAL_STRING.exec(raw.trim())
  if (!match) return null
  const fraction = match[3] ?? ''
  const units = BigInt(match[2] + fraction)
  return { negative: match[1] === '-' && units !== 0n, units, scale: fraction.length }
}

function numberToPlainString(value: number): string {
  // Avoid exponent notation (1e21, 1e-7) before exact parsing.
  return Math.abs(value) < 1e21
    ? value.toLocaleString('en-US', { useGrouping: false, maximumFractionDigits: 20 })
    : BigInt(Math.round(value)).toString()
}

/** Rounds half away from zero to `digits` fraction digits. */
function roundTo(decimal: Decimal, digits: number): Decimal {
  if (decimal.scale <= digits) return decimal
  const divisor = 10n ** BigInt(decimal.scale - digits)
  const units = (decimal.units * 2n + divisor) / (2n * divisor)
  return { negative: decimal.negative && units !== 0n, units, scale: digits }
}

function groupThousands(integerDigits: string): string {
  return integerDigits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

function render(decimal: Decimal, minFractionDigits: number): string {
  const digits = decimal.units.toString().padStart(decimal.scale + 1, '0')
  const integer = digits.slice(0, digits.length - decimal.scale) || '0'
  let fraction = decimal.scale > 0 ? digits.slice(digits.length - decimal.scale) : ''
  fraction = fraction.replace(/0+$/, '')
  if (fraction.length < minFractionDigits) fraction = fraction.padEnd(minFractionDigits, '0')
  return (decimal.negative ? '-' : '') + groupThousands(integer) + (fraction ? `,${fraction}` : '')
}

export type DecimalFormatOptions = {
  maxFractionDigits?: number
  minFractionDigits?: number
}

/**
 * Formats an exact decimal (string, number or bigint) in vi-VN notation.
 * Returns null for null, undefined, empty or non-numeric input — callers decide
 * how to show "missing", which is never rendered as 0.
 */
export function formatDecimalVi(
  raw: unknown,
  { maxFractionDigits = 3, minFractionDigits = 0 }: DecimalFormatOptions = {},
): string | null {
  const decimal = parseDecimal(raw)
  if (!decimal) return null
  return render(roundTo(decimal, maxFractionDigits), Math.min(minFractionDigits, maxFractionDigits))
}

function withUnit(raw: unknown, unit: string, options: DecimalFormatOptions, missing: string): string {
  const value = formatDecimalVi(raw, options)
  return value === null ? missing : `${value} ${unit}`
}

/** "18350000" → "18.350.000 VND" (whole đồng). */
export function formatVnd(raw: unknown, missing = NO_DATA): string {
  return withUnit(raw, 'VND', { maxFractionDigits: 0 }, missing)
}

/** "360.000" → "360 kgCO₂e"; "12.125" → "12,125 kgCO₂e". */
export function formatKgCo2eValue(raw: unknown, missing = NO_DATA, maxFractionDigits = 3): string {
  return withUnit(raw, 'kgCO₂e', { maxFractionDigits }, missing)
}

/** 6 → "6 TEU". */
export function formatTeu(raw: unknown, missing = NO_DATA): string {
  return withUnit(raw, 'TEU', { maxFractionDigits: 0 }, missing)
}

/** 33.3333 → "33,3%"; null → missing. */
export function formatPercentVi(value: unknown, fractionDigits = 1, missing = NO_DATA): string {
  const formatted = formatDecimalVi(value, {
    maxFractionDigits: fractionDigits,
    minFractionDigits: fractionDigits,
  })
  return formatted === null ? missing : `${formatted}%`
}

/** Probability in [0, 1] as a percentage: "0.0320" → "3,20%". */
export function formatProbabilityPercent(raw: unknown, fractionDigits = 2, missing = NO_DATA): string {
  const decimal = parseDecimal(raw)
  if (!decimal) return missing
  const percent: Decimal = decimal.scale >= 2
    ? { ...decimal, scale: decimal.scale - 2 }
    : { ...decimal, units: decimal.units * 10n ** BigInt(2 - decimal.scale), scale: 0 }
  return `${render(roundTo(percent, fractionDigits), fractionDigits)}%`
}

/** Exact quotient of a decimal by a positive integer, rounded to `digits`. */
function divideByInteger(raw: unknown, divisor: unknown, digits: number): Decimal | null {
  const decimal = parseDecimal(raw)
  const count = typeof divisor === 'number' && Number.isSafeInteger(divisor) ? divisor : null
  if (!decimal || count === null || count <= 0) return null
  const scaleUp = 10n ** BigInt(digits)
  const numerator = decimal.units * scaleUp
  const denominator = BigInt(count) * 10n ** BigInt(decimal.scale)
  const units = (numerator * 2n + denominator) / (2n * denominator)
  return { negative: decimal.negative && units !== 0n, units, scale: digits }
}

/** "125034200" over 39 TEU → "3.206.005 VND/TEU" (whole đồng). */
export function formatVndPerTeu(costVnd: unknown, teu: unknown, missing = NO_DATA): string {
  const quotient = divideByInteger(costVnd, teu, 0)
  return quotient ? `${render(quotient, 0)} VND/TEU` : missing
}

/** "3248" over 39 TEU → "83,28 kgCO₂e/TEU". */
export function formatKgCo2ePerTeu(co2eKg: unknown, teu: unknown, missing = NO_DATA): string {
  const quotient = divideByInteger(co2eKg, teu, 2)
  return quotient ? `${render(quotient, 2)} kgCO₂e/TEU` : missing
}

/** A pre-computed per-TEU intensity (number or decimal string). */
export function formatKgCo2ePerTeuValue(value: unknown, missing = NO_DATA): string {
  return withUnit(value, 'kgCO₂e/TEU', { maxFractionDigits: 2 }, missing)
}

/** Compact axis label (VND or kgCO₂e): 22_550_000 → "22,6 tr"; 950_000 → "950 N". */
export function formatCompactNumber(value: number): string {
  if (!Number.isFinite(value)) return ''
  const abs = Math.abs(value)
  if (abs >= 1_000_000_000) return `${formatDecimalVi(value / 1_000_000_000, { maxFractionDigits: 1 })} tỷ`
  if (abs >= 1_000_000) return `${formatDecimalVi(value / 1_000_000, { maxFractionDigits: 1 })} tr`
  if (abs >= 1_000) return `${formatDecimalVi(value / 1_000, { maxFractionDigits: 1 })} N`
  return formatDecimalVi(value, { maxFractionDigits: 0 }) ?? ''
}
