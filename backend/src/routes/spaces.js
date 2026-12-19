const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../middleware/validate');
const { unwrap, HttpError } = require('../lib/errors');

const HOUR = 60 * 60 * 1000;

const searchQuery = z
  .object({
    city: z.string().trim().max(60).optional(),
    start: z.string().datetime({ offset: true }).optional(),
    end: z.string().datetime({ offset: true }).optional(),
  })
  .transform(({ city, start, end }) => {
    const startsAt = start ? new Date(start) : new Date();
    const endsAt = end ? new Date(end) : new Date(startsAt.getTime() + 2 * HOUR);
    return { city: city || null, startsAt, endsAt };
  })
  .refine(({ startsAt, endsAt }) => endsAt > startsAt, {
    message: 'end must be after start',
    path: ['end'],
  });

const idParams = z.object({ id: z.coerce.number().int().positive() });

function spaceRoutes({ publicClient }) {
  const router = Router();

  router.get('/cities', async (req, res) => {
    const rows = unwrap(await publicClient.from('parking_spaces').select('city'));
    const cities = [...new Set(rows.map((row) => row.city))].sort((a, b) => a.localeCompare(b));
    res.json(cities);
  });

  router.get('/', validate(searchQuery, 'query'), async (req, res) => {
    const { city, startsAt, endsAt } = req.valid.query;
    const spaces = unwrap(
      await publicClient.rpc('search_spaces', {
        p_city: city,
        p_starts_at: startsAt.toISOString(),
        p_ends_at: endsAt.toISOString(),
      }),
    );
    res.json({ startsAt, endsAt, spaces });
  });

  router.get('/:id', validate(idParams, 'params'), async (req, res) => {
    const space = unwrap(
      await publicClient.from('parking_spaces').select('*').eq('id', req.valid.params.id).maybeSingle(),
    );
    if (!space) throw new HttpError(404, 'Parking space not found.');
    res.json(space);
  });

  return router;
}

module.exports = { spaceRoutes };
