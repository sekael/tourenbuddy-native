import { fireEvent, render, screen } from '@testing-library/react-native';

import '@/core/i18n';
import { TextField } from '@/core/adaptive/text-field';

// Android draws the × iOS has built in: an address carried over from the other screen is replaced,
// not typed onto (#79 review).
describe('TextField clearable (Android)', () => {
  it('should empty the field from its ×, shown only while it is edited and has text', async () => {
    const change = jest.fn();
    await render(
      <TextField label="Email address" value="anna@example.com" onChangeText={change} clearable />,
    );
    expect(screen.queryByRole('button', { name: 'Clear text' })).toBeNull();

    await fireEvent(screen.getByLabelText('Email address'), 'focus');
    await fireEvent.press(screen.getByRole('button', { name: 'Clear text' }));

    expect(change).toHaveBeenCalledWith('');
  });

  it('should offer no × for an empty field', async () => {
    await render(<TextField label="Email address" value="" onChangeText={jest.fn()} clearable />);

    await fireEvent(screen.getByLabelText('Email address'), 'focus');

    expect(screen.queryByRole('button', { name: 'Clear text' })).toBeNull();
  });
});
