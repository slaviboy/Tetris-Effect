/**
 * The colours of the menus and of the display beside the well, as sets a player can choose from. A set
 * reaches the style sheets as custom properties (`colorVars`), so there is no other place to change.
 * What has a meaning keeps its colour in all of them: points are amber, and what warns stays red.
 */
export interface ColorSet {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  /** The ground behind the menus, and a deeper one where they are darkest. */
  readonly night: string;
  readonly deep: string;
  /** Text: what is read first, what stands beside it, and what is hardly needed. */
  readonly light: string;
  readonly haze: string;
  readonly dim: string;
  /** What is in focus, chosen or switched on. */
  readonly select: string;
  /** What warns, in a set where the usual red would be lost. */
  readonly danger?: string;
  /** The strip of light beside the headings, from its top to its bottom. */
  readonly strip: readonly [string, string, string, string, string];
}

/** The first one is the game's own. Ids are kept in the settings: leave them as they are. */
export const COLOR_SETS: readonly ColorSet[] = [
  {
    id: 'night',
    name: 'Night',
    description: 'Deep violet, and a strip of all colours.',
    night: '#120f2a', deep: '#090718', light: '#eef0ff', haze: '#9ea3c9', dim: '#6c7099',
    select: '#5cf2c8',
    strip: ['#ff5e87', '#ffc85c', '#5cf2c8', '#6e8bff', '#b57cff'],
  },
  {
    id: 'ember',
    name: 'Embers',
    description: 'The last of a fire: ash, cream and orange.',
    night: '#1f110c', deep: '#100805', light: '#fff2e6', haze: '#d0aa97', dim: '#93705f',
    select: '#ffa552',
    strip: ['#ffe79c', '#ffb84f', '#ff7d36', '#e2452c', '#8d2436'],
  },
  {
    id: 'sea',
    name: 'Deep sea',
    description: 'From white foam down to where no light comes.',
    night: '#07202b', deep: '#031016', light: '#e8fbff', haze: '#91bac8', dim: '#5a8292',
    select: '#4be3ea',
    strip: ['#dcfff5', '#83f0de', '#33c8d6', '#1f86c4', '#28479a'],
  },
  {
    id: 'polar',
    name: 'Polar light',
    description: 'Green over a dark wood, with violet at its edge.',
    night: '#0b1f18', deep: '#05100c', light: '#eefff6', haze: '#97c1ae', dim: '#608876',
    select: '#83ff9f',
    strip: ['#d8ff90', '#83ff9f', '#30e4a8', '#3aa4c8', '#8c6dff'],
  },
  {
    id: 'petals',
    name: 'Petals',
    description: 'Pink on dark plum.',
    night: '#260f1f', deep: '#13070f', light: '#fff0f7', haze: '#d2a4bb', dim: '#966c82',
    select: '#ffa6d3', danger: '#ff6a45',
    strip: ['#ffdfea', '#ffb0cc', '#ff74a9', '#ca4b97', '#70409a'],
  },
  {
    id: 'graphite',
    name: 'Graphite',
    description: 'Black, white and grey. All the colour is left to the worlds.',
    night: '#161616', deep: '#0a0a0a', light: '#f5f5f5', haze: '#b2b2b2', dim: '#7f7f7f',
    select: '#ffffff',
    strip: ['#ffffff', '#cfcfcf', '#9e9e9e', '#6f6f6f', '#474747'],
  },
  {
    id: 'lacquer',
    name: 'Black and gold',
    description: 'Black lacquer with gold leaf.',
    night: '#17130a', deep: '#0b0904', light: '#fff9e8', haze: '#c8b78e', dim: '#8b7d5d',
    select: '#ffd550',
    strip: ['#fff5cb', '#ffe38f', '#ffcb40', '#da9b24', '#8b5c1e'],
  },
  {
    id: 'dusk',
    name: 'Dusk',
    description: 'Peach low in the sky, and violet above it.',
    night: '#1f1235', deep: '#10091c', light: '#fff3ef', haze: '#c0a7cf', dim: '#846e98',
    select: '#ffb993',
    strip: ['#5c4bab', '#b561ba', '#ff8190', '#ffb68d', '#ffe5b5'],
  },
  {
    id: 'chart',
    name: 'Old sea chart',
    description: 'Parchment and ink, and the green of shallow water.',
    night: '#1f1a12', deep: '#100d08', light: '#f8eed6', haze: '#beab8a', dim: '#84755b',
    select: '#93dbc3',
    strip: ['#f5e6bf', '#dabb7c', '#c07a4c', '#7f927d', '#41677a'],
  },
];

export const getColorSet = (id: string): ColorSet => COLOR_SETS.find((s) => s.id === id) ?? (COLOR_SETS[0] as ColorSet);

const parts = (hex: string): readonly number[] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const triple = (hex: string): string => parts(hex).join(', ');
/** Between two colours, so much of the way from the first to the second. */
const between = (a: string, b: string, share: number): string => {
  const to = parts(b);
  return `#${parts(a).map((v, i) => Math.round(v + ((to[i] ?? v) - v) * share).toString(16).padStart(2, '0')).join('')}`;
};
const STOPS = ['0%', '28%', '55%', '78%', '100%'] as const;

/** A set as the custom properties of the style sheets; the usual one stands in app.css as well, under `:root`. */
export function colorVars(set: ColorSet): Readonly<Record<`--${string}`, string>> {
  const strip = set.strip.map((color, i) => `${color} ${STOPS[i]}`).join(', ');
  return {
    '--night': set.night,
    '--night-rgb': triple(set.night),
    '--deep-rgb': triple(set.deep),
    '--starlight': set.light,
    '--starlight-rgb': triple(set.light),
    '--mist': between(set.haze, set.light, 0.5),
    '--mist-dim': between(set.haze, set.light, 0.2),
    '--haze': set.haze,
    '--haze-dim': set.dim,
    '--select': set.select,
    '--select-rgb': triple(set.select),
    '--rose': set.danger ?? '#ff5e87',
    '--strip-rgb': triple(set.strip[3]),
    '--spectrum': `linear-gradient(180deg, ${strip})`,
    '--spectrum-h': `linear-gradient(90deg, ${strip})`,
  };
}
