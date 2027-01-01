/** The things in the pictures, each in a field of its own. A line gets its seed from its place in the list. */
import { arc, box, cut, disc, pieces, rounded, type Line, type Point } from './draw';

/** A way through these places: x, y, x, y and so on. */
const way = (...numbers: number[]): Point[] =>
  Array.from({ length: numbers.length / 2 }, (_, index) => [
    numbers[2 * index]!,
    numbers[2 * index + 1]!,
  ]);

const lines = (seed: number, all: Line[]) => all.map((line, index) => cut(line, seed + index * 7));

// ---- What can be on: lines, and the disc behind them when it is -----------------------------------------------------

const lampLines = (width: number): Line[] => [
  { points: rounded(way(106, 50, 194, 50, 236, 164, 64, 164), 11), width, closed: true },
  { points: way(150, 166, 150, 196), width },
  {
    points: rounded(way(122, 198, 178, 198, 206, 244, 176, 322, 124, 322, 94, 244), 20),
    width,
    closed: true,
  },
  { points: way(84, 324, 216, 324), width },
];

/** 300 x 340. */
export const lamp = (width: number) => ({
  lines: lines(3, lampLines(width)),
  light: disc([150, 114], 104, 4),
});

/** On its table, 410 wide, and with legs that are long enough for any window. The second leg is the first once more. */
export const LAMP_ON_TABLE = {
  lines: lines(81, [
    ...lampLines(11).map((line) => ({
      ...line,
      points: line.points.map(([x, y]): Point => [1 + x * 1.28, y * 1.28]),
    })),
    { points: way(22, 428, 440, 428), width: 13 },
  ]),
  light: disc([193, 146], 190, 4),
  leg: cut({ points: way(62, 436, 62, 3000), width: 11, snip: 1.6 }, 130),
  secondLeg: 300,
};

const cameraLines: Line[] = [
  { points: box(38, 92, 150, 144, 20), width: 15, closed: true },
  { points: rounded(way(206, 152, 262, 110, 262, 218, 206, 176), 7), width: 15, closed: true },
];
const micLines: Line[] = [
  { points: box(112, 46, 76, 160, 38), width: 15, closed: true },
  { points: [[76, 148], ...arc([150, 168], [74, 80], 180, 0), [224, 148]], width: 15 },
  { points: way(150, 252, 150, 298), width: 15 },
  { points: way(98, 300, 202, 300), width: 15 },
];
const crossedOut: Line = { points: way(52, 56, 246, 282), width: 15 };

/** As it is when it is on, crossed out when it is off, and in pieces when nobody can tell. */
const device = (seed: number, drawn: Line[], light: string) => ({
  on: lines(seed, drawn),
  off: lines(seed, [...drawn, crossedOut]),
  unknown: drawn.flatMap((line, index) => pieces(line, seed + index * 40)),
  light,
});

/** 300 x 340. */
export const DEVICES = {
  camera: device(41, cameraLines, disc([116, 150], 98, 6)),
  mic: device(21, micLines, disc([150, 110], 98, 9)),
};

// ---- Around the door ------------------------------------------------------------------------------------------------

/** 200 x 400. */
export const DOOR = lines(60, [
  { points: rounded(way(20, 394, 20, 18, 180, 18, 180, 394), 7, false), width: 8 },
  ...[48, 108].flatMap((x): Line[] => [
    { points: box(x, 48, 44, 116, 3), width: 5, closed: true },
    { points: box(x, 254, 44, 106, 3), width: 5, closed: true },
  ]),
  { points: way(134, 211, 158, 209), width: 8 },
]);

/** 130 x 180. The door opens at the right. */
export const HANDLE = lines(75, [
  { points: box(72, 8, 50, 164, 12), width: 9, closed: true },
  { points: way(10, 58, 94, 54), width: 15 },
  { points: way(97, 124, 97, 142), width: 9 },
]);

/** What a sign hangs from, with its nail. 380 x 84, and its ends are on the sign's upper edge. */
export const CORD = [
  cut({ points: way(6, 82, 190, 16, 374, 82), width: 9 }, 73),
  disc([190, 15], 12, 5, 9),
];

/** A sign with two lines on it, for where there are no words. 420 x 260, with the cord. */
export const SIGN = [
  cut({ points: way(110, 92, 210, 30, 310, 92), width: 9 }, 73),
  disc([210, 29], 12, 5, 9),
  ...lines(53, [
    { points: box(10, 92, 400, 158, 16), width: 11, closed: true },
    { points: way(62, 150, 358, 150), width: 13 },
    { points: way(62, 194, 256, 194), width: 13 },
  ]),
];

/**
 * What goes around a notice. Three stylesheets have it as a picture in `--frame`, because CSS can cut such a picture in
 * nine and make it fit any size. `bun scripts/images.ts` puts it there.
 */
export const framePicture = (color: string) => {
  const frame = cut({ points: box(5, 5, 310, 190, 11), width: 4, closed: true, snip: 1.3 }, 120);
  return `<svg xmlns='http://www.w3.org/2000/svg' width='320' height='200'><path fill='${color}' fill-rule='evenodd' d='${frame}'/></svg>`;
};
