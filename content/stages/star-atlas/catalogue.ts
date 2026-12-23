/**
 * The star catalogue of Star Atlas: the main stars of the constellations the pen draws, at their
 * real places, and the lines of each figure.
 *
 * Written down the way a printed catalogue gives them: proper name, right ascension (hours, minutes,
 * seconds) and declination (degrees, minutes, seconds) for J2000, apparent magnitude (smaller is
 * brighter) and the colour index B-V (below 0 blue, 0.6 the Sun, above 1.4 orange to red). Stars
 * without a proper name carry their Bayer or Flamsteed designation. Magnitudes of variable stars
 * (Mira, Betelgeuse, Scheat) are typical bright values.
 *
 * Everything the world draws from this table keeps its true shape: a constellation is only ever
 * turned, brought nearer and enlarged as a whole (celestial.ts), never stretched or mirrored.
 */

/** One star as printed: name, right ascension, declination, magnitude, B-V. */
type Entry = readonly [name: string, ra: string, dec: string, magnitude: number, colorIndex: number];

export interface Star {
  readonly name: string;
  /** Right ascension in degrees (0..360) and declination in degrees (-90..90), J2000. */
  readonly ra: number;
  readonly dec: number;
  readonly magnitude: number;
  readonly colorIndex: number;
}

export interface Constellation {
  readonly id: string;
  readonly name: string;
  readonly stars: readonly Star[];
  /** The figure as pen strokes, in the order the engraver draws them: each a chain of star names. */
  readonly strokes: readonly (readonly string[])[];
}

/** "08 30 15.9" or "+61 45 03" as a number of its first unit (hours or degrees); the sign counts for "-00 49 17" too. */
export function sexagesimal(text: string): number {
  const parts = text.trim().replace(/^[+-]/, '').split(/\s+/).map(Number);
  const [a = 0, b = 0, c = 0] = parts;
  return (text.trim().startsWith('-') ? -1 : 1) * (a + b / 60 + c / 3600);
}

function constellation(id: string, name: string, entries: readonly Entry[], strokes: readonly (readonly string[])[]): Constellation {
  const stars = entries.map(([star, ra, dec, magnitude, colorIndex]) => ({ name: star, ra: sexagesimal(ra) * 15, dec: sexagesimal(dec), magnitude, colorIndex }));
  return { id, name, stars, strokes };
}

export const CONSTELLATIONS: readonly Constellation[] = [
  constellation(
    'ursa-major',
    'Ursa Major',
    [
      ['Alkaid', '13 47 32.4', '+49 18 48', 1.86, -0.19],
      ['Mizar', '13 23 55.5', '+54 55 31', 2.27, 0.02],
      ['Alioth', '12 54 01.7', '+55 57 35', 1.77, -0.02],
      ['Megrez', '12 15 25.6', '+57 01 57', 3.31, 0.08],
      ['Dubhe', '11 03 43.7', '+61 45 03', 1.79, 1.07],
      ['Merak', '11 01 50.5', '+56 22 57', 2.37, -0.02],
      ['Phecda', '11 53 49.8', '+53 41 41', 2.44, 0.0],
      ['23 UMa', '09 31 31.7', '+63 03 43', 3.67, 0.33],
      ['Muscida', '08 30 15.9', '+60 43 05', 3.36, 0.85],
      ['Upsilon UMa', '09 50 59.4', '+59 02 19', 3.8, 0.28],
      ['Theta UMa', '09 32 51.4', '+51 40 38', 3.17, 0.46],
      ['Talitha', '08 59 12.5', '+48 02 30', 3.14, 0.19],
      ['Alkaphrah', '09 03 37.5', '+47 09 24', 3.6, 0.0],
      ['Chi UMa', '11 46 03.0', '+47 46 46', 3.71, 1.18],
      ['Psi UMa', '11 09 39.8', '+44 29 55', 3.01, 1.14],
      ['Tania Borealis', '10 17 05.8', '+42 54 52', 3.45, 0.03],
      ['Tania Australis', '10 22 19.7', '+41 29 58', 3.05, 1.59],
      ['Alula Borealis', '11 18 28.7', '+33 05 39', 3.48, 1.4],
      ['Alula Australis', '11 18 10.9', '+31 31 45', 3.79, 0.59],
    ],
    [
      ['Alkaid', 'Mizar', 'Alioth', 'Megrez', 'Phecda', 'Merak', 'Dubhe', 'Megrez'],
      ['Dubhe', '23 UMa', 'Muscida', 'Upsilon UMa', 'Merak'],
      ['Upsilon UMa', 'Theta UMa', 'Talitha'],
      ['Theta UMa', 'Alkaphrah'],
      ['Phecda', 'Chi UMa', 'Psi UMa', 'Tania Australis', 'Tania Borealis'],
      ['Chi UMa', 'Alula Borealis', 'Alula Australis'],
    ],
  ),
  constellation(
    'leo',
    'Leo',
    [
      ['Regulus', '10 08 22.3', '+11 58 02', 1.36, -0.11],
      ['Eta Leonis', '10 07 20.0', '+16 45 46', 3.49, -0.03],
      ['Algieba', '10 19 58.4', '+19 50 29', 2.01, 1.13],
      ['Adhafera', '10 16 41.4', '+23 25 02', 3.44, 0.31],
      ['Rasalas', '09 52 45.8', '+26 00 25', 3.88, 1.22],
      ['Epsilon Leonis', '09 45 51.1', '+23 46 27', 2.97, 0.8],
      ['Alterf', '09 31 43.2', '+22 58 05', 4.32, 1.54],
      ['Zosma', '11 14 06.5', '+20 31 25', 2.56, 0.12],
      ['Chertan', '11 14 14.4', '+15 25 46', 3.33, 0.0],
      ['Denebola', '11 49 03.6', '+14 34 19', 2.14, 0.09],
      ['Iota Leonis', '11 23 55.5', '+10 31 45', 4.0, 0.42],
      ['Sigma Leonis', '11 21 08.2', '+06 01 46', 4.05, -0.06],
      ['Subra', '09 41 09.0', '+09 53 32', 3.52, 0.49],
      ['Rho Leonis', '10 32 48.7', '+09 18 24', 3.84, -0.14],
    ],
    [
      ['Epsilon Leonis', 'Rasalas', 'Adhafera', 'Algieba', 'Eta Leonis', 'Regulus'],
      ['Algieba', 'Zosma', 'Denebola', 'Chertan', 'Regulus'],
      ['Zosma', 'Chertan', 'Iota Leonis', 'Sigma Leonis'],
      ['Epsilon Leonis', 'Alterf'],
      ['Regulus', 'Subra'],
      ['Regulus', 'Rho Leonis'],
    ],
  ),
  constellation(
    'corvus',
    'Corvus',
    [
      ['Alchiba', '12 08 24.8', '-24 43 44', 4.02, 0.32],
      ['Minkar', '12 10 07.5', '-22 37 11', 3.0, 1.33],
      ['Gienah', '12 15 48.4', '-17 32 31', 2.59, -0.11],
      ['Algorab', '12 29 51.9', '-16 30 56', 2.95, -0.05],
      ['Eta Corvi', '12 32 04.2', '-16 11 46', 4.31, 0.38],
      ['Kraz', '12 34 23.2', '-23 23 48', 2.65, 0.89],
    ],
    [
      ['Alchiba', 'Minkar', 'Gienah', 'Algorab', 'Kraz', 'Minkar'],
      ['Algorab', 'Eta Corvi'],
    ],
  ),
  constellation(
    'canis-major',
    'Canis Major',
    [
      ['Sirius', '06 45 08.9', '-16 42 58', -1.46, 0.0],
      ['Mirzam', '06 22 42.0', '-17 57 21', 1.98, -0.23],
      ['Theta CMa', '06 54 11.4', '-12 02 19', 4.07, 1.43],
      ['Muliphein', '07 03 45.5', '-15 38 00', 4.11, -0.12],
      ['Iota CMa', '06 56 08.2', '-17 03 15', 4.37, -0.07],
      ['Omicron CMa', '07 03 01.5', '-23 50 00', 3.02, -0.08],
      ['Wezen', '07 08 23.5', '-26 23 36', 1.83, 0.68],
      ['Aludra', '07 24 05.7', '-29 18 11', 2.45, -0.08],
      ['Sigma CMa', '07 01 43.1', '-27 56 05', 3.47, 1.73],
      ['Adhara', '06 58 37.5', '-28 58 20', 1.5, -0.21],
      ['Furud', '06 20 18.8', '-30 03 48', 3.02, -0.19],
    ],
    [
      ['Sirius', 'Iota CMa', 'Muliphein', 'Theta CMa', 'Iota CMa'],
      ['Mirzam', 'Sirius', 'Omicron CMa', 'Wezen', 'Aludra'],
      ['Wezen', 'Sigma CMa', 'Adhara', 'Furud'],
    ],
  ),
  constellation(
    'camelopardalis',
    'Camelopardalis',
    [
      ['7 Cam', '04 57 17.2', '+53 45 08', 4.43, -0.02],
      ['Beta Cam', '05 03 25.1', '+60 26 32', 4.03, 0.92],
      ['Alpha Cam', '04 54 03.0', '+66 20 34', 4.29, 0.03],
      ['BE Cam', '03 49 31.3', '+65 31 34', 4.39, 1.88],
      ['CS Cam', '03 29 04.1', '+59 56 25', 4.21, 0.41],
      ['CE Cam', '03 29 54.7', '+58 52 43', 4.55, 0.56],
      ['Gamma Cam', '03 50 21.5', '+71 19 56', 4.59, 0.05],
      ['HR 2209', '06 18 50.8', '+69 19 11', 4.76, 0.03],
      ['HR 2527', '06 57 37.1', '+76 58 39', 4.55, 1.36],
    ],
    [
      ['7 Cam', 'Beta Cam', 'Alpha Cam', 'BE Cam', 'CS Cam', 'CE Cam'],
      ['Alpha Cam', 'Gamma Cam', 'HR 2527', 'HR 2209', 'Alpha Cam'],
      ['BE Cam', 'Gamma Cam'],
    ],
  ),
  constellation(
    'pegasus',
    'Pegasus',
    [
      ['Enif', '21 44 11.2', '+09 52 30', 2.39, 1.53],
      ['Biham', '22 10 12.0', '+06 11 52', 3.53, 0.08],
      ['Homam', '22 41 27.7', '+10 49 53', 3.4, -0.09],
      ['Xi Pegasi', '22 46 41.6', '+12 10 22', 4.19, 0.5],
      ['Markab', '23 04 45.7', '+15 12 19', 2.48, -0.04],
      ['Scheat', '23 03 46.5', '+28 04 58', 2.42, 1.67],
      ['Alpheratz', '00 08 23.3', '+29 05 26', 2.06, -0.11],
      ['Algenib', '00 13 14.2', '+15 11 01', 2.83, -0.23],
      ['Matar', '22 43 00.1', '+30 13 17', 2.94, 0.86],
      ['Pi Pegasi', '22 09 59.2', '+33 10 42', 4.29, 0.46],
      ['Sadalbari', '22 50 00.2', '+24 36 06', 3.48, 0.93],
      ['Lambda Pegasi', '22 46 31.9', '+23 33 56', 3.95, 1.07],
      ['Iota Pegasi', '22 07 00.7', '+25 20 42', 3.76, 0.44],
      ['Kappa Pegasi', '21 44 38.7', '+25 38 42', 4.13, 0.43],
    ],
    [
      ['Enif', 'Biham', 'Homam', 'Xi Pegasi', 'Markab'],
      ['Markab', 'Scheat', 'Alpheratz', 'Algenib', 'Markab'],
      ['Scheat', 'Matar', 'Pi Pegasi'],
      ['Scheat', 'Sadalbari', 'Lambda Pegasi', 'Iota Pegasi', 'Kappa Pegasi'],
    ],
  ),
  constellation(
    'aquila',
    'Aquila',
    [
      ['Altair', '19 50 47.0', '+08 52 06', 0.77, 0.22],
      ['Tarazed', '19 46 15.6', '+10 36 48', 2.72, 1.52],
      ['Alshain', '19 55 18.8', '+06 24 24', 3.71, 0.86],
      ['Okab', '19 05 24.6', '+13 51 48', 2.99, 0.01],
      ['Epsilon Aquilae', '18 59 37.4', '+15 04 06', 4.02, 1.08],
      ['Delta Aquilae', '19 25 29.9', '+03 06 53', 3.36, 0.32],
      ['Al Thalimain', '19 06 14.9', '-04 52 57', 3.43, -0.09],
      ['12 Aquilae', '19 01 40.8', '-05 44 21', 4.02, 1.09],
      ['Eta Aquilae', '19 52 28.4', '+01 00 20', 3.87, 0.75],
      ['Tseen Foo', '20 11 18.3', '-00 49 17', 3.24, -0.07],
    ],
    [
      ['Tarazed', 'Altair', 'Alshain', 'Eta Aquilae', 'Tseen Foo'],
      ['Altair', 'Okab', 'Epsilon Aquilae'],
      ['Altair', 'Delta Aquilae', 'Al Thalimain', '12 Aquilae'],
      ['Okab', 'Delta Aquilae', 'Eta Aquilae'],
    ],
  ),
  constellation(
    'delphinus',
    'Delphinus',
    [
      ['Aldulfin', '20 33 12.8', '+11 18 12', 4.03, -0.13],
      ['Rotanev', '20 37 32.9', '+14 35 43', 3.63, 0.44],
      ['Sualocin', '20 39 38.3', '+15 54 43', 3.77, -0.06],
      ['Gamma Delphini', '20 46 39.5', '+16 07 27', 3.9, 0.9],
      ['Delta Delphini', '20 43 27.5', '+15 04 28', 4.43, 0.32],
    ],
    [['Aldulfin', 'Rotanev', 'Sualocin', 'Gamma Delphini', 'Delta Delphini', 'Rotanev']],
  ),
  constellation(
    'cetus',
    'Cetus',
    [
      ['Menkar', '03 02 16.8', '+04 05 23', 2.53, 1.64],
      ['Lambda Ceti', '02 59 42.9', '+08 54 27', 4.7, -0.12],
      ['Mu Ceti', '02 44 56.5', '+10 06 51', 4.27, 0.31],
      ['Xi Ceti', '02 28 09.5', '+08 27 36', 4.28, -0.06],
      ['Kaffaljidhma', '02 43 18.0', '+03 14 09', 3.47, 0.09],
      ['Delta Ceti', '02 39 29.0', '+00 19 43', 4.07, -0.21],
      ['Mira', '02 19 20.8', '-02 58 39', 3.04, 1.42],
      ['Baten Kaitos', '01 51 27.6', '-10 20 06', 3.74, 1.14],
      ['Theta Ceti', '01 24 01.4', '-08 11 00', 3.6, 1.07],
      ['Eta Ceti', '01 08 35.4', '-10 10 56', 3.46, 1.16],
      ['Iota Ceti', '00 19 25.7', '-08 49 26', 3.56, 1.21],
      ['Diphda', '00 43 35.4', '-17 59 12', 2.04, 1.02],
      ['Tau Ceti', '01 44 04.1', '-15 56 15', 3.49, 0.72],
    ],
    [
      ['Kaffaljidhma', 'Menkar', 'Lambda Ceti', 'Mu Ceti', 'Xi Ceti', 'Kaffaljidhma'],
      ['Kaffaljidhma', 'Delta Ceti', 'Mira', 'Baten Kaitos', 'Theta Ceti', 'Eta Ceti', 'Iota Ceti'],
      ['Baten Kaitos', 'Tau Ceti', 'Diphda', 'Iota Ceti'],
    ],
  ),
  constellation(
    'grus',
    'Grus',
    [
      ['Aldhanab', '21 53 55.7', '-37 21 54', 3.0, -0.12],
      ['Lambda Gruis', '22 06 06.9', '-39 32 36', 4.47, 1.36],
      ['Mu Gruis', '22 15 36.9', '-41 20 48', 4.79, 0.8],
      ['Delta Gruis', '22 29 16.2', '-43 29 45', 3.97, 1.02],
      ['Tiaki', '22 42 40.1', '-46 53 05', 2.07, 1.61],
      ['Epsilon Gruis', '22 48 33.3', '-51 19 01', 3.49, 0.08],
      ['Zeta Gruis', '23 00 52.8', '-52 45 15', 4.11, 0.96],
      ['Alnair', '22 08 14.0', '-46 57 40', 1.73, -0.07],
      ['Iota Gruis', '23 10 21.5', '-45 14 48', 3.88, 1.0],
      ['Theta Gruis', '23 06 52.8', '-43 31 13', 4.28, 0.43],
    ],
    [
      ['Aldhanab', 'Lambda Gruis', 'Mu Gruis', 'Delta Gruis', 'Tiaki', 'Epsilon Gruis', 'Zeta Gruis'],
      ['Alnair', 'Tiaki', 'Iota Gruis', 'Theta Gruis'],
      ['Delta Gruis', 'Alnair'],
    ],
  ),
  constellation(
    'orion',
    'Orion',
    [
      ['Betelgeuse', '05 55 10.3', '+07 24 25', 0.5, 1.85],
      ['Rigel', '05 14 32.3', '-08 12 06', 0.13, -0.03],
      ['Bellatrix', '05 25 07.9', '+06 20 59', 1.64, -0.22],
      ['Mintaka', '05 32 00.4', '-00 17 57', 2.23, -0.22],
      ['Alnilam', '05 36 12.8', '-01 12 07', 1.7, -0.18],
      ['Alnitak', '05 40 45.5', '-01 56 34', 1.77, -0.21],
      ['Saiph', '05 47 45.4', '-09 40 11', 2.06, -0.17],
      ['Meissa', '05 35 08.3', '+09 56 03', 3.39, -0.18],
    ],
    [
      ['Betelgeuse', 'Meissa', 'Bellatrix', 'Mintaka', 'Alnilam', 'Alnitak', 'Betelgeuse'],
      ['Mintaka', 'Rigel', 'Saiph', 'Alnitak'],
    ],
  ),
  constellation(
    'cassiopeia',
    'Cassiopeia',
    [
      ['Caph', '00 09 10.7', '+59 08 59', 2.28, 0.34],
      ['Schedar', '00 40 30.4', '+56 32 14', 2.24, 1.17],
      ['Navi', '00 56 42.5', '+60 43 00', 2.15, -0.05],
      ['Ruchbah', '01 25 49.0', '+60 14 07', 2.68, 0.13],
      ['Segin', '01 54 23.7', '+63 40 12', 3.37, -0.15],
    ],
    [['Caph', 'Schedar', 'Navi', 'Ruchbah', 'Segin']],
  ),
  constellation(
    'cygnus',
    'Cygnus',
    [
      ['Deneb', '20 41 25.9', '+45 16 49', 1.25, 0.09],
      ['Sadr', '20 22 13.7', '+40 15 24', 2.23, 0.67],
      ['Aljanah', '20 46 12.7', '+33 58 13', 2.48, 1.03],
      ['Fawaris', '19 44 58.5', '+45 07 51', 2.87, -0.03],
      ['Albireo', '19 30 43.3', '+27 57 35', 3.05, 1.09],
    ],
    [
      ['Deneb', 'Sadr', 'Albireo'],
      ['Aljanah', 'Sadr', 'Fawaris'],
    ],
  ),
  constellation(
    'lyra',
    'Lyra',
    [
      ['Vega', '18 36 56.3', '+38 47 01', 0.03, 0.0],
      ['Zeta Lyrae', '18 44 46.4', '+37 36 18', 4.36, 0.19],
      ['Sheliak', '18 50 04.8', '+33 21 46', 3.52, 0.0],
      ['Sulafat', '18 58 56.6', '+32 41 22', 3.25, -0.05],
      ['Delta Lyrae', '18 54 30.3', '+36 53 55', 4.22, 1.58],
    ],
    [['Vega', 'Zeta Lyrae', 'Sheliak', 'Sulafat', 'Delta Lyrae', 'Zeta Lyrae']],
  ),
];

/** A constellation by its id (as the manifest names it). */
export function constellationById(id: string): Constellation {
  const found = CONSTELLATIONS.find((c) => c.id === id);
  if (!found) throw new Error(`Star Atlas has no constellation "${id}"`);
  return found;
}

/** Any star of the catalogue by its name. */
export function starByName(name: string): Star {
  for (const c of CONSTELLATIONS) for (const s of c.stars) if (s.name === name) return s;
  throw new Error(`Star Atlas has no star "${name}"`);
}
