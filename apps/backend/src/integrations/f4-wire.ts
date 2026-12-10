export const F4_CONTRACT_VERSION = 'f4.1' as const;
export const F4_MAX_BODY_BYTES = 256 * 1024;
export const F4_MAX_COST_ITEMS = 200;
export const F4_MAX_CONTAINERS = 500;
export const F4_MAX_AMOUNT_VND = 1_000_000_000_000;
export const F4_MAX_TOTAL_VND = 1_000_000_000_000_000n;

export type F4DataStatus = 'real' | 'estimated' | 'synthetic';
export type F4Scope = 'ROAD' | 'MULTIMODAL' | 'COMMON';
export type F4Basis = 'PER_CONTAINER' | 'PER_TEU' | 'PER_TRIP' | 'PER_LOT';
export type F4Applicability = 'APPLIES' | 'NOT_APPLICABLE' | 'INCLUDED_IN';
export type F4Status =
  | 'OK'
  | 'NO_BREAKEVEN'
  | 'BARGE_RISK_INFEASIBLE'
  | 'BARGE_CAPACITY_INFEASIBLE'
  | 'INSUFFICIENT_DATA';
export type F4Recommendation = 'ROAD' | 'MULTIMODAL' | 'INDIFFERENT';

export interface F4CostItem {
  item_id: string;
  cost_code: string;
  scope: F4Scope;
  applies_to: '20' | '40' | 'ALL';
  basis: F4Basis;
  unit: 'VND/container' | 'VND/TEU' | 'VND/trip' | 'VND/lot';
  amount_vnd: number | null;
  status: F4DataStatus;
  applicability: F4Applicability;
  included_in?: string | null;
  source_id?: string | null;
}

export interface F4Request {
  contract_version: typeof F4_CONTRACT_VERSION;
  request_id: string;
  lot_id: string;
  containers: { '20FT'?: number; '40FT'?: number };
  cost_items: F4CostItem[];
  barge_capacity_teu: number | null;
  capacity_status: F4DataStatus;
  risk: {
    miss_probability: string | null;
    penalty_vnd_per_container: number | null;
    risk_beta: string | null;
    status: F4DataStatus;
  };
  scan_max_containers?: number;
  allow_synthetic: boolean;
}

/** Exact integer money from the JSON wire, represented without JS number rounding. */
export type F4Vnd = bigint;

export interface F4Ratio {
  ratio: string;
  ratio_decimal: string;
}

export interface F4BreakdownLine {
  item_id: string;
  scope: F4Scope;
  basis: F4Basis;
  quantity: number;
  unit_amount_vnd: F4Vnd | null;
  line_total_vnd: F4Vnd;
}

export interface F4Response {
  contract_version: typeof F4_CONTRACT_VERSION;
  request_id: string;
  lot_id: string;
  status: F4Status;
  recommendation: F4Recommendation | null;
  data_status: F4DataStatus;
  containers: { '20FT': number; '40FT': number };
  total_teu: number;
  barge_trips: number | null;
  road_cost_vnd: F4Vnd | null;
  multimodal_cost_vnd: F4Vnd | null;
  common_cost_vnd: F4Vnd | null;
  delta_vnd: F4Vnd | null;
  unit_margin_vnd_per_container: F4Vnd | null;
  fixed_difference_vnd: F4Vnd | null;
  trip_fixed_cost_vnd: F4Vnd | null;
  breakeven_containers_continuous: F4Ratio | null;
  breakeven_min_containers: number | null;
  max_miss_probability_for_breakeven: F4Ratio | null;
  multimodal_win_ranges: Array<[number, number]> | null;
  breakdown: F4BreakdownLine[];
  missing_inputs: string[];
  notes: string[];
}

export type F4ErrorCode =
  | 'INVALID_INPUT'
  | 'COST_UNIT_MISMATCH'
  | 'DUPLICATE_COST_ITEM'
  | 'UNSUPPORTED_VERSION'
  | 'SYNTHETIC_NOT_ALLOWED'
  | 'INTERNAL_ERROR';

export interface F4ErrorResponse {
  contract_version: typeof F4_CONTRACT_VERSION;
  request_id: string | null;
  status: 'ERROR';
  code: F4ErrorCode;
  message: string;
  missing_inputs: string[];
  details: Record<string, unknown>;
}

export class F4ContractValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

class LosslessJsonNumber {
  constructor(readonly raw: string) {}
}

/** JSON parser that retains number source tokens so 64-bit VND is not rounded. */
export function parseLosslessJson(source: string): unknown {
  let offset = 0;
  const whitespace = () => {
    while ([9, 10, 13, 32].includes(source.charCodeAt(offset))) offset += 1;
  };
  const fail = (): never => {
    throw new F4ContractValidationError('Optimizer returned invalid JSON.');
  };
  const string = (): string => {
    if (source[offset] !== '"') return fail();
    const start = offset++;
    while (offset < source.length) {
      const char = source[offset++];
      if (char === '"') {
        try {
          return JSON.parse(source.slice(start, offset)) as string;
        } catch {
          return fail();
        }
      }
      if (char === '\\') {
        if (offset >= source.length) return fail();
        offset += 1;
      } else if (char.charCodeAt(0) < 0x20) {
        return fail();
      }
    }
    return fail();
  };
  const value = (): unknown => {
    whitespace();
    const char = source[offset];
    if (char === '"') return string();
    if (char === '{') {
      offset += 1;
      whitespace();
      const result: Record<string, unknown> = Object.create(null) as Record<
        string,
        unknown
      >;
      if (source[offset] === '}') {
        offset += 1;
        return result;
      }
      while (offset < source.length) {
        whitespace();
        const key = string();
        if (Object.hasOwn(result, key)) return fail();
        whitespace();
        if (source[offset++] !== ':') return fail();
        result[key] = value();
        whitespace();
        const delimiter = source[offset++];
        if (delimiter === '}') return result;
        if (delimiter !== ',') return fail();
      }
      return fail();
    }
    if (char === '[') {
      offset += 1;
      whitespace();
      const result: unknown[] = [];
      if (source[offset] === ']') {
        offset += 1;
        return result;
      }
      while (offset < source.length) {
        result.push(value());
        whitespace();
        const delimiter = source[offset++];
        if (delimiter === ']') return result;
        if (delimiter !== ',') return fail();
      }
      return fail();
    }
    for (const [literal, parsed] of [
      ['true', true],
      ['false', false],
      ['null', null],
    ] as const) {
      if (source.startsWith(literal, offset)) {
        offset += literal.length;
        return parsed;
      }
    }
    const numberPattern = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
    numberPattern.lastIndex = offset;
    const match = numberPattern.exec(source);
    if (match) {
      offset = numberPattern.lastIndex;
      return new LosslessJsonNumber(match[0]);
    }
    return fail();
  };

  const parsed = value();
  whitespace();
  if (offset !== source.length) return fail();
  return parsed;
}

type JsonObject = Record<string, unknown>;

function object(value: unknown, path: string): JsonObject {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    throw new F4ContractValidationError(`${path} must be an object.`);
  return value as JsonObject;
}

function exactKeys(
  value: JsonObject,
  required: string[],
  optional: string[],
  path: string,
): void {
  for (const key of required)
    if (!Object.hasOwn(value, key))
      throw new F4ContractValidationError(`${path}.${key} is required.`);
  for (const key of Object.keys(value))
    if (!required.includes(key) && !optional.includes(key))
      throw new F4ContractValidationError(`${path}.${key} is not allowed.`);
}

function string(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.length === 0)
    throw new F4ContractValidationError(`${path} must be a non-empty string.`);
  return value;
}

function enumValue<T extends string>(
  value: unknown,
  values: readonly T[],
  path: string,
): T {
  if (typeof value !== 'string' || !values.includes(value as T))
    throw new F4ContractValidationError(`${path} has an unsupported value.`);
  return value as T;
}

function integer(value: unknown, path: string, max?: number): number {
  if (
    !(value instanceof LosslessJsonNumber) ||
    !/^(0|[1-9]\d*)$/.test(value.raw)
  )
    throw new F4ContractValidationError(`${path} must be a JSON integer.`);
  const parsed = BigInt(value.raw);
  if (
    parsed > BigInt(Number.MAX_SAFE_INTEGER) ||
    (max !== undefined && parsed > BigInt(max))
  )
    throw new F4ContractValidationError(
      `${path} is outside the supported range.`,
    );
  return Number(parsed);
}

function vnd(
  value: unknown,
  path: string,
  nullable: boolean,
  signed = false,
): F4Vnd | null {
  if (value === null && nullable) return null;
  const integerPattern = signed ? /^-?(?:0|[1-9]\d*)$/ : /^(?:0|[1-9]\d*)$/;
  if (!(value instanceof LosslessJsonNumber) || !integerPattern.test(value.raw))
    throw new F4ContractValidationError(
      `${path} must be a JSON integer${signed ? '' : ' >= 0'} or null.`,
    );
  const parsed = BigInt(value.raw);
  if ((parsed < 0n ? -parsed : parsed) > F4_MAX_TOTAL_VND)
    throw new F4ContractValidationError(`${path} exceeds the f4.1 VND limit.`);
  return parsed;
}

function nullableInteger(value: unknown, path: string): number | null {
  return value === null ? null : integer(value, path);
}

function ratio(value: unknown, path: string): F4Ratio | null {
  if (value === null) return null;
  const source = object(value, path);
  exactKeys(source, ['ratio', 'ratio_decimal'], [], path);
  const exact = string(source.ratio, `${path}.ratio`);
  const decimal = string(source.ratio_decimal, `${path}.ratio_decimal`);
  if (!/^-?(?:0|[1-9]\d*)(?:\/[1-9]\d*)?$/.test(exact))
    throw new F4ContractValidationError(
      `${path}.ratio must be a rational string.`,
    );
  if (!/^-?(?:0|[1-9]\d*)(?:\.\d{1,6})?$/.test(decimal))
    throw new F4ContractValidationError(
      `${path}.ratio_decimal must be a decimal string.`,
    );
  return { ratio: exact, ratio_decimal: decimal };
}

const DATA_STATUSES = ['real', 'estimated', 'synthetic'] as const;
const SCOPES = ['ROAD', 'MULTIMODAL', 'COMMON'] as const;
const BASES = ['PER_CONTAINER', 'PER_TEU', 'PER_TRIP', 'PER_LOT'] as const;
const STATUSES = [
  'OK',
  'NO_BREAKEVEN',
  'BARGE_RISK_INFEASIBLE',
  'BARGE_CAPACITY_INFEASIBLE',
  'INSUFFICIENT_DATA',
] as const;
const RECOMMENDATIONS = ['ROAD', 'MULTIMODAL', 'INDIFFERENT'] as const;

export function validateF4Request(input: F4Request): F4Request {
  const root = object(input, 'request');
  exactKeys(
    root,
    [
      'contract_version',
      'request_id',
      'lot_id',
      'containers',
      'cost_items',
      'barge_capacity_teu',
      'capacity_status',
      'risk',
      'allow_synthetic',
    ],
    ['scan_max_containers'],
    'request',
  );
  if (root.contract_version !== F4_CONTRACT_VERSION)
    throw new F4ContractValidationError(
      'request.contract_version must be f4.1.',
    );
  if (
    typeof root.request_id !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      root.request_id,
    )
  )
    throw new F4ContractValidationError(
      'request.request_id must be a UUID v4 string.',
    );
  string(root.lot_id, 'request.lot_id');
  if (typeof root.allow_synthetic !== 'boolean')
    throw new F4ContractValidationError(
      'request.allow_synthetic must be boolean.',
    );

  const containers = object(root.containers, 'request.containers');
  exactKeys(containers, [], ['20FT', '40FT'], 'request.containers');
  const count20 = containers['20FT'] ?? 0;
  const count40 = containers['40FT'] ?? 0;
  for (const [key, count] of [
    ['20FT', count20],
    ['40FT', count40],
  ] as const)
    if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0)
      throw new F4ContractValidationError(
        `request.containers.${key} must be a non-negative integer.`,
      );
  if (
    (count20 as number) + (count40 as number) < 1 ||
    (count20 as number) + (count40 as number) > F4_MAX_CONTAINERS
  )
    throw new F4ContractValidationError(
      'request.containers total must be within 1..500.',
    );

  if (
    !Array.isArray(root.cost_items) ||
    root.cost_items.length < 1 ||
    root.cost_items.length > F4_MAX_COST_ITEMS
  )
    throw new F4ContractValidationError(
      'request.cost_items must contain 1..200 items.',
    );
  for (const [index, entry] of root.cost_items.entries()) {
    const path = `request.cost_items[${index}]`;
    const item = object(entry, path);
    exactKeys(
      item,
      [
        'item_id',
        'cost_code',
        'scope',
        'applies_to',
        'basis',
        'unit',
        'amount_vnd',
        'status',
        'applicability',
      ],
      ['included_in', 'source_id'],
      path,
    );
    for (const key of ['item_id', 'cost_code'] as const)
      string(item[key], `${path}.${key}`);
    enumValue(item.scope, SCOPES, `${path}.scope`);
    enumValue(
      item.applies_to,
      ['20', '40', 'ALL'] as const,
      `${path}.applies_to`,
    );
    enumValue(item.basis, BASES, `${path}.basis`);
    enumValue(
      item.unit,
      ['VND/container', 'VND/TEU', 'VND/trip', 'VND/lot'] as const,
      `${path}.unit`,
    );
    enumValue(item.status, DATA_STATUSES, `${path}.status`);
    enumValue(
      item.applicability,
      ['APPLIES', 'NOT_APPLICABLE', 'INCLUDED_IN'] as const,
      `${path}.applicability`,
    );
    if (
      item.amount_vnd !== null &&
      (typeof item.amount_vnd !== 'number' ||
        !Number.isSafeInteger(item.amount_vnd) ||
        item.amount_vnd < 0 ||
        item.amount_vnd > F4_MAX_AMOUNT_VND)
    )
      throw new F4ContractValidationError(
        `${path}.amount_vnd must be an integer in 0..10^12 or null.`,
      );
    for (const key of ['included_in', 'source_id'] as const)
      if (Object.hasOwn(item, key) && item[key] !== null)
        string(item[key], `${path}.${key}`);
  }
  if (
    root.barge_capacity_teu !== null &&
    (typeof root.barge_capacity_teu !== 'number' ||
      !Number.isSafeInteger(root.barge_capacity_teu) ||
      root.barge_capacity_teu < 0)
  )
    throw new F4ContractValidationError(
      'request.barge_capacity_teu must be a non-negative integer or null.',
    );
  enumValue(root.capacity_status, DATA_STATUSES, 'request.capacity_status');
  const risk = object(root.risk, 'request.risk');
  exactKeys(
    risk,
    ['miss_probability', 'penalty_vnd_per_container', 'risk_beta', 'status'],
    [],
    'request.risk',
  );
  for (const key of ['miss_probability', 'risk_beta'] as const) {
    const candidate = risk[key];
    if (
      candidate !== null &&
      (typeof candidate !== 'string' ||
        !/^(?:0|1)(?:\.\d{1,6})?$/.test(candidate) ||
        Number(candidate) > 1)
    )
      throw new F4ContractValidationError(
        `request.risk.${key} must be null or a decimal string in [0,1] with at most 6 decimal places.`,
      );
  }
  const penalty = risk.penalty_vnd_per_container;
  if (
    penalty !== null &&
    (typeof penalty !== 'number' ||
      !Number.isSafeInteger(penalty) ||
      penalty < 0 ||
      penalty > F4_MAX_AMOUNT_VND)
  )
    throw new F4ContractValidationError(
      'request.risk.penalty_vnd_per_container must be an integer in 0..10^12 or null.',
    );
  enumValue(risk.status, DATA_STATUSES, 'request.risk.status');
  if (
    root.scan_max_containers !== undefined &&
    (!Number.isSafeInteger(root.scan_max_containers) ||
      (root.scan_max_containers as number) < 1 ||
      (root.scan_max_containers as number) > F4_MAX_CONTAINERS)
  )
    throw new F4ContractValidationError(
      'request.scan_max_containers must be an integer in 1..500.',
    );
  if (Buffer.byteLength(JSON.stringify(root), 'utf8') > F4_MAX_BODY_BYTES)
    throw new F4ContractValidationError(
      'request exceeds the f4.1 body size limit.',
    );
  return input;
}

export function validateF4Response(
  value: unknown,
  request: F4Request,
): F4Response {
  const root = object(value, 'response');
  const required = [
    'contract_version',
    'request_id',
    'lot_id',
    'status',
    'recommendation',
    'data_status',
    'containers',
    'total_teu',
    'barge_trips',
    'road_cost_vnd',
    'multimodal_cost_vnd',
    'common_cost_vnd',
    'delta_vnd',
    'unit_margin_vnd_per_container',
    'fixed_difference_vnd',
    'trip_fixed_cost_vnd',
    'breakeven_containers_continuous',
    'breakeven_min_containers',
    'max_miss_probability_for_breakeven',
    'multimodal_win_ranges',
    'breakdown',
    'missing_inputs',
    'notes',
  ];
  exactKeys(root, required, [], 'response');
  if (root.contract_version !== F4_CONTRACT_VERSION)
    throw new F4ContractValidationError(
      'response.contract_version is unsupported.',
    );
  if (root.request_id !== request.request_id || root.lot_id !== request.lot_id)
    throw new F4ContractValidationError(
      'response request correlation does not match.',
    );
  const status = enumValue(root.status, STATUSES, 'response.status');
  const recommendation =
    root.recommendation === null
      ? null
      : enumValue(
          root.recommendation,
          RECOMMENDATIONS,
          'response.recommendation',
        );
  const dataStatus = enumValue(
    root.data_status,
    DATA_STATUSES,
    'response.data_status',
  );
  const containers = object(root.containers, 'response.containers');
  exactKeys(containers, ['20FT', '40FT'], [], 'response.containers');
  const count20 = integer(
    containers['20FT'],
    'response.containers.20FT',
    F4_MAX_CONTAINERS,
  );
  const count40 = integer(
    containers['40FT'],
    'response.containers.40FT',
    F4_MAX_CONTAINERS,
  );
  if (
    count20 !== (request.containers['20FT'] ?? 0) ||
    count40 !== (request.containers['40FT'] ?? 0)
  )
    throw new F4ContractValidationError(
      'response container counts do not match request.',
    );
  const totalTeu = integer(
    root.total_teu,
    'response.total_teu',
    F4_MAX_CONTAINERS * 2,
  );
  if (totalTeu !== count20 + 2 * count40)
    throw new F4ContractValidationError(
      'response.total_teu does not match container counts.',
    );
  const bargeTrips = nullableInteger(root.barge_trips, 'response.barge_trips');
  const money = (key: string, nullable: boolean) =>
    vnd(root[key], `response.${key}`, nullable);
  const ratioContinuous = ratio(
    root.breakeven_containers_continuous,
    'response.breakeven_containers_continuous',
  );
  const ratioProbability = ratio(
    root.max_miss_probability_for_breakeven,
    'response.max_miss_probability_for_breakeven',
  );
  const minContainers = nullableInteger(
    root.breakeven_min_containers,
    'response.breakeven_min_containers',
  );

  let winRanges: Array<[number, number]> | null = null;
  if (root.multimodal_win_ranges !== null) {
    if (!Array.isArray(root.multimodal_win_ranges))
      throw new F4ContractValidationError(
        'response.multimodal_win_ranges must be an array or null.',
      );
    winRanges = root.multimodal_win_ranges.map((range, index) => {
      if (!Array.isArray(range) || range.length !== 2)
        throw new F4ContractValidationError(
          `response.multimodal_win_ranges[${index}] must be a pair.`,
        );
      const first = integer(
        range[0],
        `response.multimodal_win_ranges[${index}][0]`,
      );
      const last = integer(
        range[1],
        `response.multimodal_win_ranges[${index}][1]`,
      );
      if (first > last)
        throw new F4ContractValidationError(
          `response.multimodal_win_ranges[${index}] is reversed.`,
        );
      return [first, last];
    });
  }
  if (!Array.isArray(root.breakdown))
    throw new F4ContractValidationError('response.breakdown must be an array.');
  const breakdown = root.breakdown.map((entry, index): F4BreakdownLine => {
    const path = `response.breakdown[${index}]`;
    const line = object(entry, path);
    exactKeys(
      line,
      [
        'item_id',
        'scope',
        'basis',
        'quantity',
        'unit_amount_vnd',
        'line_total_vnd',
      ],
      [],
      path,
    );
    return {
      item_id: string(line.item_id, `${path}.item_id`),
      scope: enumValue(line.scope, SCOPES, `${path}.scope`),
      basis: enumValue(line.basis, BASES, `${path}.basis`),
      quantity: integer(
        line.quantity,
        `${path}.quantity`,
        F4_MAX_CONTAINERS * 2,
      ),
      unit_amount_vnd: vnd(
        line.unit_amount_vnd,
        `${path}.unit_amount_vnd`,
        true,
      ),
      line_total_vnd: vnd(
        line.line_total_vnd,
        `${path}.line_total_vnd`,
        false,
      ) as bigint,
    };
  });
  const missingInputs = stringArray(
    root.missing_inputs,
    'response.missing_inputs',
  );
  const notes = stringArray(root.notes, 'response.notes');
  if ((status === 'INSUFFICIENT_DATA') !== (recommendation === null))
    throw new F4ContractValidationError(
      'response recommendation is inconsistent with status.',
    );
  return {
    contract_version: F4_CONTRACT_VERSION,
    request_id: request.request_id,
    lot_id: request.lot_id,
    status,
    recommendation,
    data_status: dataStatus,
    containers: { '20FT': count20, '40FT': count40 },
    total_teu: totalTeu,
    barge_trips: bargeTrips,
    road_cost_vnd: money('road_cost_vnd', true),
    multimodal_cost_vnd: money('multimodal_cost_vnd', true),
    common_cost_vnd: money('common_cost_vnd', true),
    delta_vnd: vnd(root.delta_vnd, 'response.delta_vnd', true, true),
    unit_margin_vnd_per_container: vnd(
      root.unit_margin_vnd_per_container,
      'response.unit_margin_vnd_per_container',
      true,
      true,
    ),
    fixed_difference_vnd: vnd(
      root.fixed_difference_vnd,
      'response.fixed_difference_vnd',
      true,
      true,
    ),
    trip_fixed_cost_vnd: money('trip_fixed_cost_vnd', true),
    breakeven_containers_continuous: ratioContinuous,
    breakeven_min_containers: minContainers,
    max_miss_probability_for_breakeven: ratioProbability,
    multimodal_win_ranges: winRanges,
    breakdown,
    missing_inputs: missingInputs,
    notes,
  };
}

function stringArray(value: unknown, path: string): string[] {
  if (!Array.isArray(value))
    throw new F4ContractValidationError(`${path} must be an array.`);
  return value.map((entry, index) => string(entry, `${path}[${index}]`));
}

export function validateF4ErrorResponse(
  value: unknown,
  expectedRequestId: string,
): F4ErrorResponse {
  const root = object(value, 'error');
  exactKeys(
    root,
    [
      'contract_version',
      'request_id',
      'status',
      'code',
      'message',
      'missing_inputs',
      'details',
    ],
    [],
    'error',
  );
  if (root.contract_version !== F4_CONTRACT_VERSION || root.status !== 'ERROR')
    throw new F4ContractValidationError(
      'Optimizer error envelope version or status is invalid.',
    );
  if (root.request_id !== expectedRequestId)
    throw new F4ContractValidationError(
      'Optimizer error request_id does not match.',
    );
  const code = enumValue(
    root.code,
    [
      'INVALID_INPUT',
      'COST_UNIT_MISMATCH',
      'DUPLICATE_COST_ITEM',
      'UNSUPPORTED_VERSION',
      'SYNTHETIC_NOT_ALLOWED',
      'INTERNAL_ERROR',
    ] as const,
    'error.code',
  );
  const details = object(root.details, 'error.details');
  return {
    contract_version: F4_CONTRACT_VERSION,
    request_id: expectedRequestId,
    status: 'ERROR',
    code,
    message: string(root.message, 'error.message'),
    missing_inputs: stringArray(root.missing_inputs, 'error.missing_inputs'),
    details,
  };
}
