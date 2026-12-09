import { render, screen } from '@testing-library/react-native';
import { Keyboard, StyleSheet, Text } from 'react-native';

import { FormScrollView } from '@/core/adaptive/form-scroll';

// Android draws edge to edge: the form ends at the keyboard's top. Seen in review (#79): the code
// screen opened with the keyboard already up, heard no "shown", and sat under the keyboard.
it('should end at the keyboard when it opens with the keyboard already up', async () => {
  jest.spyOn(Keyboard, 'isVisible').mockReturnValue(true);
  jest.spyOn(Keyboard, 'metrics').mockReturnValue({ height: 300 } as never);

  await render(
    <FormScrollView testID="form">
      <Text>Code</Text>
    </FormScrollView>,
  );

  expect(StyleSheet.flatten(screen.getByTestId('form').props.style)).toMatchObject({
    marginBottom: 300,
  });
});

it('should take the whole height with no keyboard up', async () => {
  jest.spyOn(Keyboard, 'isVisible').mockReturnValue(false);

  await render(
    <FormScrollView testID="form">
      <Text>Code</Text>
    </FormScrollView>,
  );

  expect(StyleSheet.flatten(screen.getByTestId('form').props.style)?.marginBottom).toBeUndefined();
});
