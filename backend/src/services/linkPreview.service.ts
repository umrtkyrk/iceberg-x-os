/**
 * Link previews for the pages Cubes share: their public profile (/x/:cubeNumber)
 * and their Wrapped (/x/:cubeNumber/wrapped). LinkedIn, X, WhatsApp and Slack
 * read the HTML without running JavaScript, so the SPA's generic tags would be
 * all they show, and LinkedIn would even swap the shared link for og:url, the
 * site's home page. The server rewrites the title and Open Graph tags of
 * index.html for these routes. An unknown Cube, or a hidden Wrapped, keeps the
 * generic tags.
 */
import fs from 'fs';
import prisma from './prisma';
import { APP_URL } from '../config/env';
import { parseCubeNumber } from '../utils/http';
import { wrappedYearRange } from './wrapped.service';

let template: { path: string; mtime: number; html: string } | null = null;

/** index.html, re-read whenever a new frontend build replaces it. */
function readTemplate(indexPath: string): string | null {
  try {
    const mtime = fs.statSync(indexPath).mtimeMs;
    if (template?.path !== indexPath || template.mtime !== mtime) {
      template = { path: indexPath, mtime, html: fs.readFileSync(indexPath, 'utf8') };
    }
    return template.html;
  } catch {
    return null;
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}

function setMeta(html: string, attr: 'property' | 'name', key: string, value: string): string {
  const pattern = new RegExp(`(<meta ${attr}="${key}" content=")[^"]*(")`);
  return html.replace(pattern, `$1${escapeHtml(value)}$2`);
}

interface Preview {
  title: string;
  description: string;
  url: string;
  /** A picture of this page's own; without one the site's generic cover stays. */
  image?: { url: string; alt: string };
  noindex?: boolean;
}

function withPreview(html: string, p: Preview): string {
  let out = html.replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(p.title)}</title>`);
  for (const [key, value] of [['url', p.url], ['title', p.title], ['description', p.description]]) {
    out = setMeta(out, 'property', `og:${key}`, value!);
    out = setMeta(out, 'name', `twitter:${key}`, value!);
  }
  if (p.image) {
    out = setMeta(out, 'property', 'og:image', p.image.url);
    out = setMeta(out, 'property', 'og:image:type', 'image/png');
    out = setMeta(out, 'property', 'og:image:alt', p.image.alt);
    out = setMeta(out, 'name', 'twitter:image', p.image.url);
    out = setMeta(out, 'name', 'twitter:image:alt', p.image.alt);
  }
  return p.noindex ? out.replace('<head>', '<head>\n    <meta name="robots" content="noindex" />') : out;
}

async function loadCube(indexPath: string, rawCubeNumber: string) {
  const cubeNumber = parseCubeNumber(rawCubeNumber);
  if (!cubeNumber) return null;
  const html = readTemplate(indexPath);
  if (!html) return null;
  const profile = await prisma.cubeProfile.findUnique({
    where: { cube_number: cubeNumber },
    select: { wrapped_hidden: true, offboarding_record: { select: { id: true } }, user: { select: { name: true } } },
  });
  if (!profile?.user) return null;
  return { html, cubeNumber, name: profile.user.name.trim(), alumni: !!profile.offboarding_record, wrappedHidden: profile.wrapped_hidden };
}

/** index.html with the Cube's own title, description and link, or null to serve the plain file. */
export async function profilePreviewHtml(indexPath: string, rawCubeNumber: string): Promise<string | null> {
  const cube = await loadCube(indexPath, rawCubeNumber);
  if (!cube) return null;
  return withPreview(cube.html, {
    title: `${cube.name} · Iceberg X`,
    description: `${cube.alumni ? 'Iceberg X alumni' : 'Cube'} #${cube.cubeNumber}: the missions, quests and badges behind their Iceberg X Fellowship.`,
    url: `${APP_URL}/x/${cube.cubeNumber}`,
  });
}

/** index.html with the Cube's Wrapped title, or null to serve the plain file. */
export async function wrappedPreviewHtml(indexPath: string, rawCubeNumber: string): Promise<string | null> {
  const cube = await loadCube(indexPath, rawCubeNumber);
  if (!cube || cube.wrappedHidden) return null;
  const year = wrappedYearRange().last;
  return withPreview(cube.html, {
    title: `${cube.name}'s ${year} at Iceberg X`,
    description: `Cube #${cube.cubeNumber}: missions, demo days, badges and the people they built with. Tap to watch their year.`,
    url: `${APP_URL}/x/${cube.cubeNumber}/wrapped`,
    image: {
      url: `${APP_URL}/api/wrapped/${cube.cubeNumber}/og.png?year=${year}`,
      alt: `${cube.name}'s ${year} Wrapped at Iceberg X, with a few of their numbers.`,
    },
    noindex: true,
  });
}
