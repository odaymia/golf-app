import { describe, expect, it } from 'vitest';
import { fixCourse } from './courseFixes.js';
import { courseFromApi } from './courseImport.js';

const MADERAS = 'oga-45c9a578-3856-4504-84b4-963553ed9185';

describe('fixCourse', () => {
  it('leaves other courses alone', () => {
    const c = { id: 'oga-other', tees: [{ name: 'Blue', rating: 70, slope: 120 }] };
    expect(fixCourse(c)).toBe(c);
    expect(fixCourse(null)).toBe(null);
  });

  it("replaces Maderas men's tees and keeps the women's", () => {
    const old = {
      id: MADERAS,
      name: 'Maderas Golf Club',
      tees: [
        { name: 'Black', rating: 75.2, slope: 142, yards: 7167 },
        { name: 'Blue', rating: 73.3, slope: 136, yards: 6670 },
        { name: 'White (W)', rating: 77.5, slope: 144, yards: 6368 },
      ],
    };
    const fixed = fixCourse(old);
    expect(fixed.name).toBe('Maderas Golf Club');
    expect(fixed.tees.map((t) => t.name)).toEqual(['Black', 'Maderas', 'Blue', 'Old Coach', 'White', 'Turkey', 'Forward', 'Red', 'White (W)']);
    expect(fixed.tees.find((t) => t.name === 'Blue')).toEqual({ name: 'Blue', rating: 72.8, slope: 134, yards: 6567 });
    expect(fixed.tees.at(-1)).toEqual(old.tees[2]);
    expect(fixCourse(fixed)).toBe(fixed); // already right: unchanged
  });

  it('applies when the course comes from the course database', () => {
    const holes_data = Array.from({ length: 18 }, (_, i) => ({ number: i + 1, par: 4, handicap_index: i + 1 }));
    const { course } = courseFromApi({
      id: '45c9a578-3856-4504-84b4-963553ed9185',
      course_name: 'Maderas Golf Club',
      holes: 18,
      holes_data,
      tees: [{ tee_name: 'Black', gender: 'Male', course_rating: 75.2, slope: 142, yardage: 7167 }],
    });
    expect(course.tees[0]).toEqual({ name: 'Black', rating: 75.5, slope: 141, yards: 7159 });
    expect(course.tees).toHaveLength(8);
  });
});
