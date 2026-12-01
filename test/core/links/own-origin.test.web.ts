import { onOwnOrigin } from '@/core/links/own-origin';

const ORIGIN = 'https://test.tourenbuddy.ch';

describe('onOwnOrigin', () => {
  it.each([
    ['https://tourenbuddy.ch/?notification=n1', `${ORIGIN}/?notification=n1`],
    [`${ORIGIN}/?notification=n1`, `${ORIGIN}/?notification=n1`],
    ['https://tourenbuddy.ch/calendar?x=1', `${ORIGIN}/calendar?x=1`],
    ['/', `${ORIGIN}/`],
    ['https://tourenbuddy.ch', `${ORIGIN}/`],
    ['https://tourenbuddy.ch//evil.example/a', `${ORIGIN}//evil.example/a`],
    ['mailto:someone@evil.example', `${ORIGIN}/someone@evil.example`],
  ])('opens %s as %s', (link, expected) => {
    expect(onOwnOrigin(link, ORIGIN)).toBe(expected);
  });
});
