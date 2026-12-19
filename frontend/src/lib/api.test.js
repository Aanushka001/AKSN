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

describe('toWebSocketUrl', () => {
  test('turns the API URL into its WebSocket address', async () => {
    const { toWebSocketUrl } = await import('./api');
    expect(toWebSocketUrl('https://aksn-api.onrender.com')).toBe('wss://aksn-api.onrender.com/ws');
    expect(toWebSocketUrl('http://localhost:5000')).toBe('ws://localhost:5000/ws');
  });
});
