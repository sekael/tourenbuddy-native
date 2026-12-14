import type { CSSProperties } from 'react';

import { classes, join } from './classes';
import styles from './avatar-badge.module.css';

const c = classes(styles);

/**
 * Who someone is at a glance, round (#90): their picture, else their emoji on a soft tint, else
 * their initials on the brand colour.
 */
export function AvatarBadge({
  letters,
  uri,
  emoji,
  size = 48,
  className,
}: {
  letters: string;
  uri?: string;
  emoji?: string;
  size?: number;
  className?: string;
}) {
  const style = { '--avatar-size': `${size}px` } as CSSProperties;
  if (uri)
    return (
      <img
        src={uri}
        alt=""
        aria-hidden="true"
        className={join(c('avatar'), className)}
        style={style}
      />
    );
  return (
    <span
      aria-hidden="true"
      className={join(c('avatar', { 'avatar--emoji': !!emoji }), className)}
      style={style}
    >
      {emoji ?? letters}
    </span>
  );
}
