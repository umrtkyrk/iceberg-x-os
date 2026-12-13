/**
 * Pictures of a Cube's Wrapped, in the Wrapped's magenta:
 *
 *   og     1200×630, what a shared link shows on LinkedIn, X, WhatsApp and Slack
 *   story  1080×1920, saved or shared from the last slide, for Instagram and other stories
 *
 * Same privacy line as the Wrapped itself: counts and a peer title, never
 * mission titles, scores or feedback.
 *
 * satori lays the card out and turns its text into paths, resvg (WebAssembly,
 * so no native binary to match the server) paints it to PNG.
 */
import fs from 'fs';
import path from 'path';
import satori from 'satori';
import { Resvg, initWasm } from '@resvg/resvg-wasm';
import { APP_URL } from '../config/env';
import type { CubeWrapped, WrappedCard, WrappedCardId } from './wrapped.service';

export type WrappedImageFormat = 'og' | 'story';

export const IMAGE_SIZE: Record<WrappedImageFormat, { width: number; height: number }> = {
  og: { width: 1200, height: 630 },
  story: { width: 1080, height: 1920 },
};

const MAGENTA = '#e6007e';
const INK = '#111111';
const BLUSH = '#ff99cc';
const SHAPE = '#ff4da6';

/** The numbers worth leading with, best first. `level` is a word, not a number, so it never makes a tile. */
const TILE_ORDER: WrappedCardId[] = ['missions', 'shipped', 'demo_days', 'badges', 'mvcubes', 'quests', 'webinars', 'community', 'updates', 'rhythm'];

const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);

function tileLabel(card: WrappedCard): string {
  const v = card.value;
  switch (card.id) {
    case 'missions': return plural(v, 'mission');
    case 'shipped': return 'into the product';
    case 'demo_days': return `${plural(v, 'demo day')} on stage`;
    case 'badges': return plural(v, 'badge');
    case 'mvcubes': return plural(v, 'MVCubes award');
    case 'quests': return plural(v, 'quest');
    case 'webinars': return plural(v, 'webinar');
    case 'community': return plural(v, 'forum post');
    case 'updates': return plural(v, 'update');
    case 'rhythm': return 'active days';
    default: return '';
  }
}

export function pickTiles(cards: WrappedCard[], count = 3): WrappedCard[] {
  return TILE_ORDER.map(id => cards.find(c => c.id === id)).filter((c): c is WrappedCard => !!c).slice(0, count);
}

// ---------------------------------------------------------------------------
// Assets, loaded once.

let ready: Promise<{ fonts: Parameters<typeof satori>[1]['fonts']; logo: string | null }> | null = null;

function assets() {
  ready ??= (async () => {
    const wasm = fs.readFileSync(require.resolve('@resvg/resvg-wasm/index_bg.wasm'));
    await initWasm(wasm);

    // latin-ext carries ş, ğ, ı and İ. satori only falls back between families,
    // so it is a family of its own, listed after Manrope wherever text is set.
    const dir = path.join(path.dirname(require.resolve('@fontsource/manrope/LICENSE')), 'files');
    const font = (subset: 'latin' | 'latin-ext', weight: 600 | 800) => ({
      name: subset === 'latin' ? 'Manrope' : 'Manrope Ext',
      weight,
      style: 'normal' as const,
      data: fs.readFileSync(path.join(dir, `manrope-${subset}-${weight}-normal.woff`)),
    });
    const fonts = [font('latin', 800), font('latin-ext', 800), font('latin', 600), font('latin-ext', 600)];

    // The built frontend, beside backend/ both in the repo and in the image.
    let logo: string | null = null;
    try {
      const svg = fs.readFileSync(path.resolve(__dirname, '../../../frontend/dist/images/brand/iceberg-x-lockup-light.svg'));
      logo = `data:image/svg+xml;base64,${svg.toString('base64')}`;
    } catch {
      /* no frontend build next to us: the card simply goes without the logo */
    }
    return { fonts, logo };
  })();
  ready.catch(() => (ready = null));
  return ready;
}

// ---------------------------------------------------------------------------
// Layout. satori reads React-shaped objects; this keeps the backend free of JSX.

type Node = { type: string; props: Record<string, unknown> };
function h(type: string, style: Record<string, unknown>, ...children: (Node | string | null | false)[]): Node {
  const kids = children.filter((c): c is Node | string => c !== null && c !== false);
  return { type, props: { style: { display: 'flex', ...style }, children: kids.length === 1 ? kids[0] : kids } };
}

/** The largest size, up to `max`, at which `text` fits `width` pixels of uppercase Manrope 800. */
function fit(text: string, max: number, width: number): number {
  return Math.max(48, Math.min(max, Math.floor(width / (Math.max(text.length, 1) * 0.72))));
}

function compact(n: number): string {
  return n >= 10000 ? `${Math.round(n / 1000)}k` : n.toLocaleString('en-GB');
}

const TILE_COLOURS = [
  { bg: INK, fg: '#ffffff', label: 'rgba(255,255,255,0.8)' },
  { bg: '#ffffff', fg: INK, label: '#374151' },
  { bg: BLUSH, fg: INK, label: '#2b1020' },
  { bg: '#ffffff', fg: INK, label: '#374151' },
];
const TILE_TILT = [-1.5, 1, -0.8, 1.2];

/** Sizes that differ between the two formats; the rest of the card is shared. */
interface Scale {
  pad: { x: number; top: number; bottom: number };
  pill: number;
  logo: { width: number; height: number };
  name: { max: number; width: number };
  year: number;
  wrapped: number;
  aka: number;
  tiles: number;
  perRow: number;
  value: number;
  label: number;
  gap: number;
}

const SCALE: Record<WrappedImageFormat, Scale> = {
  og: {
    pad: { x: 60, top: 48, bottom: 52 },
    pill: 26,
    logo: { width: 196, height: 55 },
    name: { max: 112, width: 820 },
    year: 112,
    wrapped: 56,
    aka: 28,
    tiles: 3,
    perRow: 3,
    value: 62,
    label: 22,
    gap: 22,
  },
  // Stories cover roughly the top 250 and bottom 250 pixels with their own
  // controls, so nothing that matters sits there.
  story: {
    pad: { x: 72, top: 250, bottom: 270 },
    pill: 34,
    logo: { width: 250, height: 70 },
    name: { max: 190, width: 936 },
    year: 230,
    wrapped: 112,
    aka: 42,
    tiles: 4,
    perRow: 2,
    value: 110,
    label: 32,
    gap: 28,
  },
};

function tile(t: WrappedCard, i: number, s: Scale): Node {
  const c = TILE_COLOURS[i % TILE_COLOURS.length]!;
  const story = s.perRow === 2;
  return h(
    'div',
    { flex: 1, flexDirection: 'column', background: c.bg, color: c.fg, borderRadius: story ? 36 : 26, padding: story ? '30px 36px' : '16px 26px', transform: `rotate(${TILE_TILT[i]}deg)` },
    h('div', { fontSize: s.value, fontWeight: 800, lineHeight: `${Math.round(s.value * 1.04)}px` }, compact(t.value)),
    h('div', { fontSize: s.label, fontWeight: 600, color: c.label, marginTop: story ? 10 : 6 }, tileLabel(t)),
  );
}

function card(wrapped: CubeWrapped, logo: string | null, format: WrappedImageFormat): Node {
  const { cube, year } = wrapped;
  const size = IMAGE_SIZE[format];
  const s = SCALE[format];
  const story = format === 'story';
  const name = `${cube.first_name.toUpperCase()}’S`;
  const nameSize = fit(name, s.name.max, s.name.width);
  const tiles = pickTiles(wrapped.cards, s.tiles);
  const rows: WrappedCard[][] = [];
  for (let i = 0; i < tiles.length; i += s.perRow) rows.push(tiles.slice(i, i + s.perRow));

  const yearLine = story
    ? [
        h('div', { fontSize: s.year, lineHeight: `${Math.round(s.year * 0.95)}px`, letterSpacing: -4, color: INK }, String(year)),
        h('div', { fontSize: s.wrapped, lineHeight: `${Math.round(s.wrapped * 1.05)}px`, letterSpacing: -1 }, 'WRAPPED'),
      ]
    : [h('div', { fontSize: s.year, lineHeight: '110px', letterSpacing: -2, alignItems: 'baseline' }, h('span', { color: INK }, String(year)), h('span', { fontSize: s.wrapped, marginLeft: 22, letterSpacing: 0 }, 'WRAPPED'))];

  return h(
    'div',
    { width: size.width, height: size.height, background: MAGENTA, color: '#ffffff', fontFamily: 'Manrope, Manrope Ext', position: 'relative', overflow: 'hidden' },

    // Flat shapes, like the slides. Positioned boxes paint over unpositioned
    // ones, so the content below sits in a positioned layer of its own.
    story
      ? h('div', { position: 'absolute', right: -260, top: 120, width: 760, height: 760, borderRadius: 9999, background: SHAPE })
      : h('div', { position: 'absolute', right: -170, top: -190, width: 520, height: 520, borderRadius: 9999, background: SHAPE }),
    story
      ? h('div', { position: 'absolute', left: -170, bottom: 30, width: 340, height: 340, borderRadius: 9999, border: `36px solid ${BLUSH}` })
      : h('div', { position: 'absolute', right: 60, top: 190, width: 210, height: 210, borderRadius: 9999, border: `24px solid ${BLUSH}` }),

    h(
      'div',
      // satori adds padding to a box's width and height, so the margins are the box's position instead.
      { position: 'absolute', left: s.pad.x, top: s.pad.top, width: size.width - 2 * s.pad.x, height: size.height - s.pad.top - s.pad.bottom, flexDirection: 'column', justifyContent: 'space-between' },

      // Top row: Cube number and the logo. The logo's X is magenta, so it sits on ink.
      h(
        'div',
        { justifyContent: 'space-between', alignItems: 'center' },
        h('div', { background: INK, color: '#ffffff', fontSize: s.pill, fontWeight: 800, letterSpacing: 2, padding: story ? '14px 30px' : '10px 22px', borderRadius: 9999 }, `CUBE #${cube.cube_number}`),
        h(
          'div',
          { background: INK, padding: story ? '16px 30px' : '12px 24px', borderRadius: 9999 },
          logo ? { type: 'img', props: { src: logo, width: s.logo.width, height: s.logo.height, style: s.logo } } : h('div', { fontSize: s.pill + 4, fontWeight: 800 }, 'ICEBERG X'),
        ),
      ),

      // The headline.
      h(
        'div',
        { flexDirection: 'column', fontWeight: 800 },
        h('div', { fontSize: nameSize, lineHeight: `${Math.round(nameSize * 0.98)}px`, letterSpacing: story ? -3 : -2 }, name),
        ...yearLine,
        wrapped.archetype
          ? h(
              'div',
              { marginTop: story ? 30 : 16, fontSize: s.aka, fontWeight: 600, alignItems: 'center' },
              'aka',
              h('span', { marginLeft: story ? 16 : 12, background: '#ffffff', color: INK, fontWeight: 800, padding: story ? '8px 24px' : '4px 16px', borderRadius: story ? 18 : 12, textTransform: 'uppercase' }, wrapped.archetype.label),
            )
          : null,
      ),

      // The numbers.
      h(
        'div',
        { flexDirection: 'column', gap: s.gap },
        ...rows.map((row, r) =>
          h(
            'div',
            { gap: s.gap },
            ...row.map((t, i) => tile(t, r * s.perRow + i, s)),
            // A short last row keeps its tiles the size of the rest.
            ...Array.from({ length: r > 0 ? s.perRow - row.length : 0 }, () => h('div', { flex: 1 })),
          ),
        ),
      ),

      // Where to watch it. A story can't carry a link, so it says where to find one.
      story
        ? h(
            'div',
            { justifyContent: 'center', fontSize: 30, fontWeight: 700, color: 'rgba(255,255,255,0.92)' },
            `${new URL(APP_URL).host}/x/${cube.cube_number}/wrapped`,
          )
        : null,
    ),
  );
}

// ---------------------------------------------------------------------------

const cache = new Map<string, { png: Buffer; at: number }>();
const CACHE_MS = 60 * 60 * 1000;
const CACHE_MAX = 300;

const cacheKey = (format: WrappedImageFormat, cubeNumber: string, year: number) => `${format}:${cubeNumber}:${year}`;

/** A PNG rendered for this Cube, year and format in the last hour, if there is one. */
export function cachedWrappedImage(format: WrappedImageFormat, cubeNumber: string, year: number): Buffer | null {
  const hit = cache.get(cacheKey(format, cubeNumber, year));
  return hit && Date.now() - hit.at < CACHE_MS ? hit.png : null;
}

/** Renders one of the Wrapped's pictures and keeps it for an hour. */
export async function renderWrappedImage(wrapped: CubeWrapped, format: WrappedImageFormat): Promise<Buffer> {
  const { fonts, logo } = await assets();
  const size = IMAGE_SIZE[format];
  const svg = await satori(card(wrapped, logo, format) as Parameters<typeof satori>[0], { ...size, fonts });
  const png = Buffer.from(new Resvg(svg, { fitTo: { mode: 'width', value: size.width } }).render().asPng());

  const key = cacheKey(format, wrapped.cube.cube_number, wrapped.year);
  cache.delete(key);
  cache.set(key, { png, at: Date.now() });
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value!);
  return png;
}
