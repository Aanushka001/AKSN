import { describe, expect, test } from 'vitest';
import { availabilityLevel, spaceLevel, vehiclesAt } from './vehicles';

describe('availabilityLevel', () => {
  test('free, low (15% or less) and full', () => {
    expect(availabilityLevel(50, 100)).toBe('free');
    expect(availabilityLevel(15, 100)).toBe('low');
    expect(availabilityLevel(0, 100)).toBe('full');
    expect(availabilityLevel(0, 0)).toBe('full');
  });
});

describe('spaces', () => {
  const space = { capacity_4w: 10, available_4w: 0, capacity_2w: 40, available_2w: 3 };

  test('a place is only full when no vehicle type has room', () => {
    expect(spaceLevel(space)).toBe('low');
    expect(spaceLevel({ ...space, available_2w: 0 })).toBe('full');
    expect(spaceLevel({ ...space, available_4w: 9 })).toBe('free');
  });

  test('lists only vehicle types the place has spots for, car first', () => {
    expect(vehiclesAt(space).map((v) => v.type)).toEqual(['4w', '2w']);
    expect(vehiclesAt({ ...space, capacity_4w: 0 }).map((v) => v.type)).toEqual(['2w']);
  });
});
