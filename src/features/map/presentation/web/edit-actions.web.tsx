import { useTranslation } from 'react-i18next';

import { BaseIconButton } from '@/core/web/base-icon-button.web';

type Action = { onPress: () => void; disabled: boolean };

/**
 * Undo, redo, reverse and delete for a line being shaped, as on iOS and Android (track-drawing
 * "Undo, redo and delete in every drawing step"): side by side at the panel's top right.
 * No `reverse`: the line can't run the other way here, so it isn't shown. `id` prefixes the test ids.
 */
export function EditActions({
  id,
  undo,
  redo,
  reverse,
  remove,
}: {
  id: string;
  undo: Action;
  redo: Action;
  reverse?: Action;
  remove: Action;
}) {
  const { t } = useTranslation('web');
  const buttons = [
    { key: 'undo', icon: 'undo', label: t('map.draw.undo'), action: undo },
    { key: 'redo', icon: 'redo', label: t('map.draw.redo'), action: redo },
    ...(reverse
      ? [{ key: 'reverse', icon: 'swap_vert', label: t('map.draw.reverse'), action: reverse }]
      : []),
    { key: 'delete', icon: 'delete', label: t('map.draw.delete'), action: remove },
  ];
  return buttons.map(({ key, icon, label, action }) => (
    <BaseIconButton
      key={key}
      name={icon}
      label={label}
      disabled={action.disabled}
      data-testid={`${id}-${key}`}
      onClick={action.onPress}
    />
  ));
}
