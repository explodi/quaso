# Design system

The design system holds the shared controls, colors and fonts of the Quaso website and the project website.
A catalog shows every component and its states.

[Set up a development environment](README.md), then start Quaso:

```sh
npm run dev
```

Open the catalog at `http://localhost:5173/design.html`. It needs no account and makes no API requests.

The components are in `packages/design-system`. This package does not know about the API, the routes or
translations. Workflows stay in `packages/web`, and the landing page stays in `site`.

## Use a component

Import components from the package, and load its styles one time before your own:

```tsx
import { Button, Field, H1, Input } from "@quaso/design-system";
import "@quaso/design-system/styles.css";
```

- Import only what the package exports, never a path into its source.
- Use the shared `Button`, `Input`, `Select`, `Checkbox`, `Switch`, `TextArea`, `Dialog` and other controls.
  ESLint refuses the native tags in the app and the site.
- Put an input into a `Field`. It connects the label, the hint and the error to the input.
- A `Button` does not submit a form unless you set `type="submit"`. A busy button keeps the focus and ignores
  more clicks.
- For links inside the app, use its own `Link` and `ButtonLink`. For other links and downloads, use `A` and
  `AnchorButton`.
- If you need a control twice, add it to this package and to the catalog.

`section`, `div`, `span` and `p` stay native.

## Colors

All colors are in `packages/design-system/src/styles/tokens.ts`. The light and the dark theme give each color a
role. Use the roles in styles, such as `var(--surface)`, `var(--fg)` and `var(--danger)`, and never write a color
value.

| Color     | Value     | Use                            |
| --------- | --------- | ------------------------------ |
| Plum      | `#261230` | Text, and dark surfaces        |
| Lime      | `#d7ff64` | The main action                |
| Mint      | `#80e5dc` | Patterns and accents           |
| Off-white | `#f4f4f1` | Light surfaces, and light text |

After a change to the colors, generate the styles and run the tests:

```sh
npm run design:tokens
npx vitest run packages/design-system
```

Commit the generated `theme.css` and icons with your change. The tests check the contrast in both themes, and
whether people with red-green color blindness can tell the states apart.

**Never show a state with color alone.** Each state also has a shape and a label.

The app follows the theme of the system until a person chooses one. The project website always follows the
system.

## Text

Use `H1` to `H4` for titles. They use the four Jersey fonts, which are part of the package:

| Level | Font      | Size       |
| ----- | --------- | ---------- |
| H1    | Jersey 25 | 40 to 56px |
| H2    | Jersey 20 | 28 to 36px |
| H3    | Jersey 15 | 28px       |
| H4    | Jersey 10 | 24px       |

- Set `ui` on titles in the app. They are then smaller: 32px for H1 and 24px for the others.
- Set `display` only on brand and marketing titles.
- Do not make the Jersey fonts bold, wider or narrower.
- Use the system font for everything else, and always for source texts and translations.
- Set `lang` and `dir` on a translation, and let long text wrap.

Sizes, spaces and the length of animations are in `styles/foundations.css`.

## Shapes and pixel art

- Corners are square. Shadows are solid and have no blur.
- The cat is in `packages/design-system/src/assets/quaso-cat.svg`, on a grid of 32×26 pixels. Use the SVG at any
  size, and never smooth it.
- `Wordmark` shows the cat with the name. `QuasoMascot` shows the cat alone.
- `PixelPattern` fills empty areas and banners. Keep it away from text, forms and tables.
- Controls are 44px high or more, so that people can touch them. Put a checkbox, a radio button or a switch into
  a `Label`, so that the whole row reacts.

## Check a change

Look at the catalog in both themes, then at the page that uses the component. Check a narrow screen, the
keyboard focus, and long or right-to-left text. Then run these checks:

```sh
npm run lint:react
npm run typecheck
npx vitest run packages/design-system
npx vitest run e2e/catalog.test.ts e2e/design_system.test.ts
npm run site:build
```

The Jersey fonts have the SIL Open Font License. Keep the license files in
`packages/design-system/src/assets/` with the fonts.

## Next steps

- **[Accessibility review](testing.md#accessibility-review).** What to check beyond the tests.
- **[Architecture](architecture.md).** How the packages work together.
