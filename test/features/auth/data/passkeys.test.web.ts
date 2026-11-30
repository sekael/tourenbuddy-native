import { fromBrowser, onRelyingParty } from '@/features/auth/data/passkeys.web';

describe('passkeys on the web (polish-web D6b)', () => {
  it.each([
    ['tourenbuddy.ch', true],
    ['test.tourenbuddy.ch', true],
    ['localhost', false],
    ['eviltourenbuddy.ch', false],
    ['tourenbuddy.ch.example.com', false],
  ])('should offer passkeys on %s: %s', (host, expected) => {
    expect(onRelyingParty(host)).toBe(expected);
  });

  it.each([
    ['NotAllowedError', 'cancelled'],
    ['AbortError', 'cancelled'],
    ['InvalidStateError', 'exists'],
    ['SecurityError', 'failed'],
  ])("should read the browser's %s as %s", (name, reason) => {
    expect(fromBrowser(new DOMException('x', name)).reason).toBe(reason);
  });
});
