import { isDeletePhrase } from '@/features/user/domain/delete-phrase';

describe('isDeletePhrase', () => {
  it('should take the phrase in any case, with stray spaces around it', () => {
    expect(isDeletePhrase(' löschen ', 'LÖSCHEN')).toBe(true);
    expect(isDeletePhrase('Delete', 'DELETE')).toBe(true);
  });

  it('should refuse anything short of the phrase', () => {
    expect(isDeletePhrase('', 'DELETE')).toBe(false);
    expect(isDeletePhrase('DELET', 'DELETE')).toBe(false);
    expect(isDeletePhrase('DELETE IT', 'DELETE')).toBe(false);
    expect(isDeletePhrase('LOSCHEN', 'LÖSCHEN')).toBe(false);
  });
});
