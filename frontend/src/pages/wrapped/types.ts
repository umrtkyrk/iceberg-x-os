/** Shape of GET /api/wrapped/:cubeNumber (backend/src/services/wrapped.service.ts). */
export type Rarity = 'Common' | 'Rare' | 'Epic' | 'Legendary';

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
  meta: Record<string, any>;
}

export interface CubeWrappedData {
  year: number;
  partial: boolean;
  hidden: boolean;
  can_manage: boolean;
  enough: boolean;
  cube: {
    cube_number: string;
    name: string;
    first_name: string;
    avatar_url: string | null;
    cohort: string;
    level: string;
    is_founding_cube: boolean;
    member_since: string;
    iceberger_this_year: boolean;
  };
  archetype:
    | { kind: 'peer_title'; key: string; label: string; rarity: Rarity }
    | { kind: 'role'; key: string; label: string }
    | null;
  cards: WrappedCard[];
}
