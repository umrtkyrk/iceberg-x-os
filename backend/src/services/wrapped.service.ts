/**
 * Cube Wrapped: a Cube's year at Iceberg X, played as an animated story at
 * /x/:cubeNumber/wrapped and meant to be shared (LinkedIn, WhatsApp, a QR code
 * on a demo day screen).
 *
 * The page is public, so this service returns only figures a Cube would be
 * proud to show and that reveal nothing confidential:
 *   - counts and levels, never mission titles (R&D work can be under NDA);
 *   - nothing from scoring, mentor feedback, check-ins, private notes, peer
 *     feedback text, growth signals, attendance gaps, applications or
 *     offboarding;
 *   - no ranking against other Cubes. Each Cube is measured against nothing
 *     but their own year.
 */
import { BadgeRarity, DifficultyLevel, MissionDecision, MissionStatus, TeamMemberRole } from '@prisma/client';
import prisma from './prisma';
import { RARITY_ORDINAL, TITLE_LABELS } from '../config/peer';

/** A card is shown only from this value upwards. */
const MINIMUMS = {
  missions: 1,
  shipped: 1,
  demo_days: 1,
  badges: 1,
  quests: 1,
  mvcubes: 1,
  community: 3,
  webinars: 2,
  active_days: 10,
  updates: 5,
} as const;

/** A Wrapped with fewer cards than this would feel empty; the page says so instead. */
export const MIN_CARDS = 3;

const DIFFICULTY_ORDER: DifficultyLevel[] = [
  'Level_1_Research_Only',
  'Level_2_Research_Mock',
  'Level_3_Working_POC',
  'Level_4_Integration_Candidate',
  'Level_5_Main_Team_Assist',
];

const SHIPPED_DECISIONS: MissionDecision[] = ['Promote_to_Product_Backlog', 'Moved_to_Product'];
const FINISHED_STATUSES: MissionStatus[] = ['completed', 'reviewed', 'promoted_to_product_backlog'];

export type WrappedCardId =
  | 'missions'
  | 'level'
  | 'shipped'
  | 'demo_days'
  | 'badges'
  | 'quests'
  | 'mvcubes'
  | 'community'
  | 'webinars'
  | 'rhythm'
  | 'updates';

export interface WrappedCard {
  id: WrappedCardId;
  value: number;
  meta: Record<string, unknown>;
}

export interface CubeWrapped {
  year: number;
  partial: boolean;
  hidden: boolean;
  cube: {
    cube_number: string;
    name: string;
    first_name: string;
    avatar_url: string | null;
    cohort: string;
    level: string;
    is_founding_cube: boolean;
    member_since: string;
    /** Year the Cube reached Iceberger, if it was this year. */
    iceberger_this_year: boolean;
  };
  /** Highest peer title, or the role the Cube took most often. */
  archetype: { kind: 'peer_title'; key: string; label: string; rarity: BadgeRarity }
    | { kind: 'role'; key: TeamMemberRole; label: string }
    | null;
  cards: WrappedCard[];
}

/** Calendar years a Wrapped can be asked for. */
export function wrappedYearRange(now = new Date()): { first: number; last: number } {
  return { first: 2024, last: now.getUTCFullYear() };
}

function yearBounds(year: number) {
  return {
    from: new Date(Date.UTC(year, 0, 1)),
    to: new Date(Date.UTC(year + 1, 0, 1)),
  };
}

const ROLE_LABELS: Record<TeamMemberRole, string> = {
  Mission_Lead: 'Mission Lead',
  Technical_Explorer: 'Technical Explorer',
  Demo_Builder: 'Demo Builder',
  Documenter: 'Documenter',
  Presenter: 'Presenter',
  Contributor: 'Contributor',
};

const LEVEL_LABELS: Record<string, string> = {
  Cube: 'Cube',
  Senior_Cube: 'Senior Cube',
  Former_Cube: 'Former Cube',
  Iceberger: 'Iceberger',
  Alumni: 'Alumni',
};

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/**
 * The Cube's Wrapped for a calendar year, or null when there is no such Cube.
 * A hidden Wrapped is still returned (with `hidden: true`); the route decides who may see it.
 */
export async function buildCubeWrapped(cubeNumber: string, year: number, now = new Date()): Promise<CubeWrapped | null> {
  const profile = await prisma.cubeProfile.findUnique({
    where: { cube_number: cubeNumber },
    select: {
      id: true,
      user_id: true,
      cube_number: true,
      cohort: true,
      current_level: true,
      is_founding_cube: true,
      avatar_url: true,
      iceberger_at: true,
      wrapped_hidden: true,
      created_at: true,
      user: { select: { name: true, avatar_url: true, role: true } },
    },
  });
  if (!profile || !profile.user) return null;

  const { from, to } = yearBounds(year);
  const inYear = { gte: from, lt: to };
  const cubeId = profile.id;
  const userId = profile.user_id;

  const [contributions, memberships, badges, quests, titles, mvcubes, topics, replies, topicLikes, replyLikes, webinars, questions, activity, updates] = await Promise.all([
    // Durable mission history; a contribution counts for every year it was active in.
    prisma.missionContributor.findMany({
      where: { cube_id: cubeId, assigned_at: { lt: to }, OR: [{ released_at: null }, { released_at: { gte: from } }] },
      select: { role: true, mission: { select: { id: true, difficulty_level: true, status: true, decision: true } } },
    }),
    // Team rosters, for missions recorded before the contributor history existed.
    prisma.missionTeamMember.findMany({
      where: { cube_id: cubeId, created_at: { lt: to } },
      select: { role: true, team: { select: { id: true, mission: { select: { id: true, difficulty_level: true, status: true, decision: true } } } } },
    }),
    prisma.cubeBadge.findMany({
      where: { cube_id: cubeId, awarded_at: inYear },
      select: { awarded_at: true, badge: { select: { name: true, icon: true, rarity: true, accent: true } } },
    }),
    prisma.cubeQuest.count({ where: { cube_id: cubeId, is_completed: true, completed_at: inYear } }),
    prisma.peerTitle.findMany({ where: { cube_id: cubeId }, select: { category: true, rarity: true, earned_at: true } }),
    prisma.mvcubesAward.findMany({ where: { cube_id: cubeId, period: { startsWith: `${year}-` } }, select: { category: true } }),
    prisma.forumTopic.count({ where: { author_id: userId, deleted_at: null, created_at: inYear } }),
    prisma.forumReply.count({ where: { author_id: userId, deleted_at: null, created_at: inYear } }),
    prisma.forumTopicLike.count({ where: { created_at: inYear, topic: { author_id: userId, deleted_at: null }, NOT: { user_id: userId } } }),
    prisma.forumReplyLike.count({ where: { created_at: inYear, reply: { author_id: userId, deleted_at: null }, NOT: { user_id: userId } } }),
    // Only the webinars the Cube was at; absences are never shown.
    prisma.webinarAttendance.count({ where: { cube_id: cubeId, status: { in: ['Present', 'Late'] }, webinar: { date: inYear } } }),
    prisma.webinarQuestion.count({ where: { cube_id: cubeId, created_at: inYear } }),
    prisma.userActivityDay.findMany({ where: { user_id: userId, day: inYear, active_minutes: { gt: 0 } }, select: { day: true, active_minutes: true } }),
    prisma.update.count({ where: { cube_id: userId, created_at: inYear } }),
  ]);

  // Missions and the roles taken in them, from both sources, each mission once.
  const missions = new Map<string, { difficulty_level: DifficultyLevel; status: MissionStatus; decision: MissionDecision | null }>();
  const roles = new Map<TeamMemberRole, number>();
  const roleByMission = new Map<string, TeamMemberRole>();
  for (const c of contributions) {
    missions.set(c.mission.id, c.mission);
    roleByMission.set(c.mission.id, c.role);
  }
  for (const m of memberships) {
    const mission = m.team?.mission;
    if (!mission) continue;
    missions.set(mission.id, mission);
    if (!roleByMission.has(mission.id) || roleByMission.get(mission.id) === 'Contributor') roleByMission.set(mission.id, m.role);
  }
  for (const role of roleByMission.values()) roles.set(role, (roles.get(role) ?? 0) + 1);

  // Demo day attendance is not recorded anywhere, so the card counts only the
  // demo days the Cube presented at themselves, not their team's other talks.
  const presentations = await prisma.demoDayPresentation.findMany({
    where: { presenter_id: userId, demo_day: { date: inYear } },
    select: { demo_day_id: true },
  });

  const cards: WrappedCard[] = [];
  const add = (id: WrappedCardId, value: number, minimum: number, meta: Record<string, unknown> = {}) => {
    if (value >= minimum) cards.push({ id, value, meta });
  };

  const missionList = [...missions.values()];
  const topRoles = [...roles.entries()].sort((a, b) => b[1] - a[1]).map(([role, count]) => ({ role, label: ROLE_LABELS[role], count }));
  add('missions', missionList.length, MINIMUMS.missions, {
    finished: missionList.filter(m => FINISHED_STATUSES.includes(m.status)).length,
    roles: topRoles.filter(r => r.role !== 'Contributor').slice(0, 3),
  });

  const highest = missionList.reduce((best, m) => Math.max(best, DIFFICULTY_ORDER.indexOf(m.difficulty_level)), -1);
  if (highest >= 2) {
    const key = DIFFICULTY_ORDER[highest];
    cards.push({ id: 'level', value: highest + 1, meta: { key, label: difficultyLabel(key) } });
  }

  const shipped = missionList.filter(m => (m.decision && SHIPPED_DECISIONS.includes(m.decision)) || m.status === 'promoted_to_product_backlog').length;
  const internalTools = missionList.filter(m => m.decision === 'Keep_as_Internal_Tool').length;
  add('shipped', shipped, MINIMUMS.shipped, { internal_tools: internalTools });

  add('demo_days', new Set(presentations.map(p => p.demo_day_id)).size, MINIMUMS.demo_days, {
    presentations: presentations.length,
  });

  const rarest = [...badges].sort((a, b) =>
    RARITY_ORDINAL[b.badge.rarity] - RARITY_ORDINAL[a.badge.rarity] || b.awarded_at.getTime() - a.awarded_at.getTime()
  )[0];
  add('badges', badges.length, MINIMUMS.badges, {
    rarest: rarest ? { name: rarest.badge.name, icon: rarest.badge.icon, rarity: rarest.badge.rarity, accent: rarest.badge.accent } : null,
    by_rarity: countBy(badges.map(b => b.badge.rarity)),
  });

  add('quests', quests, MINIMUMS.quests);

  add('mvcubes', mvcubes.length, MINIMUMS.mvcubes, {
    categories: [...new Set(mvcubes.map(a => a.category))].map(key => ({ key, label: TITLE_LABELS[key] || titleCase(key) })),
  });

  add('community', topics + replies, MINIMUMS.community, { topics, replies, likes_received: topicLikes + replyLikes });

  add('webinars', webinars, MINIMUMS.webinars, { questions });

  const minutes = activity.reduce((sum, d) => sum + d.active_minutes, 0);
  add('rhythm', activity.length, MINIMUMS.active_days, {
    hours: Math.round(minutes / 60),
    busiest_month: busiest(activity, d => d.day.toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' })),
    busiest_weekday: busiest(activity, d => WEEKDAYS[d.day.getUTCDay()]),
  });

  add('updates', updates, MINIMUMS.updates);

  const name = profile.user.name.trim();
  return {
    year,
    partial: to > now,
    hidden: profile.wrapped_hidden,
    cube: {
      cube_number: profile.cube_number,
      name,
      first_name: name.split(/\s+/)[0] || name,
      avatar_url: profile.avatar_url || profile.user.avatar_url || null,
      cohort: profile.cohort,
      level: LEVEL_LABELS[profile.current_level] || profile.current_level,
      is_founding_cube: profile.is_founding_cube,
      member_since: profile.created_at.toISOString().slice(0, 10),
      iceberger_this_year: !!profile.iceberger_at && profile.iceberger_at >= from && profile.iceberger_at < to,
    },
    archetype: archetype(titles, topRoles),
    cards,
  };
}

/** Peers' view first: the rarest peer title (oldest on a tie); otherwise the role taken most. */
function archetype(
  titles: { category: string; rarity: BadgeRarity; earned_at: Date }[],
  roles: { role: TeamMemberRole; label: string; count: number }[],
): CubeWrapped['archetype'] {
  const title = [...titles].sort((a, b) =>
    RARITY_ORDINAL[b.rarity] - RARITY_ORDINAL[a.rarity] || a.earned_at.getTime() - b.earned_at.getTime()
  )[0];
  if (title) {
    return { kind: 'peer_title', key: title.category, label: TITLE_LABELS[title.category] || titleCase(title.category), rarity: title.rarity };
  }
  const role = roles.find(r => r.role !== 'Contributor');
  return role ? { kind: 'role', key: role.role, label: role.label } : null;
}

function difficultyLabel(level: DifficultyLevel): string {
  // "Level_4_Integration_Candidate" -> "Integration Candidate"
  return level.split('_').slice(2).join(' ');
}

function countBy<T extends string>(values: T[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const v of values) out[v] = (out[v] ?? 0) + 1;
  return out;
}

function busiest<T extends { active_minutes: number }>(rows: T[], key: (row: T) => string): string | null {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(key(row), (totals.get(key(row)) ?? 0) + row.active_minutes);
  let best: string | null = null;
  let max = 0;
  for (const [k, v] of totals) if (v > max) [best, max] = [k, v];
  return best;
}

function titleCase(key: string): string {
  return key.toLowerCase().split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}
