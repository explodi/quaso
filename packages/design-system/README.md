# Quaso design system

This package holds the React components, colors, fonts and brand pictures that the Quaso app and the project
website share. It is part of the Quaso repository and is not on npm.

```tsx
import { AnchorButton, H1, ThemeSwitch } from "@quaso/design-system";
import "@quaso/design-system/styles.css";
import "./styles.css";

export function Welcome() {
  return (
    <main>
      <H1>Translate together</H1>
      <ThemeSwitch variant="menu" />
      <AnchorButton href="/docs/" variant="primary">
        Read the docs
      </AnchorButton>
    </main>
  );
}
```

Load the shared styles one time, before your own. Call `initTheme()` before the first render to apply the
theme that the person chose. `useTheme()` and `useDarkTheme()` give the same choice to your own components.

## What you can import

| Import                            | Contents                                                    |
| --------------------------------- | ----------------------------------------------------------- |
| `@quaso/design-system`            | Components, icons and theme functions                       |
| `@quaso/design-system/styles.css` | The theme, the base styles and the styles of the components |
| `@quaso/design-system/tokens`     | The colors and their roles in each theme                    |
| `@quaso/design-system/icons`      | The SVG icons                                               |
| `@quaso/design-system/contrast`   | Functions that calculate contrast                           |
| `@quaso/design-system/assets/*`   | Fonts with their licenses, the cat and the pixel pattern    |

Components accept the normal HTML attributes. Give each control a label. `StateIcon` has no text for screen
readers, so put a text next to it or use `ColourLabel`.

See [Design system](../../docs/contributing/design-system.md) for the rules and checks.
