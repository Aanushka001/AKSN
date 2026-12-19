import { describe, expect, test } from 'vitest';
import { normalizeApiUrl } from './api';

describe('normalizeApiUrl', () => {
  test('keeps a full URL and drops the trailing slash', () => {
    expect(normalizeApiUrl('https://aksn-api.onrender.com/')).toBe('https://aksn-api.onrender.com');
  });
  test('adds https:// to a bare host name', () => {
    expect(normalizeApiUrl('aksn-api.onrender.com')).toBe('https://aksn-api.onrender.com');
  });
  test('falls back to the local API', () => {
    expect(normalizeApiUrl('')).toBe('http://localhost:5000');
  });
});
