import {
  calculateContainerLoad,
  parseExactVnd,
  toDatabaseVnd,
} from './planning-primitives';

describe('planning primitives', () => {
  describe('calculateContainerLoad', () => {
    it('calculates physical containers and TEU for mixed 20FT and 40FT loads', () => {
      expect(calculateContainerLoad(2, 3)).toEqual({
        containerCount: 5,
        totalTeu: 8,
      });
    });

    it('accepts the largest PostgreSQL integer counts without unsafe arithmetic', () => {
      expect(calculateContainerLoad(2_147_483_647, 2_147_483_647)).toEqual({
        containerCount: 4_294_967_294,
        totalTeu: 6_442_450_941,
      });
    });

    it.each([
      [-1, 0],
      [0, -1],
      [1.5, 0],
      [0, Number.NaN],
      [2_147_483_648, 0],
      [0, Number.POSITIVE_INFINITY],
      [0, 0],
    ])('rejects invalid counts %p and %p', (containers20ft, containers40ft) => {
      expect(() =>
        calculateContainerLoad(containers20ft, containers40ft),
      ).toThrow(RangeError);
    });
  });

  describe('exact VND parsing', () => {
    it('parses values above JavaScript safe integer range exactly', () => {
      const value = parseExactVnd('9007199254740993');

      expect(value).toEqual({
        numerator: 9007199254740993n,
        denominator: 1n,
      });
      expect(toDatabaseVnd(value)).toBe('9007199254740993');
    });

    it('reduces rational expected costs without rounding', () => {
      const value = parseExactVnd('40000000001/2500');

      expect(value).toEqual({
        numerator: 40000000001n,
        denominator: 2500n,
      });
      expect(() => toDatabaseVnd(value)).toThrow(/rounding policy/);
    });

    it('reduces equivalent rational strings to the same exact value', () => {
      expect(parseExactVnd('6/8')).toEqual({
        numerator: 3n,
        denominator: 4n,
      });
    });

    it('accepts the maximum DECIMAL(18,0) value', () => {
      expect(toDatabaseVnd(parseExactVnd('999999999999999999'))).toBe(
        '999999999999999999',
      );
    });

    it.each(['', ' 1', '01', '-1', '1.5', '1/0', '1/-2', '1/02'])(
      'rejects invalid or ambiguous exact VND value %s',
      (value) => {
        expect(() => parseExactVnd(value)).toThrow(TypeError);
      },
    );

    it('rejects an integer outside DECIMAL(18,0)', () => {
      expect(() => toDatabaseVnd(parseExactVnd('1000000000000000000'))).toThrow(
        /DECIMAL\(18,0\) range/,
      );
    });
  });
});
