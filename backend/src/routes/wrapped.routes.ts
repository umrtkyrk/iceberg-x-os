/**
 * Cube Wrapped. The page is public (it is made to be shared), but the Cube owns
 * it: they or staff can hide it, and a hidden Wrapped answers exactly like one
 * that does not exist.
 */
import { Router, Request } from 'express';
import * as jwt from 'jsonwebtoken';
import prisma from '../services/prisma';
import { JWT_SECRET } from '../config/env';
import { requireAuth, AuthenticatedRequest } from '../middlewares/auth.middleware';
import { rateLimit } from '../middlewares/rateLimit.middleware';
import { badRequest, forbidden, notFound, parseCubeNumber, sendError } from '../utils/http';
import { buildCubeWrapped, MIN_CARDS, wrappedYearRange } from '../services/wrapped.service';
import { cachedWrappedImage, renderWrappedImage, type WrappedImageFormat } from '../services/wrappedImage.service';

const router = Router();

/** Each view runs a dozen counts; 60 views a minute per address is plenty for a person. */
const wrappedRateLimit = rateLimit({ windowMs: 60 * 1000, max: 60 });
/** Link-preview crawlers fetch from a handful of addresses for everyone, and the image is cached. */
const ogImageRateLimit = rateLimit({ windowMs: 60 * 1000, max: 300 });

/** The signed-in user, if the request carries a valid token. Never rejects. */
async function optionalViewer(req: Request): Promise<{ id: string; role: string; cubeProfileId?: string } | null> {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return null;
  try {
    const decoded = jwt.verify(header.slice(7), JWT_SECRET) as { id: string };
    const user = await prisma.user.findUnique({ where: { id: decoded.id }, select: { id: true, role: true, cube_profile: { select: { id: true } } } });
    return user ? { id: user.id, role: user.role, cubeProfileId: user.cube_profile?.id } : null;
  } catch {
    return null;
  }
}

function parseYear(value: unknown): number {
  const { first, last } = wrappedYearRange();
  if (value === undefined) return last;
  const year = Number(value);
  if (!Number.isInteger(year) || year < first || year > last) throw badRequest(`year must be between ${first} and ${last}.`);
  return year;
}

router.get('/wrapped/:cubeNumber', wrappedRateLimit, async (req, res) => {
  try {
    const cubeNumber = parseCubeNumber(req.params.cubeNumber);
    if (!cubeNumber) throw notFound('Wrapped not found');

    const wrapped = await buildCubeWrapped(cubeNumber, parseYear(req.query.year));
    if (!wrapped) throw notFound('Wrapped not found');

    // Owner and staff still see a hidden Wrapped, so they can turn it back on.
    let canManage = false;
    const viewer = await optionalViewer(req);
    if (viewer) {
      const owner = await prisma.cubeProfile.findUnique({ where: { cube_number: cubeNumber }, select: { id: true } });
      canManage = viewer.role === 'ADMIN' || viewer.role === 'MENTOR' || viewer.cubeProfileId === owner?.id;
    }
    if (wrapped.hidden && !canManage) throw notFound('Wrapped not found');

    res.setHeader('Cache-Control', 'private, max-age=60');
    res.setHeader('X-Robots-Tag', 'noindex');
    return res.json({ ...wrapped, can_manage: canManage, enough: wrapped.cards.length >= MIN_CARDS });
  } catch (error) {
    return sendError(res, error);
  }
});

/**
 * The Wrapped's pictures. og.png is what link previews show (og:image on
 * /x/:cubeNumber/wrapped); story.png is the 1080×1920 one the last slide saves
 * or shares for Instagram and other stories. A hidden Wrapped has neither; one
 * still being written gets the site's generic cover.
 */
const IMAGES: { path: string; format: WrappedImageFormat; limit: typeof ogImageRateLimit }[] = [
  { path: '/wrapped/:cubeNumber/og.png', format: 'og', limit: ogImageRateLimit },
  { path: '/wrapped/:cubeNumber/story.png', format: 'story', limit: wrappedRateLimit },
];

for (const { path, format, limit } of IMAGES) {
  router.get(path, limit, async (req, res) => {
    try {
      const cubeNumber = parseCubeNumber(req.params.cubeNumber);
      if (!cubeNumber) throw notFound('Wrapped not found');
      const year = parseYear(req.query.year);

      const profile = await prisma.cubeProfile.findUnique({ where: { cube_number: cubeNumber }, select: { wrapped_hidden: true } });
      if (!profile || profile.wrapped_hidden) throw notFound('Wrapped not found');

      let png = cachedWrappedImage(format, cubeNumber, year);
      if (!png) {
        const wrapped = await buildCubeWrapped(cubeNumber, year);
        if (!wrapped) throw notFound('Wrapped not found');
        if (wrapped.cards.length < MIN_CARDS) return res.redirect(302, '/images/brand/og-cover.jpg');
        png = await renderWrappedImage(wrapped, format);
      }

      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.setHeader('X-Robots-Tag', 'noindex');
      if (format === 'story') res.setHeader('Content-Disposition', `inline; filename="iceberg-x-wrapped-${year}-cube-${cubeNumber}.png"`);
      return res.send(png);
    } catch (error) {
      return sendError(res, error);
    }
  });
}

router.patch('/wrapped/:cubeNumber/visibility', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const cubeNumber = parseCubeNumber(req.params.cubeNumber);
    if (!cubeNumber) throw notFound('Wrapped not found');
    if (typeof req.body?.hidden !== 'boolean') throw badRequest('hidden must be true or false.');

    const profile = await prisma.cubeProfile.findUnique({ where: { cube_number: cubeNumber }, select: { id: true } });
    if (!profile) throw notFound('Wrapped not found');

    const user = req.user!;
    const isStaff = user.role === 'ADMIN' || user.role === 'MENTOR';
    if (!isStaff && user.cubeProfileId !== profile.id) throw forbidden('Only this Cube or staff can change their Wrapped.');

    await prisma.cubeProfile.update({ where: { id: profile.id }, data: { wrapped_hidden: req.body.hidden } });
    return res.json({ hidden: req.body.hidden });
  } catch (error) {
    return sendError(res, error);
  }
});

export default router;
