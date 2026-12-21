import { HEX_MAX, hexPoint, hexShape } from './stat-hexagon';

describe('stat hexagon geometry', () => {
  it('starts at the top and goes clockwise', () => {
    expect(hexPoint(0, 1, 100)).toEqual([0, -100]);
    expect(hexPoint(3, 1, 100)).toEqual([0, 100]);
    const [x1, y1] = hexPoint(1, 1, 100);
    expect(x1).toBeGreaterThan(0); // atk is upper right
    expect(y1).toBeLessThan(0);
  });

  it('scales each stat against the max and caps it at the edge', () => {
    const shape = hexShape([HEX_MAX / 2, 255, 0, -5, HEX_MAX, 50].map((value) => ({ label: '', value })), 100);
    expect(shape[0]).toEqual([0, -50]); // half the max, half the radius
    expect(shape[1]).toEqual(hexPoint(1, 1, 100)); // 255 hp sits on the edge
    expect(shape[2]).toEqual([0, 0]);
    expect(shape[3]).toEqual([0, 0]); // never inside out
  });

  it('uses each stat own max when given', () => {
    expect(hexShape([{ label: 'HP', value: 300, max: 600 }], 100)[0]).toEqual([0, -50]);
  });
});
