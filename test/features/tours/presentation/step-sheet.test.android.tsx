import { act, renderHook } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { useStepSheetInset } from '@/features/tours/presentation/step-sheet';

const mockDetent: { emit?: (index: number) => void } = {};
jest.mock('expo-router', () => ({
  useNavigation: () => ({
    addListener: (_event: string, listener: (e: { data: { index: number } }) => void) => {
      mockDetent.emit = (index) => listener({ data: { index } });
      return () => undefined;
    },
  }),
}));

// Round 16 (Android): the route step's small sheet cut the rows below its card off under the
// gesture bar. At the small height it shows the card only; the rows come with the medium height.
it('should show only the card while the sheet stands at its small height', async () => {
  const hook = await renderHook(() => useStepSheetInset(), {
    wrapper: ({ children }) => (
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 411, height: 914 },
          insets: { top: 52, left: 0, right: 0, bottom: 24 },
        }}
      >
        {children}
      </SafeAreaProvider>
    ),
  });
  expect(hook.result.current).toBe(true);

  await act(async () => mockDetent.emit?.(1));
  expect(hook.result.current).toBe(false);

  await act(async () => mockDetent.emit?.(0));
  expect(hook.result.current).toBe(true);
});
