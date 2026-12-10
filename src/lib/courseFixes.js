// Corrections for courses whose open data (OpenGolfAPI) is out of date.
// Pure, no network. The men's tees listed here replace the data's men's tees
// (women's "(W)" tees are kept as they are), so handicap strokes come out
// right. Applied when a course is loaded from the API or the backup and when
// a copy saved on the phone is read, so older saved copies get fixed too.
// Add a course: its `oga-<id>` key and every men's tee as [name, yards,
// rating, slope], from the club's current card.

const FIXES = {
  // Maderas Golf Club, Poway, CA (from the club's current ratings, Dec 2026).
  'oga-45c9a578-3856-4504-84b4-963553ed9185': [
    ['Black', 7159, 75.5, 141],
    ['Maderas', 6777, 73.8, 137],
    ['Blue', 6567, 72.8, 134],
    ['Old Coach', 6324, 71.7, 131],
    ['White', 6090, 70.6, 129],
    ['Turkey', 5800, 69.3, 126],
    ['Forward', 5475, 67.8, 122],
    ['Red', 4978, 65.4, 116],
  ],
  // Cottonwood Golf Club Ivanhoe Course, El Cajon, CA (ratings already
  // matched; yards from the current card, Dec 2026).
  'oga-a58820ba-3a2e-4bed-b4fe-b631c36eb772': [
    ['Black', 6760, 72.0, 123],
    ['White', 6342, 70.0, 117],
    ['Gold', 5656, 66.8, 110],
    ['Red', 5117, 64.2, 102],
  ],
};

const isWomens = (tee) => / \(W\)$/.test(tee?.name ?? '');
const same = (a, b) => a.length === b.length && a.every((t, i) => t.name === b[i].name && t.rating === b[i].rating && t.slope === b[i].slope && t.yards === b[i].yards);

/** The course with corrected tees, or the same object when nothing changes. */
export function fixCourse(course) {
  const fix = course && FIXES[course.id];
  if (!fix) return course;
  const tees = [
    ...fix.map(([name, yards, rating, slope]) => ({ name, rating, slope, yards })),
    ...(course.tees ?? []).filter(isWomens),
  ];
  return same(tees, course.tees ?? []) ? course : { ...course, tees };
}
