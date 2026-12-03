import { act, fireEvent, render } from '@testing-library/react-native';
import * as SMS from 'expo-sms';
import { Alert } from 'react-native';

import '@/core/i18n';
import type { Contact } from '@/features/contacts/domain/entities/contact';
import { PartnerMessageRow } from '@/features/tours/presentation/partner-message-row';

import { hasSwiftText, isSwiftDisabled, swiftButton } from '../../../support/swift-ui';

jest.mock('expo-sms', () => ({
  isAvailableAsync: jest.fn(),
  sendSMSAsync: jest.fn(),
}));

const sms = jest.mocked(SMS);
const TEXT = 'Mäderhorn · Saturday, January 16, 2027';

function partner(id: string, firstName: string, phone?: string): Contact {
  return {
    id,
    userId: 'u1',
    firstName,
    lastName: null,
    displayName: null,
    updatedAt: null,
    contactMethods: phone
      ? [
          {
            id: `${id}-m`,
            contactId: id,
            methodType: 'phone',
            value: phone,
            label: null,
            isPrimary: true,
            isValid: true,
          },
        ]
      : [],
  };
}

const sinja = partner('c1', 'Sinja', '+41791111111');
const markus = partner('c2', 'Markus', '+41792222222');
const lea = partner('c3', 'Lea');

const press = () => act(() => fireEvent(swiftButton('Message everyone'), 'buttonPress'));

beforeEach(() => {
  jest.clearAllMocks();
  sms.isAvailableAsync.mockResolvedValue(true);
  sms.sendSMSAsync.mockResolvedValue({ result: 'sent' });
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});

it('should address every partner and fill in the tour', async () => {
  await render(<PartnerMessageRow partners={[sinja, markus]} text={TEXT} />);

  await press();

  expect(sms.sendSMSAsync).toHaveBeenCalledWith(['+41791111111', '+41792222222'], TEXT);
});

it('should name a partner without a number and leave them out', async () => {
  await render(<PartnerMessageRow partners={[sinja, lea, markus]} text={TEXT} />);

  expect(hasSwiftText('No number: Lea')).toBe(true);
  await press();

  expect(sms.sendSMSAsync).toHaveBeenCalledWith(['+41791111111', '+41792222222'], TEXT);
});

it('should be disabled and say why when no partner has a number', async () => {
  await render(<PartnerMessageRow partners={[lea, partner('c4', 'Tim')]} text={TEXT} />);

  expect(isSwiftDisabled(swiftButton('Message everyone'))).toBe(true);
  expect(hasSwiftText('No phone numbers yet')).toBe(true);
});

it('should not offer a group message to a single partner', async () => {
  await render(<PartnerMessageRow partners={[sinja]} text={TEXT} />);

  expect(hasSwiftText('Message everyone')).toBe(false);
});

it.each([
  ['cannot send messages', () => sms.isAvailableAsync.mockResolvedValueOnce(false)],
  ['fails to open the composer', () => sms.sendSMSAsync.mockRejectedValueOnce(new Error('busy'))],
])('should say so when the device %s', async (_, arrange) => {
  arrange();
  await render(<PartnerMessageRow partners={[sinja, markus]} text={TEXT} />);

  await press();

  expect(Alert.alert).toHaveBeenCalledWith(
    'Messages unavailable',
    "This device can't send messages.",
  );
});

it('should open one composer for a double tap', async () => {
  sms.sendSMSAsync.mockReturnValueOnce(new Promise(() => {}));
  await render(<PartnerMessageRow partners={[sinja, markus]} text={TEXT} />);

  const row = swiftButton('Message everyone');
  await act(async () => {
    fireEvent(row, 'buttonPress');
    fireEvent(row, 'buttonPress');
  });

  expect(sms.isAvailableAsync).toHaveBeenCalledTimes(1);
  expect(sms.sendSMSAsync).toHaveBeenCalledTimes(1);
});
