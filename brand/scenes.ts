/** The mark, and the pictures for the store and for links: things from things.ts, painted in the brand's colours. */
import { box, cut, PAINT, type Point } from './draw';
import { CORD, HANDLE, LAMP_ON_TABLE, lamp, SIGN } from './things';

const { ground, line, light, lit } = PAINT.dark;
const DIM = '#474543';

const paths = (fill: string, all: string[]) =>
  `<g fill="${fill}" fill-rule="evenodd">${all.map((d) => `<path d="${d}"/>`).join('')}</g>`;

/** A thing that is on: its disc, and its lines, which are pale where they cross it. */
const shining = (thing: { lines: string[]; light: string }, color: string) =>
  `<clipPath id="light"><path d="${thing.light}"/></clipPath>` +
  `<path fill="${light}" d="${thing.light}"/>` +
  `<g fill="${color}">${paths('inherit', thing.lines).replace('<g ', '<g id="lines" ')}</g>` +
  `<use href="#lines" fill="${lit}" clip-path="url(#light)"/>`;

const at = ([x, y]: Point, scale: number, inside: string) =>
  `<g transform="translate(${x} ${y}) scale(${scale})">${inside}</g>`;

const svg = (width: number, height: number, view: string, inside: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${view}">${inside}</svg>\n`;

// ---- The mark: the lamp by the door, on -----------------------------------------------------------------------------

/** Small ones need thicker lines. Nothing but a phone wants it `square`: that cuts the corners itself. */
export function mark(size: number, { width = 14, square = false } = {}): string {
  const tile = `<rect x="-29" y="-8" width="358" height="358"${square ? '' : ' rx="68"'} fill="${ground}"/>`;
  return svg(size, size, '-29 -8 358 358', tile + shining(lamp(width), '#a8a5a2'));
}

/** The mark with the name beside it, whose letters are in letters.svg. */
export function lockup(letters: string, color: string): string {
  const inside = mark(96)
    .replace(/<svg[^>]*>/, '')
    .replace('</svg>\n', '');
  const name = letters.match(/<path[^]*(?=<\/svg>)/)![0].trim();
  return svg(
    302,
    96,
    '0 0 302 96',
    `${at([7.777, 2.145], 0.26816, inside)}<g fill="${color}">${name}</g>`,
  ).replace('<svg ', '<svg role="img" aria-label="Mind the Meeting" ');
}

// ---- The hall -------------------------------------------------------------------------------------------------------

/** The door's two edges. It goes off the picture at the left and at the bottom. */
const edges = (right: number, top: number, width: number) => [
  cut({ points: box(-900, top, 900 + right, 2000, 16), width, closed: true }, 71),
  cut(
    {
      points: box(-900, top + width * 3.6, 900 + right - width * 4.2, 2000, 12),
      width: width * 0.75,
      closed: true,
    },
    72,
  ),
];

const table = [...LAMP_ON_TABLE.lines, LAMP_ON_TABLE.leg];
const lampOnTable = (place: Point, scale: number) =>
  at(place, scale, shining({ ...LAMP_ON_TABLE, lines: table }, line));

const picture = (width: number, height: number, inside: string) =>
  svg(
    width,
    height,
    `0 0 ${width} ${height}`,
    `<rect width="${width}" height="${height}" fill="${ground}"/>${inside}`,
  );

/** What is behind the words of the social image. */
export const social = () =>
  picture(
    1280,
    640,
    paths(DIM, edges(856, 34, 11)) +
      at([230, 58], 1, paths(line, CORD)) +
      paths(line, [
        cut({ points: box(62, 140, 716, 290, 18), width: 12, closed: true }, 74),
        cut({ points: box(190, 490, 460, 96, 14), width: 8, closed: true }, 77),
        cut(
          {
            points: [
              [268, 434],
              [268, 488],
            ],
            width: 7,
          },
          78,
        ),
        cut(
          {
            points: [
              [572, 434],
              [572, 488],
            ],
            width: 7,
          },
          79,
        ),
      ]) +
      at([676, 458], 0.92, paths(line, HANDLE)) +
      lampOnTable([872, 112], 1),
  );

export const marquee = () =>
  picture(
    1400,
    560,
    paths(DIM, edges(930, 26, 11)) +
      at([190, 62], 1.28, paths(line, SIGN)) +
      at([748, 330], 1, paths(line, HANDLE)) +
      lampOnTable([962, 62], 1),
  );

export const tile = () =>
  picture(
    440,
    280,
    paths(DIM, edges(262, 12, 5.5)) +
      at([26, 34], 0.44, paths(line, SIGN)) +
      at([170, 180], 0.48, paths(line, HANDLE)) +
      lampOnTable([262, 36], 0.44),
  );
