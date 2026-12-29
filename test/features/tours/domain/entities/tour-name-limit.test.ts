import { nameAtLimit, TOUR_NAME_MAX_LENGTH } from '@/features/tours/domain/entities/tour';

describe('nameAtLimit', () => {
  it('should report the limit only once the field holds the maximum', () => {
    expect(nameAtLimit('a'.repeat(TOUR_NAME_MAX_LENGTH - 1))).toBe(false);
    expect(nameAtLimit('a'.repeat(TOUR_NAME_MAX_LENGTH))).toBe(true);
    expect(nameAtLimit('')).toBe(false);
  });
});
