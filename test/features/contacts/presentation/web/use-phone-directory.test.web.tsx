import { act, renderHook } from '@testing-library/react';

import type { Contact } from '@/features/contacts/domain/entities/contact';
import { usePhoneDirectory } from '@/features/contacts/presentation/web/use-phone-directory.web';
import { useFriendshipsStore } from '@/features/friendships/presentation/stores/friendships-store';

const BEN = '00000000-0000-4000-8000-00000000000b';

function contact(id: string, ...phones: string[]): Contact {
  return {
    id,
    contactMethods: phones.map((value, i) => ({ id: `${id}-${i}`, methodType: 'phone', value })),
  } as unknown as Contact;
}

describe('usePhoneDirectory (web)', () => {
  const findUsersByPhones = jest.fn(async (_phones: string[]) => [
    { phone: '+41791111111', userId: BEN },
  ]);

  beforeEach(() => {
    findUsersByPhones.mockClear();
    useFriendshipsStore.setState({ findUsersByPhones } as never);
  });

  it('should not ask again for a number without an account when the list reloads', async () => {
    const first = [contact('a', '+41791111111'), contact('b', '+41792222222')];
    const { result, rerender } = renderHook(({ list }) => usePhoneDirectory(list, true), {
      initialProps: { list: first },
    });
    await act(async () => {});

    // The same contacts in a new array: what every reload of the list hands the hook.
    rerender({ list: [...first] });
    await act(async () => {});

    expect(findUsersByPhones).toHaveBeenCalledTimes(1);
    expect(result.current[0].get('+41791111111')).toBe(BEN);
  });

  it('should ask only for the number that is new', async () => {
    const first = [contact('a', '+41791111111'), contact('b', '+41792222222')];
    const { rerender } = renderHook(({ list }) => usePhoneDirectory(list, true), {
      initialProps: { list: first },
    });
    await act(async () => {});

    rerender({ list: [...first, contact('c', '+41793333333')] });
    await act(async () => {});

    expect(findUsersByPhones).toHaveBeenCalledTimes(2);
    expect(findUsersByPhones).toHaveBeenLastCalledWith(['+41793333333']);
  });

  it('should ask nothing while the caller has no verified number', async () => {
    renderHook(() => usePhoneDirectory([contact('a', '+41791111111')], false));
    await act(async () => {});

    expect(findUsersByPhones).not.toHaveBeenCalled();
  });
});
