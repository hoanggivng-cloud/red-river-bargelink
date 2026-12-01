import {
  calculateContainerLoad,
  type ContainerLoad,
} from './planning-primitives';

type RecordValue = Record<string, unknown>;
type Rule = {
  type: 'object' | 'array' | 'string' | 'integer' | 'boolean';
  properties?: Record<string, Rule>;
  required?: string[];
  items?: Rule;
  minItems?: number;
  minLength?: number;
  pattern?: RegExp;
  minimum?: number;
  maximum?: number;
  constant?: unknown;
  utcDateTime?: boolean;
};

const string = (minLength = 0, pattern?: RegExp): Rule => ({
  type: 'string',
  minLength,
  pattern,
});
const integer = (minimum = 0, maximum = Number.MAX_SAFE_INTEGER): Rule => ({
  type: 'integer',
  minimum,
  maximum,
});
const array = (items: Rule, minItems = 0): Rule => ({
  type: 'array',
  items,
  minItems,
});
const object = (
  properties: Record<string, Rule>,
  required: string[],
): Rule => ({
  type: 'object',
  properties,
  required,
});
const dateTime = (): Rule => ({ ...string(), utcDateTime: true });
const component = object({ code: string(1, /\S/), amount_vnd: integer() }, [
  'code',
  'amount_vnd',
]);
const cost = (
  idKey: 'shipment' | 'trip',
  basis: 'VND/container' | 'VND/trip',
  withTrip = false,
): Rule => {
  const properties: Record<string, Rule> = {
    [idKey]: string(),
    basis: { type: 'string', constant: basis },
    components: array(component, 1),
  };
  const required = [idKey, 'basis', 'components'];
  if (withTrip) {
    properties.trip = string();
    required.push('trip');
  }
  return object(properties, required);
};

const F5_INPUT_SCHEMA: Rule = object(
  {
    contract_version: { type: 'string', constant: 'f5-offline.1' },
    scenario_id: string(1, /\S/),
    data_status: { type: 'string', constant: 'synthetic' },
    generation_method: string(1, /\S/),
    seed: integer(0, 2_147_483_647),
    model: object(
      {
        status: { type: 'string', constant: 'synthetic' },
        reason: string(),
        industrial_parks: array(string()),
        icd: string(),
        terminal: string(),
        beta_bps: integer(0, 10000),
        max_chartered_trips: integer(),
        emission_cap_kgco2e: integer(),
        shipments: array(
          object(
            {
              id: string(),
              park: string(),
              terminal: string(),
              n20: integer(),
              n40: integer(),
              ready_at: dateTime(),
              cutoff_at: dateTime(),
              truck_vnd_per_container: integer(),
              penalty_vnd_per_container: integer(),
              truck_kgco2e: integer(),
            },
            [
              'id',
              'park',
              'terminal',
              'n20',
              'n40',
              'ready_at',
              'cutoff_at',
              'truck_vnd_per_container',
              'penalty_vnd_per_container',
              'truck_kgco2e',
            ],
          ),
        ),
        trips: array(
          object(
            {
              id: string(),
              icd: string(),
              terminal: string(),
              departure_at: dateTime(),
              arrival_at: dateTime(),
              capacity_teu: integer(),
              fixed_vnd: integer(),
              chartered: { type: 'boolean' },
            },
            [
              'id',
              'icd',
              'terminal',
              'departure_at',
              'arrival_at',
              'capacity_teu',
              'fixed_vnd',
              'chartered',
            ],
          ),
        ),
        pairs: array(
          object(
            {
              shipment: string(),
              trip: string(),
              multimodal_vnd_per_container: integer(),
              p_bps: integer(0, 10000),
              drayage_h: integer(),
              terminal_buffer_h: integer(),
              kgco2e: integer(),
            },
            [
              'shipment',
              'trip',
              'multimodal_vnd_per_container',
              'p_bps',
              'drayage_h',
              'terminal_buffer_h',
              'kgco2e',
            ],
          ),
        ),
        locks: array(
          object({ shipment: string(), option: string() }, [
            'shipment',
            'option',
          ]),
        ),
      },
      [
        'status',
        'reason',
        'industrial_parks',
        'icd',
        'terminal',
        'beta_bps',
        'max_chartered_trips',
        'emission_cap_kgco2e',
        'shipments',
        'trips',
        'pairs',
      ],
    ),
    road_costs: array(cost('shipment', 'VND/container')),
    multimodal_costs: array(cost('shipment', 'VND/container', true)),
    trip_costs: array(cost('trip', 'VND/trip')),
  },
  [
    'contract_version',
    'scenario_id',
    'data_status',
    'generation_method',
    'seed',
    'model',
    'road_costs',
    'multimodal_costs',
    'trip_costs',
  ],
);

const MAX_DB_INT = 2_147_483_647;
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

export interface F5BoundaryContext {
  usage: 'research' | 'production';
  inputSource: 'pinned-fixture' | 'planning-request';
  researchApproval?: {
    status: 'APPROVED_RESEARCH_ONLY';
    scenarioId: string;
    decisionId: string;
  };
  sourceLineage?: {
    sourceLock: Record<string, string>;
    sourceBindings: unknown[];
    scenarioBindings: Record<
      string,
      {
        joint_scenario_id: string;
        source_version: string;
        source_scenario_id: string;
      }
    >;
  };
  prechecks?: {
    roadTimes: Record<
      string,
      { planned_elapsed_h: number; reason: string; source_ref: string }
    >;
    shipmentGross: Record<
      string,
      { kg_per_lot: number; reason: string; source_ref: string }
    >;
    tripWeightBudgets: Record<
      string,
      {
        available_container_gross_kg: number;
        reason: string;
        source_ref: string;
      }
    >;
    icdLoadingChecks: Array<{
      shipment: string;
      trip: string;
      status: string;
      basis: string;
    }>;
  };
  uuidBindings?: {
    shipments: Record<string, string>;
    trips: Record<string, string>;
  };
}

export interface F5BoundaryValidationResult {
  valid: boolean;
  errors: string[];
  containerLoads: Record<string, ContainerLoad>;
}

function isRecord(value: unknown): value is RecordValue {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function checkSchema(
  value: unknown,
  rule: Rule,
  path: string,
  errors: string[],
): void {
  if (rule.type === 'object') {
    if (!isRecord(value)) {
      errors.push(`${path} must be an object.`);
      return;
    }
    const properties = rule.properties ?? {};
    for (const key of rule.required ?? [])
      if (!(key in value)) errors.push(`${path}.${key} is required.`);
    for (const [key, field] of Object.entries(value)) {
      if (!(key in properties)) errors.push(`${path}.${key} is not allowed.`);
      else checkSchema(field, properties[key], `${path}.${key}`, errors);
    }
    return;
  }
  if (rule.type === 'array') {
    if (!Array.isArray(value)) {
      errors.push(`${path} must be an array.`);
      return;
    }
    if (value.length < (rule.minItems ?? 0))
      errors.push(`${path} must contain at least ${rule.minItems} item(s).`);
    value.forEach(
      (item, index) =>
        rule.items &&
        checkSchema(item, rule.items, `${path}[${index}]`, errors),
    );
    return;
  }
  if (rule.type === 'string') {
    if (typeof value !== 'string') {
      errors.push(`${path} must be a string.`);
      return;
    }
    if (value.length < (rule.minLength ?? 0))
      errors.push(
        `${path} must contain at least ${rule.minLength} character(s).`,
      );
    if (rule.pattern && !rule.pattern.test(value))
      errors.push(`${path} has an invalid string value.`);
    if (
      rule.utcDateTime &&
      (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(value) ||
        !Number.isFinite(Date.parse(value)))
    ) {
      errors.push(
        `${path} must be a valid UTC ISO-8601 date-time ending in Z.`,
      );
    }
  } else if (rule.type === 'integer') {
    if (
      typeof value !== 'number' ||
      !Number.isSafeInteger(value) ||
      value < (rule.minimum ?? 0) ||
      value > (rule.maximum ?? Number.MAX_SAFE_INTEGER)
    ) {
      errors.push(
        `${path} must be an exact integer in [${rule.minimum ?? 0}, ${rule.maximum ?? Number.MAX_SAFE_INTEGER}].`,
      );
    }
  } else if (typeof value !== 'boolean') {
    errors.push(`${path} must be a boolean.`);
  }
  if ('constant' in rule && value !== rule.constant)
    errors.push(`${path} must equal ${String(rule.constant)}.`);
}

function records(value: unknown): RecordValue[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function uniqueIds(
  values: RecordValue[],
  path: string,
  errors: string[],
): Set<string> {
  const ids = new Set<string>();
  values.forEach((value, index) => {
    const id = value.id;
    if (typeof id !== 'string' || id.trim() === '') return;
    if (ids.has(id)) errors.push(`${path}[${index}].id duplicates ${id}.`);
    ids.add(id);
  });
  return ids;
}

function validateLineage(
  root: RecordValue,
  context: F5BoundaryContext,
  errors: string[],
): void {
  if (context.usage === 'production') {
    errors.push(
      'f5-offline.1 accepts synthetic inputs only; production use is blocked.',
    );
    return;
  }
  if (
    context.researchApproval?.status !== 'APPROVED_RESEARCH_ONLY' ||
    context.researchApproval.scenarioId !== root.scenario_id ||
    !context.researchApproval.decisionId.trim()
  ) {
    errors.push('A matching APPROVED_RESEARCH_ONLY decision is required.');
  }
  const lineage = context.sourceLineage;
  if (
    !lineage ||
    !Object.keys(lineage.sourceLock).length ||
    !lineage.sourceBindings.length
  ) {
    errors.push(
      'Pinned source-lock and source-binding lineage are required for research input.',
    );
    return;
  }
  for (const [path, digest] of Object.entries(lineage.sourceLock)) {
    if (!path.trim() || !/^[a-f0-9]{64}$/i.test(digest))
      errors.push(
        `sourceLineage.sourceLock.${path} must contain a SHA-256 digest.`,
      );
  }
  const targets = new Set<string>();
  lineage.sourceBindings.forEach((binding, index) => {
    const path = `sourceLineage.sourceBindings[${index}]`;
    if (
      !isRecord(binding) ||
      ['dataset', 'field', 'target', 'conversion'].some(
        (key) => typeof binding[key] !== 'string' || !binding[key].trim(),
      ) ||
      !isRecord(binding.key) ||
      Object.keys(binding.key).length === 0
    ) {
      errors.push(`${path} is missing required source binding fields.`);
      return;
    }
    if (binding.joint_scenario_id !== root.scenario_id)
      errors.push(`${path}.joint_scenario_id must match scenario_id.`);
    const target = binding.target as string;
    if (targets.has(target))
      errors.push(`${path}.target duplicates ${target}.`);
    targets.add(target);
  });
  for (const name of ['cost', 'time', 'capacity', 'route']) {
    const binding = lineage.scenarioBindings[name];
    if (
      !binding ||
      binding.joint_scenario_id !== root.scenario_id ||
      !binding.source_version.trim() ||
      !binding.source_scenario_id.trim()
    ) {
      errors.push(
        `sourceLineage.scenarioBindings.${name} is missing or inconsistent.`,
      );
    }
  }
}

function validateUuidBindings(
  context: F5BoundaryContext,
  shipmentIds: Set<string>,
  tripIds: Set<string>,
  errors: string[],
): void {
  if (context.inputSource === 'planning-request' && !context.uuidBindings) {
    errors.push('uuidBindings are required for planning-request input.');
    return;
  }
  if (!context.uuidBindings) return;
  for (const [kind, ids] of [
    ['shipments', shipmentIds],
    ['trips', tripIds],
  ] as const) {
    const bindings = context.uuidBindings[kind];
    const boundUuids = new Set<string>();
    for (const id of ids) {
      const uuid = bindings[id];
      if (
        typeof uuid !== 'string' ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          uuid,
        )
      ) {
        errors.push(`uuidBindings.${kind}.${id} must bind to a valid UUID.`);
      } else if (boundUuids.has(uuid.toLowerCase())) {
        errors.push(
          `uuidBindings.${kind} must not bind more than one F5 ID to the same DB UUID.`,
        );
      } else boundUuids.add(uuid.toLowerCase());
    }
    for (const id of Object.keys(bindings))
      if (!ids.has(id))
        errors.push(`uuidBindings.${kind}.${id} has no F5 external ID.`);
  }
}

function validatePrechecks(
  context: F5BoundaryContext,
  shipments: RecordValue[],
  trips: RecordValue[],
  errors: string[],
): void {
  const checks = context.prechecks;
  if (!checks) {
    errors.push('Solver-external precheck evidence is required.');
    return;
  }
  const shipmentIds = shipments.flatMap((item) =>
    typeof item.id === 'string' ? [item.id] : [],
  );
  const tripIds = trips.flatMap((item) =>
    typeof item.id === 'string' ? [item.id] : [],
  );
  const shipmentById = new Map(
    shipments.flatMap((item) =>
      typeof item.id === 'string' ? [[item.id, item] as const] : [],
    ),
  );
  for (const id of shipmentIds) {
    const shipment = shipmentById.get(id)!;
    const road = checks.roadTimes[id];
    if (
      !road ||
      !Number.isSafeInteger(road.planned_elapsed_h) ||
      road.planned_elapsed_h < 0 ||
      !road.reason.trim() ||
      !road.source_ref.trim()
    ) {
      errors.push(`prechecks.roadTimes.${id} is missing valid evidence.`);
    } else if (
      typeof shipment.ready_at === 'string' &&
      typeof shipment.cutoff_at === 'string' &&
      Date.parse(shipment.ready_at) + road.planned_elapsed_h * 3_600_000 >
        Date.parse(shipment.cutoff_at)
    ) {
      errors.push(`prechecks.roadTimes.${id} misses the shipment cutoff.`);
    }
    const gross = checks.shipmentGross[id];
    if (
      !gross ||
      !Number.isSafeInteger(gross.kg_per_lot) ||
      gross.kg_per_lot < 0 ||
      !gross.reason.trim() ||
      !gross.source_ref.trim()
    ) {
      errors.push(`prechecks.shipmentGross.${id} is missing valid evidence.`);
    }
  }
  for (const id of tripIds) {
    const budget = checks.tripWeightBudgets[id];
    if (
      !budget ||
      !Number.isSafeInteger(budget.available_container_gross_kg) ||
      budget.available_container_gross_kg < 0 ||
      !budget.reason.trim() ||
      !budget.source_ref.trim()
    ) {
      errors.push(
        `prechecks.tripWeightBudgets.${id} is missing valid evidence.`,
      );
    }
  }
  if (
    shipmentIds.every(
      (id) =>
        Number.isSafeInteger(checks.shipmentGross[id]?.kg_per_lot) &&
        checks.shipmentGross[id].kg_per_lot >= 0,
    )
  ) {
    const totalGross = shipmentIds.reduce(
      (sum, id) => sum + BigInt(checks.shipmentGross[id].kg_per_lot),
      0n,
    );
    for (const id of tripIds) {
      const budget = checks.tripWeightBudgets[id]?.available_container_gross_kg;
      if (Number.isSafeInteger(budget) && totalGross > BigInt(budget))
        errors.push(
          `prechecks.tripWeightBudgets.${id} fails the conservative all-shipments gross check.`,
        );
    }
  }
  const expected = new Set(
    shipments.flatMap((s) =>
      trips.map((t) => `${String(s.id)}\0${String(t.id)}`),
    ),
  );
  const observed = new Set<string>();
  checks.icdLoadingChecks.forEach((check, index) => {
    const key = `${check.shipment}\0${check.trip}`;
    if (observed.has(key))
      errors.push(`prechecks.icdLoadingChecks[${index}] is duplicated.`);
    observed.add(key);
    if (!expected.has(key) || check.status !== 'PASS' || !check.basis.trim())
      errors.push(
        `prechecks.icdLoadingChecks[${index}] is missing, failed, or out of scope.`,
      );
  });
  if (
    observed.size !== expected.size ||
    [...expected].some((key) => !observed.has(key))
  )
    errors.push(
      'ICD cutoff/loading prechecks must cover every shipment-trip pair.',
    );
  for (const id of [
    ...Object.keys(checks.roadTimes),
    ...Object.keys(checks.shipmentGross),
  ]) {
    if (!shipmentById.has(id)) errors.push(`prechecks.${id} has no shipment.`);
  }
  for (const id of Object.keys(checks.tripWeightBudgets))
    if (!tripIds.includes(id))
      errors.push(`prechecks.tripWeightBudgets.${id} has no trip.`);
}

function validateCosts(
  input: RecordValue,
  shipmentIds: Set<string>,
  tripIds: Set<string>,
  pairs: RecordValue[],
  errors: string[],
): void {
  const sumComponents = (entry: unknown, path: string): bigint | undefined => {
    if (
      !isRecord(entry) ||
      !Array.isArray(entry.components) ||
      !entry.components.length
    )
      return undefined;
    const codes = new Set<string>();
    let total = 0n;
    for (const [index, item] of entry.components.entries()) {
      if (
        !isRecord(item) ||
        typeof item.code !== 'string' ||
        !Number.isSafeInteger(item.amount_vnd) ||
        (item.amount_vnd as number) < 0
      )
        return undefined;
      if (codes.has(item.code))
        errors.push(
          `${path}.components[${index}].code duplicates ${item.code}.`,
        );
      codes.add(item.code);
      total += BigInt(item.amount_vnd as number);
      if (total > MAX_SAFE_BIGINT) {
        errors.push(
          `${path}.components total exceeds exact JSON integer range.`,
        );
        return undefined;
      }
    }
    return total;
  };
  const checkCosts = (
    key: string,
    idField: 'shipment' | 'trip',
    expected: Map<string, number>,
    path: string,
    pairCost = false,
  ): void => {
    const entries = records(input[key]);
    const found = new Map<string, bigint>();
    entries.forEach((entry, index) => {
      const id =
        pairCost &&
        typeof entry.shipment === 'string' &&
        typeof entry.trip === 'string'
          ? `${entry.shipment}\0${entry.trip}`
          : entry[idField];
      const entryPath = `${path}[${index}]`;
      if (typeof id !== 'string' || !expected.has(id))
        errors.push(`${entryPath}.${idField} references an unknown ID.`);
      else if (found.has(id))
        errors.push(
          `${entryPath}.${idField} duplicates ${id.replace('\0', '/')}.`,
        );
      const total = sumComponents(entry, entryPath);
      if (typeof id === 'string' && total !== undefined) found.set(id, total);
    });
    for (const [id, expectedTotal] of expected) {
      const total = found.get(id);
      if (total === undefined)
        errors.push(
          `${path} is missing required cost components for ${id.replace('\0', '/')}.`,
        );
      else if (total !== BigInt(expectedTotal))
        errors.push(
          `${path} total does not match F5 coefficient for ${id.replace('\0', '/')}.`,
        );
    }
  };
  const shipments = records((input.model as RecordValue).shipments);
  const trips = records((input.model as RecordValue).trips);
  const roadExpected = new Map(
    shipments.flatMap((s) =>
      typeof s.id === 'string' &&
      typeof s.truck_vnd_per_container === 'number' &&
      Number.isSafeInteger(s.truck_vnd_per_container)
        ? [[s.id, s.truck_vnd_per_container] as const]
        : [],
    ),
  );
  const multiExpected = new Map(
    pairs.flatMap((p) =>
      typeof p.shipment === 'string' &&
      typeof p.trip === 'string' &&
      typeof p.multimodal_vnd_per_container === 'number' &&
      Number.isSafeInteger(p.multimodal_vnd_per_container)
        ? [
            [
              `${p.shipment}\0${p.trip}`,
              p.multimodal_vnd_per_container,
            ] as const,
          ]
        : [],
    ),
  );
  const tripExpected = new Map(
    trips.flatMap((t) =>
      typeof t.id === 'string' &&
      typeof t.fixed_vnd === 'number' &&
      Number.isSafeInteger(t.fixed_vnd)
        ? [[t.id, t.fixed_vnd] as const]
        : [],
    ),
  );
  checkCosts('road_costs', 'shipment', roadExpected, '$.road_costs');
  checkCosts(
    'multimodal_costs',
    'trip',
    multiExpected,
    '$.multimodal_costs',
    true,
  );
  checkCosts('trip_costs', 'trip', tripExpected, '$.trip_costs');
  if (
    roadExpected.size !== shipmentIds.size ||
    tripExpected.size !== tripIds.size
  )
    errors.push(
      'Cost coefficients must be exact integers before component reconciliation.',
    );
}

/** Validates explicit F5 input and sidecar evidence; never repairs, persists, or executes it. */
export function validateF5InputBoundary(
  input: unknown,
  context: F5BoundaryContext,
): F5BoundaryValidationResult {
  const errors: string[] = [];
  const containerLoads: Record<string, ContainerLoad> = {};
  checkSchema(input, F5_INPUT_SCHEMA, '$', errors);
  if (!isRecord(input) || !isRecord(input.model))
    return { valid: false, errors, containerLoads };
  const model = input.model;
  if (model.status !== input.data_status)
    errors.push('$.model.status must match root data_status.');
  const shipments = records(model.shipments);
  const trips = records(model.trips);
  const pairs = records(model.pairs);
  const shipmentIds = uniqueIds(shipments, '$.model.shipments', errors);
  const tripIds = uniqueIds(trips, '$.model.trips', errors);
  const parkIds = new Set(
    Array.isArray(model.industrial_parks)
      ? model.industrial_parks.filter(
          (id): id is string => typeof id === 'string',
        )
      : [],
  );

  shipments.forEach((shipment, index) => {
    if (typeof shipment.id !== 'string' || !shipment.id.trim())
      errors.push(
        `$.model.shipments[${index}].id must be a non-empty external ID.`,
      );
    if (typeof shipment.park === 'string' && !parkIds.has(shipment.park))
      errors.push(
        `$.model.shipments[${index}].park is not listed in industrial_parks.`,
      );
    if (shipment.terminal !== model.terminal)
      errors.push(
        `$.model.shipments[${index}].terminal must match model.terminal.`,
      );
    if (
      Number.isSafeInteger(shipment.n20) &&
      Number.isSafeInteger(shipment.n40)
    ) {
      if (
        (shipment.n20 as number) > MAX_DB_INT ||
        (shipment.n40 as number) > MAX_DB_INT
      )
        errors.push(
          `$.model.shipments[${index}] exceeds PostgreSQL integer container bounds.`,
        );
      try {
        const load = calculateContainerLoad(
          shipment.n20 as number,
          shipment.n40 as number,
        );
        if (typeof shipment.id === 'string') containerLoads[shipment.id] = load;
      } catch (error) {
        errors.push(
          `$.model.shipments[${index}] ${error instanceof Error ? error.message : 'has invalid container counts.'}`,
        );
      }
      if ((shipment.n20 as number) > 0 && (shipment.n40 as number) > 0)
        errors.push(
          `$.model.shipments[${index}] mixes 20FT and 40FT with a single per-container coefficient; split semantics are not approved.`,
        );
    }
    if (
      typeof shipment.ready_at === 'string' &&
      typeof shipment.cutoff_at === 'string' &&
      Date.parse(shipment.ready_at) >= Date.parse(shipment.cutoff_at)
    )
      errors.push(
        `$.model.shipments[${index}] ready_at must precede cutoff_at.`,
      );
  });
  trips.forEach((trip, index) => {
    if (trip.icd !== model.icd)
      errors.push(`$.model.trips[${index}].icd must match model.icd.`);
    if (trip.terminal !== model.terminal)
      errors.push(
        `$.model.trips[${index}].terminal must match model.terminal.`,
      );
    if (
      typeof trip.departure_at === 'string' &&
      typeof trip.arrival_at === 'string' &&
      Date.parse(trip.departure_at) >= Date.parse(trip.arrival_at)
    )
      errors.push(
        `$.model.trips[${index}] departure_at must precede arrival_at.`,
      );
    if (Number.isSafeInteger(trip.capacity_teu)) {
      if (
        (trip.capacity_teu as number) < 1 ||
        (trip.capacity_teu as number) > MAX_DB_INT
      )
        errors.push(
          `$.model.trips[${index}].capacity_teu must fit a positive PostgreSQL integer.`,
        );
      else if ((trip.capacity_teu as number) % 2 !== 0)
        errors.push(
          `$.model.trips[${index}].capacity_teu must be even for f5-offline.1.`,
        );
    }
  });

  const pairKeys = new Set<string>();
  pairs.forEach((pair, index) => {
    const shipment = pair.shipment;
    const trip = pair.trip;
    if (typeof shipment !== 'string' || !shipmentIds.has(shipment))
      errors.push(`$.model.pairs[${index}].shipment references an unknown ID.`);
    if (typeof trip !== 'string' || !tripIds.has(trip))
      errors.push(`$.model.pairs[${index}].trip references an unknown ID.`);
    if (typeof shipment === 'string' && typeof trip === 'string') {
      const key = `${shipment}\0${trip}`;
      if (pairKeys.has(key))
        errors.push(`$.model.pairs[${index}] duplicates ${shipment}/${trip}.`);
      pairKeys.add(key);
    }
  });
  for (const shipment of shipmentIds)
    for (const trip of tripIds)
      if (!pairKeys.has(`${shipment}\0${trip}`))
        errors.push(`$.model.pairs is missing ${shipment}/${trip}.`);
  if (pairKeys.size !== shipmentIds.size * tripIds.size)
    errors.push('$.model.pairs must be the complete shipment × trip matrix.');

  validateCosts(input, shipmentIds, tripIds, pairs, errors);
  validateUuidBindings(context, shipmentIds, tripIds, errors);
  validateLineage(input, context, errors);
  validatePrechecks(context, shipments, trips, errors);
  return { valid: errors.length === 0, errors, containerLoads };
}

/** Converts DB decimal beta to F5 integer basis points without rounding. */
export function decimalToF5BasisPoints(value: string): number {
  const match = /^(0|1)(?:\.(\d+))?$/.exec(value);
  if (!match)
    throw new TypeError('Probability must be a decimal string from 0 to 1.');
  const fraction = match[2] ?? '';
  if (fraction.length > 4)
    throw new RangeError('Probability exceeds DB scale 4.');
  const scale = 10n ** BigInt(fraction.length);
  const numerator = BigInt(match[1]) * scale + BigInt(fraction || '0');
  const scaled = numerator * 10000n;
  if (scaled % scale !== 0n)
    throw new RangeError(
      'Probability cannot convert to integer basis points without rounding.',
    );
  const basisPoints = scaled / scale;
  if (basisPoints > 10000n)
    throw new RangeError('Probability exceeds 10000 basis points.');
  return Number(basisPoints);
}
