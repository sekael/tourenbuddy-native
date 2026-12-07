import { AlertDialog, Column, Host, Text, TextButton } from '@expo/ui/jetpack-compose';
import { Alert, type AlertButton } from 'react-native';
import { create } from 'zustand';

import { color } from '@/core/theme/tokens';

type Shown = { title: string; message?: string; buttons: AlertButton[] };

const useAlerts = create<{ queue: Shown[] }>(() => ({ queue: [] }));

/**
 * React Native's `Alert` draws the AppCompat dialog (teal, uppercase buttons), not Material 3:
 * every alert opens Compose's Material 3 dialog instead, installed when this module loads (the root
 * layout imports it and renders `AlertHost`). One at a time, in order. Back or a tap outside picks
 * the Cancel button, or the only button; with choices and no Cancel, the user has to pick one.
 */
Alert.alert = (title, message, buttons) => {
  const shown: Shown = {
    title: title ?? '',
    message: message ?? undefined,
    buttons: buttons?.length ? buttons : [{ text: 'OK' }],
  };
  useAlerts.setState(({ queue }) => ({ queue: [...queue, shown] }));
};

/** A system alert with one OK button. */
export function showAlert(title: string, message: string) {
  Alert.alert(title, message);
}

/** The alert on top of the queue. */
export function AlertHost() {
  const shown = useAlerts((state) => state.queue[0]);
  if (!shown) return null;

  const close = (button: AlertButton) => {
    useAlerts.setState(({ queue }) => ({ queue: queue.slice(1) }));
    button.onPress?.();
  };
  const cancel = shown.buttons.find((button) => button.style === 'cancel');
  const others = shown.buttons.filter((button) => button !== cancel);
  // More than one choice: all stacked, Cancel last, as Material does when they don't fit a row.
  const stacked = others.length > 1 ? [...others, ...(cancel ? [cancel] : [])] : null;
  const confirm = others[0] ?? cancel!;
  const dismiss = others.length === 1 ? cancel : undefined;
  const fallback = cancel ?? (shown.buttons.length === 1 ? shown.buttons[0] : undefined);
  const textButton = (button: AlertButton) => (
    <TextButton key={button.text} onClick={() => close(button)}>
      <Text
        color={button.style === 'destructive' ? color.error : color.primary}
        style={{ typography: 'labelLarge' }}
      >
        {button.text ?? 'OK'}
      </Text>
    </TextButton>
  );

  return (
    <Host matchContents colorScheme="light">
      <AlertDialog
        colors={{
          containerColor: color.background,
          titleContentColor: color.onSurface,
          textContentColor: color.onSurfaceVariant,
        }}
        onDismissRequest={() => (fallback ? close(fallback) : undefined)}
      >
        <AlertDialog.Title>
          <Text style={{ typography: 'headlineSmall' }}>{shown.title}</Text>
        </AlertDialog.Title>
        {shown.message ? (
          <AlertDialog.Text>
            <Text style={{ typography: 'bodyMedium' }}>{shown.message}</Text>
          </AlertDialog.Text>
        ) : null}
        <AlertDialog.ConfirmButton>
          {stacked ? (
            <Column horizontalAlignment="end">{stacked.map(textButton)}</Column>
          ) : (
            textButton(confirm)
          )}
        </AlertDialog.ConfirmButton>
        {dismiss ? (
          <AlertDialog.DismissButton>{textButton(dismiss)}</AlertDialog.DismissButton>
        ) : null}
      </AlertDialog>
    </Host>
  );
}
