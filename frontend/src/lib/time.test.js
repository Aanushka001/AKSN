import { describe, expect, test } from 'vitest';
import { billableHours, estimateCost, nextStartTime, toLocalInputValue } from './time';

describe('nextStartTime', () => {
  test('rounds up to the next half hour', () => {
    const start = nextStartTime(new Date(2026, 0, 1, 10, 7));
    expect([start.getHours(), start.getMinutes()]).toEqual([10, 30]);
  });

  test('always leaves at least 15 minutes', () => {
    const start = nextStartTime(new Date(2026, 0, 1, 10, 20));
    expect([start.getHours(), start.getMinutes()]).toEqual([11, 0]);
  });
});

describe('pricing', () => {
  test('charges every started hour, like the database does', () => {
    const start = new Date(2026, 0, 1, 10, 0);
    const end = new Date(2026, 0, 1, 12, 30);
    expect(billableHours(start, end)).toBe(3);
    expect(estimateCost('50.00', start, end)).toBe(150);
  });
});

test('formats dates for datetime-local inputs', () => {
  expect(toLocalInputValue(new Date(2026, 2, 5, 9, 4))).toBe('2026-03-05T09:04');
});
