import { render, screen } from '@testing-library/react-native';

import { ToggleRow } from '@/core/adaptive/list';

// Review round 10 (Android): React Native's switch drops `aria-label`, so TalkBack met a switch
// without a name beside the words "Private".
it('should give its switch the title of its row as its name', async () => {
  await render(<ToggleRow title="Private" value={false} onValueChange={jest.fn()} />);
  const [toggle] = screen.container.queryAll((node) => node.props.accessibilityRole === 'switch');
  expect(toggle!.props.accessibilityLabel).toBe('Private');
});
