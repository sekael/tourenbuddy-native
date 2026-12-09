import { StyleSheet } from 'react-native';

import { color } from '@/core/theme/tokens';

import { Text, type TextProps } from './text';

const MARK = '\u0001';

/** A placeholder value for `t()`, replaced by the link of that id: `t(key, { terms: linkMark('terms') })`. */
export const linkMark = (id: string) => `${MARK}${id}${MARK}`;

/**
 * A sentence with inline links: the catalog keeps the whole sentence with `{{placeholders}}`, so each
 * language orders it its own way, and each placeholder becomes a tappable word.
 */
export function LinkedText({
  text,
  links,
  linkStyle,
  ...props
}: TextProps & {
  text: string;
  links: Record<string, { label: string; onPress: () => void }>;
  /** The links' look where the app's blue wouldn't read (over a photo). */
  linkStyle?: TextProps['style'];
}) {
  return (
    <Text {...props}>
      {text.split(MARK).map((part, i) => {
        const link = i % 2 ? links[part] : undefined;
        return link ? (
          // The sentence's own size: a nested text sets its variant's, the body's by default.
          <Text
            key={i}
            variant={props.variant}
            role="link"
            style={[styles.link, linkStyle]}
            onPress={link.onPress}
          >
            {link.label}
          </Text>
        ) : (
          part
        );
      })}
    </Text>
  );
}

const styles = StyleSheet.create({ link: { color: color.primary } });
