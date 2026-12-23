import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert } from 'react-native';

import '@/core/i18n';
import { ActivityLimitsPage } from '@/features/conditions/presentation/limits-pages';
import type { UserProfile } from '@/features/user/domain/entities/user-profile';
import { useUserProfileStore } from '@/features/user/presentation/stores/user-profile-store';

import { asShown } from '../../../support/as-read';

const profile = (recommendationLimits: unknown = null) =>
  ({ id: 'user-1', pace: 1, updatedAt: null, recommendationLimits }) as UserProfile;

// The store saves optimistically: what a press writes is what the page shows next.
const updateProfile = jest.fn(async (fields: Partial<UserProfile>) => {
  useUserProfileStore.setState((s) => ({ profile: { ...s.profile!, ...fields } }));
});

beforeEach(() => {
  updateProfile.mockClear();
  useUserProfileStore.setState({ profile: profile(), updateProfile });
});

const press = (name: string) =>
  act(() => fireEvent.press(screen.getByRole('button', { name: asShown(name) })));

/**
 * Drags Material's slider (Jest renders it as an inert native view carrying its props) to `value`
 * and lets go. Found by what TalkBack reads: its end and value ("Mixed from, 50 km/h").
 */
function slider(label: string) {
  const node = screen.container.queryAll(
    (n) =>
      n.props.onValueChangeFinished &&
      (n.props.modifiers as { contentDescription?: string }[] | undefined)?.some(
        (m) => m.contentDescription === asShown(label),
      ),
  )[0];
  if (!node) throw new Error(`No slider "${label}"`);
  return node;
}
async function drag(label: string, value: number) {
  const node = slider(label);
  await act(() => fireEvent(node, 'valueChange', { nativeEvent: { value } }));
  await act(() => fireEvent(node, 'valueChangeFinished'));
}
const saved = () => updateProfile.mock.calls.at(-1)?.[0].recommendationLimits;

describe('ActivityLimitsPage', () => {
  it('should save only the changed factor, and take poor along when mixed passes it', async () => {
    await render(<ActivityLimitsPage type="hiking" />);
    expect(screen.queryByText('Restore defaults')).toBeNull();
    // Wind for hikes: mixed from 50, poor from 70 km/h, in steps of 5: let go between two, it snaps.
    await drag('Mixed from, 50 km/h', 73.4);
    expect(saved()).toEqual({ hiking: { gusts: { caution: 75, bad: 75 } } });
    // Said, not silent (round 1 of the follow-up, F-G1-poor-mixed-clamp-silent).
    expect(
      screen.getByText(
        asShown(
          'Mixed and poor both from 75 km/h: mixed never comes after poor, so the other end moves along.\nDefault: Mixed from 50 km/h, Poor from 70 km/h',
        ),
      ),
    ).toBeTruthy();
    await press('Restore defaults');
    expect(saved()).toEqual({});
    // It resets without asking (owner), and can be taken back (F-G1-reset-no-confirm).
    await press('Bring back my values');
    expect(saved()).toEqual({ hiking: { gusts: { caution: 75, bad: 75 } } });
  });

  it('should slide past the range to never, and a ski base down to never', async () => {
    useUserProfileStore.setState({
      profile: profile({ skitour: { newSnow: { caution: 150, bad: null } } }),
    });
    await render(<ActivityLimitsPage type="skitour" />);
    // New snow on skis: one step past 150 cm is never.
    await drag('Mixed from, 150 cm', 155);
    expect(saved()).toEqual({ skitour: { newSnow: { caution: null, bad: null } } });
    // Snow depth at start, goal and end: poor under 10 cm, down to 0 = never.
    await drag('Poor under, 10 cm', 0);
    expect(saved()).toMatchObject({ skitour: { snowCover: { caution: 30, bad: null } } });
  });

  it('should take a typed value, empty as never, and ignore a non-number or one out of range', async () => {
    await render(<ActivityLimitsPage type="hiking" />);
    const type = async (button: string, text: string) => {
      await press(button);
      const field = screen.getByDisplayValue(/^\d*$/);
      await act(() => fireEvent.changeText(field, text));
      await act(() => fireEvent(field, 'submitEditing'));
    };
    // Wind for hikes: mixed from 50 km/h.
    await type('Mixed from: 50 km/h', '45');
    expect(saved()).toEqual({ hiking: { gusts: { caution: 45, bad: 70 } } });
    updateProfile.mockClear();
    // Round 17 (F-G10-limit-invalid-entry): "-5" became 1 unseen; out of range changes nothing.
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await type('Poor from: 70 km/h', '400');
    await type('Poor from: 70 km/h', '-5');
    await type('Mixed from: 45 km/h', 'lots');
    expect(updateProfile).not.toHaveBeenCalled();
    // Each refusal says why (round 1 of the follow-up, F-G1-invalid-input-silent).
    expect(alert).toHaveBeenCalledTimes(3);
    expect(alert).toHaveBeenLastCalledWith(
      'Mixed from',
      asShown('Not saved: enter 5 to 150 km/h, or 0 for never.'),
    );
    alert.mockRestore();
    await type('Poor from: 70 km/h', '');
    expect(saved()).toEqual({ hiking: { gusts: { caution: 45, bad: null } } });
  });

  // #88 follow-up, round 6 (F-G1-nie-slider-touch): an end without a move saved an older draft.
  it('should save nothing when a slider ends without a move', async () => {
    await render(<ActivityLimitsPage type="hiking" />);
    await drag('Mixed from, 50 km/h', 60);
    updateProfile.mockClear();
    await press('Mixed from: 60 km/h');
    const field = screen.getByDisplayValue('60');
    await act(() => fireEvent.changeText(field, '0'));
    await act(() => fireEvent(field, 'submitEditing'));
    expect(saved()).toEqual({ hiking: { gusts: { caution: null, bad: 70 } } });
    updateProfile.mockClear();

    await act(() => fireEvent(slider('Mixed from, never'), 'valueChangeFinished'));

    expect(updateProfile).not.toHaveBeenCalled();
  });

  it('should take a pilot’s half millimetre and single km/h', async () => {
    await render(<ActivityLimitsPage type="paragliding" />);
    await press('Mixed from: 0.5 mm');
    const field = screen.getByDisplayValue('0.5');
    // As typed, not rounded to the slider's half millimetre (F-G1-decimal-rounds-silent).
    await act(() => fireEvent.changeText(field, '1,3'));
    await act(() => fireEvent(field, 'submitEditing'));
    expect(saved()).toEqual({ paragliding: { precipitation: { caution: 1.3, bad: 2 } } });
    await press('Mixed from: 15 km/h');
    const gusts = screen.getByDisplayValue('15');
    await act(() => fireEvent.changeText(gusts, '18'));
    await act(() => fireEvent(gusts, 'submitEditing'));
    expect(saved()).toMatchObject({ paragliding: { gusts: { caution: 18, bad: 25 } } });
  });

  it('should leave the stored limits alone when they can’t be read, and show the defaults', async () => {
    useUserProfileStore.setState({ profile: profile('garbage') });
    await render(<ActivityLimitsPage type="paragliding" />);
    expect(screen.getByText(asShown('15 km/h'))).toBeTruthy();
    expect(updateProfile).not.toHaveBeenCalled();
  });
});
