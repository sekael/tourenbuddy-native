import { termsGate, termsGateOffline } from '@/features/terms/domain/terms';

const OLD = '2026-11-22';
const NEW = '2027-03-01';

describe('termsGate', () => {
  it.each([
    ['an app older than the version in force', OLD, NEW, NEW, 'update'],
    ['an older app that never accepted', OLD, NEW, null, 'update'],
    ['a first acceptance', OLD, OLD, null, 'accept'],
    // A new version in TestFlight or in review while the stores still offer the old one.
    ['a newer app and a new account', NEW, OLD, null, 'accept'],
    ['a newer app, the version in force accepted', NEW, OLD, OLD, 'changed'],
    ['a newer app, its own version accepted', NEW, OLD, NEW, 'pass'],
    ['the older app of someone who accepted newer terms elsewhere', OLD, OLD, NEW, 'pass'],
    ['terms no longer in force', NEW, NEW, OLD, 'changed'],
  ])('should answer %s', (_, bundled, current, accepted, gate) => {
    expect(termsGate(bundled, { current, accepted })).toBe(gate);
  });
});

describe('termsGateOffline', () => {
  it.each([
    ['let an updated app open on an acceptance still in force', NEW, OLD, OLD, 'pass'],
    ['not open on an acceptance no longer in force', NEW, NEW, OLD, 'changed'],
    ['not open for someone who never accepted', NEW, OLD, null, 'accept'],
    ['not open an app older than the version in force', OLD, NEW, NEW, 'update'],
  ])('should %s', (_, bundled, current, accepted, gate) => {
    expect(termsGateOffline(bundled, { current, accepted })).toBe(gate);
  });
});
