import { badRequest, forbidden } from '../utils/http';

export interface ForumActor { id: string; role: 'ADMIN' | 'MENTOR' | 'CUBE' }
export const isForumStaff = (actor: ForumActor) => ['ADMIN', 'MENTOR'].includes(actor.role);

export function forumText(value: unknown, label: string, min: number, max: number): string {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) {
    throw badRequest(`${label} must be ${min}–${max} characters.`);
  }
  return value.trim();
}

const MAX_FORUM_IMAGES = 10;
const countForumImages = (body: string) =>
  body.match(/!\[[^\]\n]*\]\(\s*<?\/uploads\/forum\/[0-9a-f-]{36}\.(?:png|jpg|webp|gif)\b/g)?.length ?? 0;

export function assertForumImageLimit(body: string, previous = '') {
  // Older posts above the cap can still be corrected without removing photos.
  if (countForumImages(body) > Math.max(MAX_FORUM_IMAGES, countForumImages(previous))) {
    throw badRequest('Attach up to ' + MAX_FORUM_IMAGES + ' images per post or reply.');
  }
}

export function assertForumAuthor(actor: ForumActor, authorId: string | null) {
  if (actor.id !== authorId) throw forbidden('You can only edit your own posts.');
}

export function assertForumCategory(actor: ForumActor, staffOnly: boolean) {
  if (staffOnly && !isForumStaff(actor)) throw forbidden('Only Mentors and Admins can start topics in this forum.');
}

export function forumPage(value: unknown): number {
  if (value === undefined) return 1;
  if (typeof value !== 'string' || !/^[1-9]\d{0,4}$/.test(value)) throw badRequest('Invalid page.');
  return Number(value);
}
