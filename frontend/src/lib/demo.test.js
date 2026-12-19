import { beforeEach, describe, expect, test } from 'vitest';
import { demoApi, demoAuth, peakOccupancy, resetDemo } from './demo';

const HOUR = 60 * 60 * 1000;
const at = (hoursFromNow) => new Date(Date.now() + hoursFromNow * HOUR);

beforeEach(() => resetDemo());

describe('demo auth', () => {
  test('sign up signs the user in and rejects a duplicate email', async () => {
    const { data, error } = await demoAuth.signUp({ email: 'Asha@Example.com', password: 'password1', options: { data: { full_name: 'Asha' } } });
    expect(error).toBeNull();
    expect(data.session.user.email).toBe('asha@example.com');

    const again = await demoAuth.signUp({ email: 'asha@example.com', password: 'password1' });
    expect(again.error.message).toMatch(/already exists/);
  });

  test('sign in checks the password', async () => {
    await demoAuth.signUp({ email: 'a@example.com', password: 'password1' });
    await demoAuth.signOut();
    expect((await demoAuth.signInWithPassword({ email: 'a@example.com', password: 'wrong-pass' })).error).toBeTruthy();
    expect((await demoAuth.signInWithPassword({ email: 'a@example.com', password: 'password1' })).error).toBeNull();
  });
});

describe('demo bookings', () => {
  test('booking requires sign in', async () => {
    await expect(demoApi.createBooking({ spaceId: 1, vehicleType: '4w', startsAt: at(1).toISOString(), endsAt: at(2).toISOString() }))
      .rejects.toMatchObject({ status: 401 });
  });

  test('books, lists, prices per started hour and cancels', async () => {
    await demoAuth.signUp({ email: 'a@example.com', password: 'password1' });
    const booking = await demoApi.createBooking({
      spaceId: 3, vehicleType: '4w', startsAt: at(2).toISOString(), endsAt: new Date(at(2).getTime() + 2.5 * HOUR).toISOString(),
    });
    expect(booking.total_cost).toBe('120.00'); // 3 started hours at ₹40

    const mine = await demoApi.getMyBookings();
    expect(mine).toHaveLength(1);
    expect(mine[0].space.name).toBe('FC Road Multi-level');

    const cancelled = await demoApi.cancelBooking(booking.id);
    expect(cancelled.status).toBe('cancelled');
    await expect(demoApi.cancelBooking(booking.id)).rejects.toMatchObject({ status: 404 });
  });

  test("users cannot see or cancel each other's bookings", async () => {
    await demoAuth.signUp({ email: 'a@example.com', password: 'password1' });
    const booking = await demoApi.createBooking({ spaceId: 1, vehicleType: '2w', startsAt: at(1).toISOString(), endsAt: at(2).toISOString() });
    await demoAuth.signUp({ email: 'b@example.com', password: 'password1' });
    expect(await demoApi.getMyBookings()).toHaveLength(0);
    await expect(demoApi.cancelBooking(booking.id)).rejects.toMatchObject({ status: 404 });
  });

  test('a lot stops taking bookings when it is full', async () => {
    await demoAuth.signUp({ email: 'a@example.com', password: 'password1' });
    const slot = { spaceId: 8, vehicleType: '4w', startsAt: at(30).toISOString(), endsAt: at(31).toISOString() }; // capacity 3
    let booked = 0;
    let lastError;
    for (let i = 0; i < 5; i += 1) {
      try {
        await demoApi.createBooking(slot);
        booked += 1;
      } catch (err) {
        lastError = err;
      }
    }
    expect(booked).toBeLessThanOrEqual(3);
    expect(lastError).toMatchObject({ status: 409 });

    const { spaces } = await demoApi.searchSpaces({ city: 'Delhi', start: new Date(slot.startsAt), end: new Date(slot.endsAt) });
    expect(spaces.find((s) => s.id === 8).available_4w).toBe(0);
  });

  test('rejects bookings in the past or longer than 24 hours', async () => {
    await demoAuth.signUp({ email: 'a@example.com', password: 'password1' });
    await expect(demoApi.createBooking({ spaceId: 1, vehicleType: '4w', startsAt: at(-2).toISOString(), endsAt: at(-1).toISOString() }))
      .rejects.toMatchObject({ status: 400 });
    await expect(demoApi.createBooking({ spaceId: 1, vehicleType: '4w', startsAt: at(1).toISOString(), endsAt: at(30).toISOString() }))
      .rejects.toMatchObject({ status: 400 });
  });
});

test('peak occupancy counts bookings active at the same moment, like the database', () => {
  const b = (s, e) => ({ space_id: 1, vehicle_type: '4w', status: 'confirmed', starts_at: at(s).toISOString(), ends_at: at(e).toISOString() });
  const bookings = [b(10, 11), b(10, 11), b(12, 13)];
  expect(peakOccupancy(bookings, 1, '4w', at(10), at(13))).toBe(2);
  expect(peakOccupancy(bookings, 1, '4w', at(11), at(12))).toBe(0);
});
