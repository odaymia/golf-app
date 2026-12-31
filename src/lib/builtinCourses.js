// Courses built into the app, so they're always in search (even when the
// OpenGolfAPI is down) with real tees, ratings and slopes. Our course shape:
// { id, name, place, holes: [{ par, hcp }] x18, tees: [{ name, rating, slope, yards }] }
// Ratings/slopes: GolfPass scorecards (Nov 2026); (W) = women's rating.
// Hole stroke indexes are per 18-hole combination, as on the club's cards.

const holes = (pars, hcps) => pars.map((par, i) => ({ par, hcp: hcps[i] }));

// Steele Canyon Golf Club, Jamul, CA: 27 holes (Canyon, Ranch, Vineyard
// nines) played as three 18-hole combinations.
const RANCH = [4, 4, 4, 3, 5, 4, 4, 3, 5]; // par 36
const VINEYARD = [4, 4, 3, 4, 4, 5, 3, 4, 4]; // par 35
const CANYON = [4, 5, 3, 5, 3, 4, 3, 4, 4]; // par 35

const steele = (id, name, pars, hcps, tees) => ({
  id,
  name: `Steele Canyon Golf Club ${name}`,
  place: 'Jamul, CA',
  holes: holes(pars, hcps),
  tees: tees.map(([teeName, yards, rating, slope]) => ({ name: teeName, rating, slope, yards })),
  source: { provider: 'scribble', note: 'Built into Scribble' },
});

// Singing Hills Golf Resort at Sycuan, El Cajon, CA: two 18-hole courses.
const singingHills = (id, name, pars, hcps, tees) => ({
  id,
  name: `Singing Hills Golf Resort at Sycuan ${name}`,
  place: 'El Cajon, CA',
  holes: holes(pars, hcps),
  tees: tees.map(([teeName, yards, rating, slope]) => ({ name: teeName, rating, slope, yards })),
  source: { provider: 'scribble', note: 'Built into Scribble' },
});

// Omni Interlocken Golf Club, Broomfield, CO: 27 holes (three par-36 nines).
// OpenGolfAPI and GolfPass name the nines back to front ("Eldorado Sunshine"
// plays Sunshine first). Which nine is which comes from the club's own black
// tee lengths: Eldorado 3436, Vista 3521, Sunshine 3519.
const ELDORADO = [4, 3, 4, 4, 5, 3, 4, 4, 5];
const VISTA = [4, 3, 4, 5, 3, 4, 4, 5, 4];
const SUNSHINE = [4, 4, 3, 4, 4, 5, 4, 3, 5];

const interlocken = (id, name, pars, hcps, tees) => ({
  id,
  name: `Omni Interlocken Golf Club ${name}`,
  place: 'Broomfield, CO',
  holes: holes(pars, hcps),
  tees: tees.map(([teeName, yards, rating, slope]) => ({ name: teeName, rating, slope, yards })),
  source: { provider: 'scribble', note: 'Built into Scribble' },
});

// OpenGolfAPI courses a built-in one replaces (left out of search results):
// the three Interlocken cards with their nines named back to front.
export const REPLACED_COURSES = new Set([
  'a6caa464-a709-46ed-a522-b9b8870c5476',
  'b6e3cc13-bdb5-47a0-9fd2-25ef2b82f000',
  'cc23d9cf-9d6c-46c8-a18f-890760416ee7',
]);

export const BUILTIN_COURSES = [
  steele(
    'sc-steele-vineyard-canyon',
    'Vineyard/Canyon',
    [...VINEYARD, ...CANYON],
    [13, 9, 15, 7, 3, 1, 17, 5, 11, 8, 4, 12, 2, 18, 14, 16, 6, 10],
    [
      ['Black Knight', 6561, 71.8, 135],
      ['Blue', 6144, 69.9, 130],
      ['White', 5903, 68.8, 127],
      ['Gold', 5273, 66.0, 120],
      ['White (W)', 5903, 74.9, 132],
      ['Gold (W)', 5273, 71.3, 124],
      ['Combo (W)', 4992, 69.5, 120],
      ['Red (W)', 4592, 67.3, 115],
    ],
  ),
  steele(
    'sc-steele-canyon-ranch',
    'Canyon/Ranch',
    [...CANYON, ...RANCH],
    [7, 3, 11, 1, 17, 13, 15, 5, 9, 18, 10, 8, 16, 2, 6, 12, 14, 4],
    [
      ['Black Knight', 6781, 73.1, 139],
      ['Blue', 6432, 71.4, 135],
      ['White', 6196, 70.4, 132],
      ['Gold', 5622, 67.7, 126],
      ['White (W)', 6196, 75.6, 135],
      ['Gold (W)', 5622, 72.4, 128],
      ['Combo (W)', 5099, 69.6, 122],
      ['Red (W)', 4627, 66.8, 116],
    ],
  ),
  steele(
    'sc-steele-ranch-vineyard',
    'Ranch/Vineyard',
    [...RANCH, ...VINEYARD],
    [17, 9, 7, 15, 1, 5, 11, 13, 3, 14, 10, 16, 8, 4, 2, 18, 6, 12],
    [
      ['Black Knight', 6908, 73.7, 141],
      ['Blue', 6456, 71.7, 136],
      ['White', 6223, 70.8, 133],
      ['Gold', 5577, 67.9, 127],
      ['White (W)', 6223, 76.1, 135],
      ['Gold (W)', 5577, 72.5, 127],
      ['Combo (W)', 5105, 69.9, 121],
      ['Red (W)', 4747, 67.9, 117],
    ],
  ),
  singingHills(
    'sc-singing-hills-willow-glen',
    'Willow Glen',
    [4, 4, 4, 4, 5, 3, 4, 5, 3, 5, 4, 3, 4, 4, 4, 4, 5, 3],
    [7, 13, 3, 11, 9, 15, 5, 1, 17, 12, 8, 16, 14, 10, 6, 2, 4, 18],
    [
      ['Blue', 6651, 72.3, 128],
      ['White', 6200, 70.1, 123],
      ['Red', 5454, 66.5, 115],
      ['Blue (W)', 6651, 78.3, 142],
      ['White (W)', 6200, 75.8, 136],
      ['Red (W)', 5454, 71.9, 128],
    ],
  ),
  singingHills(
    'sc-singing-hills-oak-glen',
    'Oak Glen',
    [4, 4, 4, 3, 4, 3, 5, 4, 4, 5, 4, 4, 4, 4, 3, 4, 4, 5],
    [5, 15, 9, 13, 1, 17, 7, 11, 3, 6, 12, 10, 8, 18, 16, 2, 14, 4],
    [
      ['Blue', 6820, 72.8, 132],
      ['White', 6186, 70.0, 125],
      ['Red', 5359, 65.8, 115],
      ['Blue (W)', 6820, 79.2, 143],
      ['White (W)', 6186, 75.7, 135],
      ['Red (W)', 5359, 71.1, 124],
    ],
  ),
  interlocken(
    'sc-interlocken-eldorado-vista',
    'Eldorado/Vista',
    [...ELDORADO, ...VISTA],
    [7, 13, 1, 15, 3, 9, 11, 5, 17, 10, 16, 12, 8, 6, 18, 2, 14, 4],
    [
      ['Black', 6957, 72.1, 141],
      ['Black/Gold', 6678, 70.7, 135],
      ['Gold', 6538, 70.1, 133],
      ['Gold/Blue', 6236, 68.8, 130],
      ['Blue', 6071, 68.1, 125],
      ['White', 5593, 66.1, 116],
      ['Red', 5182, 64.2, 109],
      ['Blue (W)', 6071, 73.5, 147],
      ['White (W)', 5593, 70.9, 134],
      ['Red (W)', 5182, 68.8, 129],
    ],
  ),
  interlocken(
    'sc-interlocken-vista-sunshine',
    'Vista/Sunshine',
    [...VISTA, ...SUNSHINE],
    [9, 17, 13, 3, 11, 15, 1, 5, 7, 14, 10, 12, 16, 6, 4, 2, 18, 8],
    [
      ['Black', 7040, 72.5, 140],
      ['Black/Gold', 6778, 71.1, 136],
      ['Gold', 6622, 70.3, 131],
      ['Gold/Blue', 6347, 69.3, 128],
      ['Blue', 6131, 68.7, 122],
      ['White', 5655, 66.1, 117],
      ['Red', 5178, 63.9, 110],
      ['Blue (W)', 6131, 74.1, 146],
      ['White (W)', 5655, 71.6, 132],
      ['Red (W)', 5178, 69.0, 124],
    ],
  ),
  interlocken(
    'sc-interlocken-sunshine-eldorado',
    'Sunshine/Eldorado',
    [...SUNSHINE, ...ELDORADO],
    [9, 3, 7, 11, 5, 17, 1, 13, 15, 8, 14, 2, 16, 4, 10, 12, 6, 18],
    [
      ['Black', 6955, 72.2, 137],
      ['Black/Gold', 6738, 71.0, 134],
      ['Gold', 6552, 70.2, 130],
      ['Gold/Blue', 6313, 69.3, 128],
      ['Blue', 6094, 68.6, 124],
      ['White', 5676, 66.4, 119],
      ['Red', 5200, 64.1, 110],
      ['Blue (W)', 6094, 74.0, 146],
      ['White (W)', 5676, 71.7, 135],
      ['Red (W)', 5200, 69.0, 126],
    ],
  ),
];
