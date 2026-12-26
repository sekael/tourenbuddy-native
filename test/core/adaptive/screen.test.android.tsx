import { render, screen } from '@testing-library/react-native';

import '@/core/i18n';
import { Page, Screen } from '@/core/adaptive/screen';

// Review round 13 (Android): «Tour-Überschneidungen prüfen» was cut to «Tour-Überschneidungen pr…»
// beside the sheet's close button.
it('should give a page title two lines before it is cut', async () => {
  await render(
    <Screen>
      <Page title="Tour-Überschneidungen prüfen" onClose={jest.fn()} />
    </Screen>,
  );
  const title = screen.getByRole('heading', { name: 'Tour-Überschneidungen prüfen' });
  expect(title.props.numberOfLines).toBe(2);
});
