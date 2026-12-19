const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../middleware/validate');
const { unwrap } = require('../lib/errors');

const createBookingBody = z
  .object({
    spaceId: z.number().int().positive(),
    vehicleType: z.enum(['2w', '4w']),
    startsAt: z.iso.datetime({ offset: true }),
    endsAt: z.iso.datetime({ offset: true }),
  })
  .refine((b) => new Date(b.endsAt) > new Date(b.startsAt), {
    message: 'endsAt must be after startsAt',
    path: ['endsAt'],
  });

const idParams = z.object({ id: z.coerce.number().int().positive() });

// All routes here run behind requireAuth, so req.db acts as the signed-in user
// and row level security limits every query to that user's own bookings.
// realtime.bookingChanged() pushes each change to open browsers over the WebSocket.
function bookingRoutes({ realtime }) {
  const router = Router();

  router.get('/', async (req, res) => {
    const bookings = unwrap(
      await req.db
        .from('bookings')
        .select('*, space:parking_spaces(id, name, city, address)')
        .order('starts_at', { ascending: false }),
    );
    res.json(bookings);
  });

  // Capacity check and insert happen inside book_spot() in one transaction,
  // so two people can't both get the last spot.
  router.post('/', validate(createBookingBody), async (req, res) => {
    const { spaceId, vehicleType, startsAt, endsAt } = req.valid.body;
    const booking = unwrap(
      await req.db.rpc('book_spot', {
        p_space_id: spaceId,
        p_vehicle_type: vehicleType,
        p_starts_at: startsAt,
        p_ends_at: endsAt,
      }),
    );
    realtime.bookingChanged('booked', booking);
    res.status(201).json(booking);
  });

  router.post('/:id/cancel', validate(idParams, 'params'), async (req, res) => {
    const booking = unwrap(await req.db.rpc('cancel_booking', { p_booking_id: req.valid.params.id }));
    realtime.bookingChanged('cancelled', booking);
    res.json(booking);
  });

  return router;
}

module.exports = { bookingRoutes };
