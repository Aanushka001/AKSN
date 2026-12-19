const { Router } = require('express');
const { z } = require('zod');
const { validate } = require('../middleware/validate');
const { unwrap, HttpError } = require('../lib/errors');

const updateProfileBody = z
  .object({
    fullName: z.string().trim().max(100).optional(),
    phone: z
      .string()
      .trim()
      .regex(/^[0-9+() -]{7,20}$/, 'Enter a valid phone number')
      .nullable()
      .optional()
      .or(z.literal('').transform(() => null)),
  })
  .refine((b) => b.fullName !== undefined || b.phone !== undefined, {
    message: 'Nothing to update',
  });

function toProfile(row) {
  return { id: row.id, fullName: row.full_name, phone: row.phone, createdAt: row.created_at };
}

function profileRoutes() {
  const router = Router();

  router.get('/', async (req, res) => {
    const row = unwrap(await req.db.from('profiles').select('*').eq('id', req.user.id).maybeSingle());
    if (!row) throw new HttpError(404, 'Profile not found.');
    res.json({ ...toProfile(row), email: req.user.email });
  });

  router.put('/', validate(updateProfileBody), async (req, res) => {
    const { fullName, phone } = req.valid.body;
    const changes = {};
    if (fullName !== undefined) changes.full_name = fullName;
    if (phone !== undefined) changes.phone = phone;

    const row = unwrap(
      await req.db.from('profiles').update(changes).eq('id', req.user.id).select('*').maybeSingle(),
    );
    if (!row) throw new HttpError(404, 'Profile not found.');
    res.json({ ...toProfile(row), email: req.user.email });
  });

  return router;
}

module.exports = { profileRoutes };
