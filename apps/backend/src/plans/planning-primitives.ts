const POSTGRES_INTEGER_MAX = 2_147_483_647;
const DECIMAL_18_0_MAX = 999_999_999_999_999_999n;

export interface ContainerLoad {
  containerCount: number;
  totalTeu: number;
}

export interface ExactVnd {
  numerator: bigint;
  denominator: bigint;
}

function greatestCommonDivisor(left: bigint, right: bigint): bigint {
  let a = left;
  let b = right;

  while (b !== 0n) {
    [a, b] = [b, a % b];
  }

  return a;
}

/** Calculates the physical container count and TEU without floating-point math. */
export function calculateContainerLoad(
  containers20ft: number,
  containers40ft: number,
): ContainerLoad {
  for (const [field, value] of [
    ['containers20ft', containers20ft],
    ['containers40ft', containers40ft],
  ] as const) {
    if (
      !Number.isSafeInteger(value) ||
      value < 0 ||
      value > POSTGRES_INTEGER_MAX
    ) {
      throw new RangeError(
        `${field} must be a non-negative PostgreSQL integer.`,
      );
    }
  }

  const containerCount = containers20ft + containers40ft;
  if (containerCount === 0) {
    throw new RangeError('A shipment must contain at least one container.');
  }

  return {
    containerCount,
    totalTeu: containers20ft + 2 * containers40ft,
  };
}

/**
 * Parses an exact, non-negative VND integer or rational string. No Number
 * conversion or rounding is performed.
 */
export function parseExactVnd(value: string): ExactVnd {
  const match = /^(0|[1-9]\d*)(?:\/(0|[1-9]\d*))?$/.exec(value);
  if (!match) {
    throw new TypeError('VND must be an integer or rational string.');
  }

  const numerator = BigInt(match[1]);
  const denominator = match[2] === undefined ? 1n : BigInt(match[2]);
  if (denominator === 0n) {
    throw new TypeError('VND rational denominator must be greater than zero.');
  }

  const divisor = greatestCommonDivisor(numerator, denominator);
  return {
    numerator: numerator / divisor,
    denominator: denominator / divisor,
  };
}

/** Converts an exact amount to the database's DECIMAL(18,0) representation. */
export function toDatabaseVnd(value: ExactVnd): string {
  if (value.denominator <= 0n || value.numerator < 0n) {
    throw new RangeError('VND rational must be non-negative.');
  }
  if (value.numerator % value.denominator !== 0n) {
    throw new RangeError(
      'Fractional VND cannot be stored as DECIMAL(18,0) without an approved rounding policy.',
    );
  }
  const wholeVnd = value.numerator / value.denominator;
  if (wholeVnd > DECIMAL_18_0_MAX) {
    throw new RangeError('VND exceeds the DECIMAL(18,0) range.');
  }

  return wholeVnd.toString();
}
