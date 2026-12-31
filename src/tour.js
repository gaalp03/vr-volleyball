// Fixed tour rules leave the player's Quick Match preferences untouched.
export const TOUR = [
  {
    name: 'Rio', venue: 'Pacific Beach', skin: 0xb27351, event: 'Open', points: 5, difficulty: 'easy',
    tactic: 'Returns high lobs. Aim for the corners.',
    style: 'lob', jersey: '#008a84', accent: '#65ffd3', shorts: 0x11264c, number: '3',
  },
  {
    name: 'Skye', venue: 'Coral Pier', skin: 0xd69571, event: 'Qualifier', points: 7, difficulty: 'normal',
    tactic: 'Plays short drops. Guard the front court.',
    style: 'short', jersey: '#1160c8', accent: '#96f2ff', shorts: 0x142354, number: '12',
  },
  {
    name: 'Kai', venue: 'Basalt Cove', skin: 0xbd8159, event: 'Quarterfinal', points: 9, difficulty: 'normal',
    tactic: 'Targets open lanes. Recover to the center.',
    style: 'wide', jersey: '#cc4d0b', accent: '#ffcb2f', shorts: 0x461e30, number: '21',
  },
  {
    name: 'Blaze', venue: 'Coral Pier', skin: 0x814729, event: 'Semifinal', points: 11, difficulty: 'hard',
    tactic: 'Sets up spikes. Watch the third touch.',
    style: 'power', jersey: '#a11041', accent: '#ff89b4', shorts: 0x2a1541, number: '8',
  },
  {
    name: 'Nova', venue: 'Basalt Cove', skin: 0x995938, event: 'Final', points: 15, difficulty: 'hard',
    tactic: 'Mixes drops and deep shots. Stay ready.',
    style: 'mix', jersey: '#36176e', accent: '#ffdf6a', shorts: 0x121230, number: '1',
  },
];

export const KITS = [
  { label: 'Classic', colors: ['#f7c41a', '#144ec4', '#fafaf5'] },
  { label: 'Lagoon', colors: ['#2bffd2', '#094981', '#ecffff'] },
  { label: 'Sakura', colors: ['#ff4e83', '#5a1976', '#fff2e4'] },
  { label: 'Solar', colors: ['#ff7024', '#b21035', '#ffed91'] },
  { label: 'Aurora', colors: ['#b2ff48', '#5920d8', '#e3fffc'] },
  { label: 'Champion', colors: ['#ffd143', '#161630', '#fff8d4'] },
];

const STORAGE = 'beach-cup-tour-v1';
const count = n => Number.isSafeInteger(n) && n >= 0 ? n : 0;
export const starCount = medals => (medals & 1) + ((medals >> 1) & 1) + ((medals >> 2) & 1);

export function matchStats(saved = {}) {
  return {
    aces: count(saved.aces), peak: count(saved.peak),
    longest: count(saved.longest), streak: count(saved.streak),
    bestStreak: count(saved.bestStreak),
  };
}

function checkpoint(saved, rival) {
  if (!saved || typeof saved !== 'object') return null;
  const { player, ai, server } = saved;
  if (player !== count(player) || ai !== count(ai) || !['ai', 'player'].includes(server)) return null;
  if (Math.max(player, ai) >= rival.points && Math.abs(player - ai) >= 2) return null;
  return { player, ai, server, stats: matchStats(saved.stats || {}) };
}

export class Tour {
  constructor() {
    this.persistent = true;
    let data;
    try { data = JSON.parse(localStorage.getItem(STORAGE)); }
    catch { data = null; }
    this.medals = [];
    this.saves = [];
    for (const [i, rival] of TOUR.entries()) {
      const unlocked = i === 0 || !!this.medals[i - 1];
      const bits = count(data?.medals?.[i]) & 7;
      this.medals.push(unlocked && (bits & 1) ? bits : 0);
      this.saves.push(unlocked ? checkpoint(data?.saves?.[i], rival) : null);
    }
    this.kit = Math.min(count(data?.kit), this.cleared);
  }

  get cleared() { return this.medals.filter(Boolean).length; }
  get stars() { return this.medals.reduce((sum, bits) => sum + starCount(bits), 0); }

  save() {
    try {
      localStorage.setItem(STORAGE, JSON.stringify({ medals: this.medals, saves: this.saves, kit: this.kit }));
      this.persistent = true;
    } catch { this.persistent = false; }
  }

  equip(index) {
    if (!KITS[index] || index > this.cleared) return;
    this.kit = index;
    this.save();
  }

  record(index, score, server, stats, winner) {
    const old = this.medals[index];
    if (winner === 'player') {
      // Stars can be earned in separate victories over the same rival.
      this.medals[index] |= 1 | (stats.aces > 0 ? 2 : 0) | (score.player - score.ai >= 3 ? 4 : 0);
    }
    this.saves[index] = winner ? null : { ...score, server, stats: { ...stats } };
    this.save();
    return !old && !!this.medals[index];
  }
}
