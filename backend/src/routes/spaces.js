const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../middleware/validate');
const { unwrap, HttpError } = require('../lib/errors');

const HOUR = 60 * 60 * 1000;

const searchQuery = z
  .object({
    city: z.string().trim().max(60).optional(),
    q: z.string().trim().max(60).optional(),
    start: z.iso.datetime({ offset: true }).optional(),
    end: z.iso.datetime({ offset: true }).optional(),
    page: z.coerce.number().int().min(1).max(1000).default(1),
    pageSize: z.coerce.number().int().min(1).max(48).default(24),
  })
  .transform(({ city, q, start, end, page, pageSize }) => {
    const startsAt = start ? new Date(start) : new Date();
    const endsAt = end ? new Date(end) : new Date(startsAt.getTime() + 2 * HOUR);
    return { city: city || null, q: q || null, startsAt, endsAt, page, pageSize };
  })
  .refine(({ startsAt, endsAt }) => endsAt > startsAt, {
    message: 'end must be after start',
    path: ['end'],
  });

const idParams = z.object({ id: z.coerce.number().int().positive() });

function spaceRoutes({ publicClient }) {
  const router = Router();

  // [{ city, spaces }] for every city, from list_cities() in the database.
  router.get('/cities', async (req, res) => {
    const rows = unwrap(await publicClient.rpc('list_cities'));
    res.json(rows.map((row) => ({ city: row.city, spaces: Number(row.spaces) })));
  });

  router.get('/', validate(searchQuery, 'query'), async (req, res) => {
    const { city, q, startsAt, endsAt, page, pageSize } = req.valid.query;
    const rows = unwrap(
      await publicClient.rpc('search_spaces', {
        p_city: city,
        p_starts_at: startsAt.toISOString(),
        p_ends_at: endsAt.toISOString(),
        p_query: q,
        p_limit: pageSize,
        p_offset: (page - 1) * pageSize,
      }),
    );
    const total = rows.length > 0 ? Number(rows[0].total_count) : 0;
    const spaces = rows.map(({ total_count: _total, ...space }) => space);
    res.json({ startsAt, endsAt, page, pageSize, total, spaces });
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
