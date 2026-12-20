import { render, screen } from '@testing-library/react-native';
import { Keyboard, StyleSheet, Text } from 'react-native';

import { FormScrollView } from '@/core/adaptive/form-scroll';
import { GroupedList, ListSection, TextRow } from '@/core/adaptive/list';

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

// O-1 (Android): a phone number added at the form's end opened its keyboard over the new field.
it('should end a form list at the keyboard, and leave a plain list whole', async () => {
  jest.spyOn(Keyboard, 'isVisible').mockReturnValue(true);
  jest.spyOn(Keyboard, 'metrics').mockReturnValue({ height: 300 } as never);
  const list = (form: boolean) => (
    <GroupedList form={form} testID="list">
      <ListSection>
        <TextRow label="Phone" value="" onChangeText={jest.fn()} />
      </ListSection>
    </GroupedList>
  );

  await render(list(true));
  expect(StyleSheet.flatten(screen.getByTestId('list').props.style)).toMatchObject({
    marginBottom: 300,
  });

  await render(list(false));
  expect(StyleSheet.flatten(screen.getByTestId('list').props.style)?.marginBottom).toBeUndefined();
});

// Round 14 (Android): the map search's last results sat under the keyboard and the list, whose rows
// fit, didn't scroll.
it('should give a plain list room under its rows for the keyboard', async () => {
  jest.spyOn(Keyboard, 'isVisible').mockReturnValue(true);
  jest.spyOn(Keyboard, 'metrics').mockReturnValue({ height: 300 } as never);

  await render(
    <GroupedList testID="list">
      <ListSection>
        <TextRow label="Zermatt" value="" onChangeText={jest.fn()} />
      </ListSection>
    </GroupedList>,
  );

  expect(
    StyleSheet.flatten(screen.getByTestId('list').props.contentContainerStyle).paddingBottom,
  ).toBe(48 + 300);
});
