/**
 * Words and order of a Cube Wrapped. The backend sends figures only; every
 * sentence a Cube shares lives here.
 */
import type { CubeWrappedData, WrappedCard, WrappedCardId } from './types';

export type Theme = 'magenta' | 'ice' | 'ink' | 'blush' | 'white';

export type SlideModel = { theme: Theme; n: number; chapter: string } & (
  | { kind: 'intro' }
  | { kind: 'journey' }
  | { kind: 'card'; card: WrappedCard }
  | { kind: 'archetype' }
  | { kind: 'summary'; cards: WrappedCard[] }
  | { kind: 'outro' }
);

type DistributiveOmit<T, K extends keyof any> = T extends unknown ? Omit<T, K> : never;

const ORDER: WrappedCardId[] = ['missions', 'level', 'shipped', 'demo_days', 'badges', 'quests', 'mvcubes', 'community', 'webinars', 'rhythm', 'updates'];

const CHAPTERS: Record<WrappedCardId, string> = {
  missions: 'Missions',
  level: 'Missions',
  shipped: 'Impact',
  demo_days: 'On stage',
  badges: 'Collection',
  quests: 'Collection',
  mvcubes: 'Recognition',
  community: 'Community',
  webinars: 'Community',
  rhythm: 'Rhythm',
  updates: 'Rhythm',
};

const CARD_THEMES: Theme[] = ['ice', 'ink', 'blush', 'white', 'magenta'];

/** Seconds each kind of slide stays on screen before the story moves on. */
export const SECONDS: Record<SlideModel['kind'], number> = { intro: 5, journey: 5, card: 6, archetype: 6.5, summary: 9, outro: 6 };

export function buildSlides(data: CubeWrappedData): SlideModel[] {
  const cards = ORDER.map(id => data.cards.find(c => c.id === id)).filter((c): c is WrappedCard => !!c);
  const slides: DistributiveOmit<SlideModel, 'n'>[] = [
    { kind: 'intro', theme: 'magenta', chapter: 'Your year' },
    { kind: 'journey', theme: 'ink', chapter: 'Journey' },
    ...cards.map((card, i) => ({ kind: 'card' as const, card, theme: CARD_THEMES[i % CARD_THEMES.length], chapter: CHAPTERS[card.id] })),
    ...(data.archetype ? [{ kind: 'archetype' as const, theme: 'ink' as Theme, chapter: 'Your people' }] : []),
    { kind: 'summary', theme: 'white', chapter: 'Recap', cards: summaryCards(cards) },
    { kind: 'outro', theme: 'magenta', chapter: 'Well done' },
  ];
  // Two slides in a row never share a colour.
  for (let i = 1; i < slides.length; i++) {
    if (slides[i].theme === slides[i - 1].theme) slides[i].theme = slides[i].theme === 'ink' ? 'ice' : 'ink';
  }
  return slides.map((s, i) => ({ ...s, n: i + 1 }) as SlideModel);
}

/** Up to six cards for the recap grid, the most telling first. */
function summaryCards(cards: WrappedCard[]): WrappedCard[] {
  const priority: WrappedCardId[] = ['missions', 'shipped', 'demo_days', 'badges', 'level', 'mvcubes', 'community', 'rhythm', 'quests', 'webinars', 'updates'];
  return priority.map(id => cards.find(c => c.id === id)).filter((c): c is WrappedCard => !!c).slice(0, 6);
}

export interface CardCopy {
  kicker: string;
  /** Big figure; numbers count up on screen. */
  value: string;
  numeric: boolean;
  label: string;
  note?: string;
  pills?: string[];
  /** Short label for the recap grid. */
  short: string;
}

const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many);
const num = (n: number) => n.toLocaleString('en-GB');

/** The word that runs across the slide's ticker band. */
export const TICKER: Record<WrappedCardId, string> = {
  missions: 'Missions',
  level: 'Level up',
  shipped: 'Shipped',
  demo_days: 'On stage',
  badges: 'Badges',
  quests: 'Quests',
  mvcubes: 'MVCubes',
  community: 'Forum',
  webinars: 'Webinars',
  rhythm: 'Showed up',
  updates: 'Updates',
};

export function cardCopy(card: WrappedCard): CardCopy {
  const v = card.value;
  const m = card.meta;
  switch (card.id) {
    case 'missions': {
      const roles: { label: string; count: number }[] = m.roles ?? [];
      return {
        kicker: 'This year you took on',
        value: num(v),
        numeric: true,
        label: plural(v, 'mission'),
        note: roles.length ? `As ${joinWords(roles.map(r => (r.count > 1 ? `${r.label} ×${r.count}` : r.label)))}.` : undefined,
        pills: m.finished ? [`${m.finished} finished`] : undefined,
        short: plural(v, 'mission'),
      };
    }
    case 'level':
      return {
        kicker: 'Your hardest mission reached',
        value: `Level ${v}`,
        numeric: false,
        label: m.label,
        note: v >= 4 ? 'Work the main team can actually build on.' : 'Past research, into something that runs.',
        short: m.label,
      };
    case 'shipped':
      return {
        kicker: 'Straight into the product',
        value: num(v),
        numeric: true,
        label: `${plural(v, 'mission')} you worked on went to the product team`,
        note: m.internal_tools ? `And ${m.internal_tools} became ${plural(m.internal_tools, 'an internal tool', 'internal tools')}.` : undefined,
        short: 'into the product',
      };
    case 'demo_days':
      return {
        kicker: 'You took the stage at',
        value: num(v),
        numeric: true,
        label: plural(v, 'demo day'),
        note: m.presentations > v ? `${m.presentations} presentations in all.` : 'Presenting what your team built.',
        short: `${plural(v, 'demo day')} on stage`,
      };
    case 'badges': {
      const rarest = m.rarest as { name: string; rarity: string } | null;
      return {
        kicker: 'You earned',
        value: num(v),
        numeric: true,
        label: plural(v, 'badge'),
        note: rarest ? `Rarest: ${rarest.name}.` : undefined,
        pills: rarest ? [rarest.rarity] : undefined,
        short: plural(v, 'badge'),
      };
    }
    case 'quests':
      return { kicker: 'You completed', value: num(v), numeric: true, label: plural(v, 'quest'), short: plural(v, 'quest') };
    case 'mvcubes': {
      const cats: { label: string }[] = m.categories ?? [];
      return {
        kicker: 'Chosen by the other Cubes',
        value: num(v),
        numeric: true,
        label: `MVCubes ${plural(v, 'award')}`,
        note: cats.length ? `For being the ${joinWords(cats.map(c => c.label))}.` : undefined,
        short: 'MVCubes',
      };
    }
    case 'community':
      return {
        kicker: 'In the forum you wrote',
        value: num(v),
        numeric: true,
        label: plural(v, 'post and reply', 'posts and replies'),
        note: m.likes_received ? `Other Cubes liked them ${num(m.likes_received)} ${plural(m.likes_received, 'time')}.` : undefined,
        short: 'forum posts',
      };
    case 'webinars':
      return {
        kicker: 'You were at',
        value: num(v),
        numeric: true,
        label: plural(v, 'webinar'),
        note: m.questions ? `And asked the speakers ${m.questions} ${plural(m.questions, 'question')}.` : undefined,
        short: plural(v, 'webinar'),
      };
    case 'rhythm':
      return {
        kicker: 'You showed up on',
        value: num(v),
        numeric: true,
        label: plural(v, 'day'),
        note: m.busiest_month && m.busiest_weekday ? `Busiest in ${m.busiest_month}, and mostly on ${m.busiest_weekday}s.` : undefined,
        pills: m.hours ? [`${num(m.hours)} hours in the portal`] : undefined,
        short: 'active days',
      };
    case 'updates':
      return { kicker: 'You shared', value: num(v), numeric: true, label: plural(v, 'progress update'), short: 'updates' };
  }
}

export const RARITY_LINE: Record<string, string> = {
  Common: 'Recognised by the Cubes around you.',
  Rare: 'Real depth, noticed by many.',
  Epic: 'Few Cubes ever earn this one.',
  Legendary: 'Held by almost no one.',
};

export const ROLE_LINE: Record<string, string> = {
  Mission_Lead: 'When a mission needed someone to steer, it was you.',
  Technical_Explorer: 'First into the unknown, every time.',
  Demo_Builder: 'You turned ideas into something people could click.',
  Documenter: 'You made sure the work outlived the mission.',
  Presenter: 'You gave the team its voice on stage.',
};

function joinWords(words: string[]): string {
  if (words.length <= 1) return words[0] ?? '';
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;
}

export function memberSince(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}
