import type { ReactNode } from 'react';

import { BottomSheet } from './bottom-sheet.web';
import { DialogWindow, type OverlayProps } from './dialog-window.web';
import { FullScreenPage } from './full-screen-page.web';
import { PlacePanel, usePlaceSurface } from './place-panel.web';
import { useEscapeClose } from './use-escape-close.web';
import { useIsDesktop } from './use-media-query.web';

/**
 * The PWA's `<AdaptiveOverlay>`: a bottom sheet on phones (fitting its content unless
 * `fitContent={false}`), a dialog from 600 px, and with `page` a full-screen page on phones for
 * data entry. Inside a place (`PlaceSurface`, polish-web D3) it is the place's panel instead.
 */
export function AdaptiveOverlay({
  fitContent = true,
  page,
  pageAction,
  ...props
}: OverlayProps & { fitContent?: boolean; page?: boolean; pageAction?: ReactNode }) {
  const isDesktop = useIsDesktop();
  const inPlace = usePlaceSurface();
  // A place's panel handles its own Escape (back within the place); a collapsed overlay none.
  useEscapeClose(inPlace || props.collapsed ? undefined : props.onClose);
  if (inPlace)
    return (
      <PlacePanel
        {...props}
        headerActions={
          pageAction || props.headerActions ? (
            <>
              {props.headerActions}
              {pageAction}
            </>
          ) : undefined
        }
      />
    );
  if (!isDesktop && page)
    return (
      <FullScreenPage
        title={props.title}
        ariaLabel={props.ariaLabel}
        showBack={props.showBack}
        collapsed={props.collapsed}
        onClose={props.onClose}
        onBack={props.onBack}
        pageAction={pageAction}
      >
        {props.children}
      </FullScreenPage>
    );
  if (!isDesktop) return <BottomSheet {...props} fitContent={fitContent} />;
  return <DialogWindow {...props} />;
}
