/**
 * Hand-cut lines and the light behind them: what every picture of Mind the Meeting is made of. The same seed always cuts
 * the same line, so a picture only changes when somebody changes it. The look is described in docs/design.md.
 */

export type Point = readonly [x: number, y: number];

export interface Line {
  points: Point[];
  width: number;
  /** Ends where it begins. */
  closed?: boolean;
  /** How long the snips are, in widths of the line. Long lines can do with longer ones. */
  snip?: number;
}

/** The colours for the two themes. `src/ui/style.css` and the website's have the same ones, and a test compares them. */
export const PAINT = {
  dark: { ground: '#191919', line: '#9c9a97', light: '#d2553e', lit: '#f9dcd4' },
  light: { ground: '#f1f0ee', line: '#6a6764', light: '#dc6047', lit: '#651d10' },
} as const;

// ---- Chance that is always the same ---------------------------------------------------------------------------------

/** Between -1 and 1. */
function chance(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

/** Chance without jumps. With `loop`, its end meets its beginning. */
function drift(at: number, seed: number, loop: number): number {
  const step = Math.floor(at);
  const part = at - step;
  const value = (n: number) => chance((loop ? n % loop : n) + seed * 57.31);
  const ease = part * part * (3 - 2 * part);
  return value(step) * (1 - ease) + value(step + 1) * ease;
}

// ---- Where a line goes ----------------------------------------------------------------------------------------------

const mix = (a: Point, b: Point, t: number): Point => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
];
const distance = (a: Point, b: Point) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** A part of an ellipse, in degrees from the right and clockwise. */
export function arc(middle: Point, radius: Point, from: number, to: number): Point[] {
  const count = Math.max(8, Math.ceil(Math.abs(to - from) / 5));
  return Array.from({ length: count + 1 }, (_, index) => {
    const angle = ((from + ((to - from) * index) / count) * Math.PI) / 180;
    return [middle[0] + radius[0] * Math.cos(angle), middle[1] + radius[1] * Math.sin(angle)];
  });
}

/** A way through corners that are rounded off. When it is open, the first and the last one are its ends. */
export function rounded(corners: Point[], radius: number, closed = true): Point[] {
  return corners.flatMap((corner, index) => {
    const before = corners.at(index - 1)!;
    const after = corners[(index + 1) % corners.length]!;
    if (!closed && (index === 0 || index === corners.length - 1)) return [corner];
    const start = mix(corner, before, radius / distance(corner, before));
    const end = mix(corner, after, radius / distance(corner, after));
    return Array.from({ length: 9 }, (_, step) => {
      const t = step / 8;
      return mix(mix(start, corner, t), mix(corner, end, t), t);
    });
  });
}

export const box = (x: number, y: number, width: number, height: number, radius: number) =>
  rounded(
    [
      [x, y],
      [x + width, y],
      [x + width, y + height],
      [x, y + height],
    ],
    radius,
  );

/** Goes the same way in steps of about the same length. */
function walk(points: Point[], step: number, closed: boolean): Point[] {
  const way = closed ? [...points, points[0]!] : points;
  const ends = [0];
  for (const [index, point] of way.slice(1).entries())
    ends.push(ends[index]! + distance(way[index]!, point));
  const length = ends.at(-1)!;
  const count = Math.max(2, Math.round(length / step));
  let part = 1;
  return Array.from({ length: closed ? count : count + 1 }, (_, index) => {
    const at = (length * index) / count;
    while (part < way.length - 1 && ends[part]! < at) part++;
    const size = ends[part]! - ends[part - 1]!;
    return mix(way[part - 1]!, way[part]!, size ? (at - ends[part - 1]!) / size : 0);
  });
}

// ---- Cutting ------------------------------------------------------------------------------------------------------

/** A closed shape with soft corners. Its numbers are steps from the last point, which are the shortest to write. */
function shape(points: Point[]): string {
  let [x, y] = [0, 0];
  const go = (to: Point, move: boolean): string => {
    const [dx, dy] = [Math.round(to[0] * 10 - x), Math.round(to[1] * 10 - y)];
    if (move) [x, y] = [x + dx, y + dy];
    const [first, second] = [dx, dy].map((n) => String(n / 10).replace(/^(-?)0\./, '$1.'));
    return `${first}${second!.startsWith('-') ? '' : ' '}${second}`;
  };
  const start = `M${go(mix(points.at(-1)!, points[0]!, 0.5), true)}`;
  const curves = points.map((point, index) => {
    const end = mix(point, points[(index + 1) % points.length]!, 0.5);
    return `q${go(point, false)} ${go(end, true)}`;
  });
  return `${start}${curves.join('')}z`;
}

/** Cuts a line out: each edge wavers a little by itself, and the whole line a little more. */
export function cut({ points, width, closed = false, snip = 0.62 }: Line, seed: number): string {
  const middle = walk(points, width * snip, closed);
  const count = middle.length;
  const slow = Math.max(3, Math.round(count / 9));
  const quick = Math.max(4, Math.round(count / 2.2));
  const left: Point[] = [];
  const right: Point[] = [];
  for (const [index, point] of middle.entries()) {
    const before = closed ? middle.at(index - 1)! : middle[Math.max(0, index - 1)]!;
    const after = closed ? middle[(index + 1) % count]! : middle[Math.min(count - 1, index + 1)]!;
    const length = distance(before, after) || 1;
    const across: Point = [(before[1] - after[1]) / length, (after[0] - before[0]) / length];
    const waver = (times: number, which: number) =>
      drift((index / count) * times, seed + which, closed ? times : 0) * width;
    const shift = waver(slow, 1) * 0.17;
    const edge = (side: 1 | -1, one: number, other: number): Point => {
      const out = width / 2 + waver(quick, one) * 0.085 + waver(slow, other) * 0.05;
      const by = shift + side * out;
      return [point[0] + across[0] * by, point[1] + across[1] * by];
    };
    left.push(edge(1, 2, 4));
    right.unshift(edge(-1, 3, 5));
  }
  if (closed) return shape(left) + shape(right);

  const end = (at: Point, from: Point, which: number): Point[] => {
    const length = distance(at, from) || 1;
    const [x, y] = [(at[0] - from[0]) / length, (at[1] - from[1]) / length];
    return [
      [-0.62, 0.34],
      [0, 0.56],
      [0.62, 0.34],
    ].map(([side, out], index) => {
      const on = (out! + chance(seed * 9 + which + index) * 0.1) * width * 0.75;
      const by = (side! * width) / 2;
      return [at[0] + x * on + y * by, at[1] + y * on - x * by];
    });
  };
  return shape([
    ...left,
    ...end(middle.at(-1)!, middle.at(-2)!, 1),
    ...right,
    ...end(middle[0]!, middle[1]!, 5),
  ]);
}

/** The light: a disc cut out with a few long snips. */
export function disc(middle: Point, radius: number, seed: number, snips = 11): string {
  const corners = Array.from({ length: snips }, (_, index): Point => {
    const angle = ((index + chance(seed * 31 + index) * 0.34) / snips) * Math.PI * 2;
    const out = radius * (1 + chance(seed * 17 + index) * 0.045);
    return [middle[0] + out * Math.cos(angle), middle[1] + out * Math.sin(angle)];
  });
  return shape(walk(rounded(corners, radius * 0.05), radius * 0.075, true));
}

/** Cuts a line in pieces: for what nobody knows. */
export function pieces({ points, width, closed = false }: Line, seed: number): string[] {
  const way = walk(points, width / 5, closed);
  const count = Math.max(2, Math.round(way.length / 14));
  return Array.from({ length: count }, (_, index) => {
    const from = Math.round((way.length * index) / count);
    const to = Math.round((way.length * (index + 0.5)) / count);
    return cut({ points: way.slice(from, to + 1), width }, seed + index);
  });
}
