<!-- SPDX-License-Identifier: GPL-3.0-or-later -->
<!-- Copyright © 2026 Morten Øien Eriksen -->
<!-- description: Choose a C64 READY. theme, switch between light and dark, or design and import your own colours and patterns. -->

# Themes

Part of the [User Guide](USER-GUIDE.md).

Choose from eight built-in themes or import your own. Themes change
the interface, monitor corners and documentation. The C64 picture and
Virtual Breadbin keep their colours. Fullscreen and **CRT OFF** keep
square corners.

The welcome screen starts in **Classic**. After you load your ROMs,
**Choose your look** lets you keep Classic or choose another theme.
Your browser remembers your choice.

Use **Previous** and **Next** to compare dark (left) and light (right).

<!-- gallery themes -->

**Phosphor**: An amber monitor with scanlines in dark mode, green-bar printer paper in light.

![Phosphor: amber on black in dark mode, black ink on white paper ruled in green over a green-bar page in light mode.](/guide/theme-phosphor.webp)

**Classic**: The C64's own blue, from the boot screen, over a large, subtle grid.

![Classic: deep VIC blue in dark mode, white Paper panels with blue text in light mode.](/guide/theme-classic.webp)

**GEOS**: Black on white over a dither, like the C64's own desktop.

![GEOS: white on black in dark mode, black on white in light mode.](/guide/theme-geos.webp)

**Breadbin**: The machine itself: brown keys in dark mode, the beige case in light, over a woven crosshatch.

![Breadbin: brown keyboard with cream text and orange accents in dark mode, the beige case outlined in key brown with red and blue accents in light mode.](/guide/theme-breadbin.webp)

**Out Run**: The sunset over the road: neon night in dark mode, a pink and orange sky in light, over a fine grid.

![Out Run: a magenta horizon glow over violet night with yellow and cyan accents in dark mode, a pink-to-orange sunset sky with lilac panels and magenta edges in light mode.](/guide/theme-outrun.webp)

**Commando**: Night road and muzzle flash in dark mode, khaki and olive drab in light, over dots.

![Commando: sand on dark brown with orange accents in dark mode, khaki outlined in olive drab with muzzle-flash orange accents in light mode.](/guide/theme-commando.webp)

**Art Deco**: Gold and jade: ivory type on peacock midnight in dark mode, navy ink on ivory paper in light, over rows of fans.

![Art Deco: ivory text on deep peacock blue with gilt borders, gold and jade accents in dark mode, navy ink on ivory paper ruled in gilt with gold and jade accents in light mode, rows of fans on the page in both.](/guide/theme-artdeco.webp)

**Lookout Point**: A pirate's lookout: the night watch under twinkling stars in dark mode, the sea by day in light, over rows of waves.

![Lookout Point: moonlit lavender text on a starry indigo sky with campfire-amber main buttons in dark mode, indigo ink on twilight lavender with solid indigo main buttons over rows of waves in light mode.](/guide/theme-lookout.webp)

<!-- /gallery -->

## Choose a theme

Open the visual picker with **THEME** in [Options ▸ Theme](GUIDE-OPTIONS.md#theme).
Each card shows the theme's pattern and its **LOAD ANY** button. Click anywhere
on the card or use the arrow keys to select it. **Dark** and **Light** preview
the cards only. **APPLY THEME** saves the theme and keeps your appearance
setting, including **System**. Choose **KEEP CURRENT** or press Escape to cancel.

Imported themes appear as extra cards with a diamond icon. A theme with only
one mode shows the same colours in both previews.

![Choose your look, with eight illustrated theme cards and Keep current and Apply theme buttons.](/guide/theme-picker.webp)

## Import and export

**IMPORT** saves a theme in this browser. **REMOVE** deletes it.
**EXPORT** saves the current colours to a file. Button colours that follow
other colours stay linked unless you set them explicitly.

## Theme file format

A theme file is JSON. Here is the start of one, with Classic's colours. The `…`
lines stand for the rest. A theme only needs the colours it changes. Each mode supports 156 colours. Export Classic to get a template to edit.

```jsonc
{
  "format": "c64ready-theme/2",
  "name": "My theme",
  "author": "optional",
  "modes": {
    "dark": {
      "crt-bg": "#070a1c",
      "ui-bg": "#0b0e24",
      "panel-bg": "#11142e",
      "border": "#2c2f63",
      "control-bg": "#1a1a30",
      "text": "#ccd0ec",
      "dim": "#8e8eb7",
      "accent": "#7471ec",
      "green": "#8fe985",
      "amber": "#e6dd6b",
      "red": "#d76b70",
      …
    },
    "light": {
      "crt-bg": "#e8e9f3",
      "ui-bg": "#f4f5fb",
      "panel-bg": "#ffffff",
      "border": "#cfd2e7",
      "control-bg": "#eef0f8",
      "text": "#23264d",
      "dim": "#53567d",
      "accent": "#4c49c0",
      "green": "#2a7337",
      "amber": "#7a5d00",
      "red": "#b8323b",
      …
    }
  },
  "look": {
    "dark": { "pattern": "stars", "size": "medium", "twinkle": true }
  }
}
```

- **Modes**: give `dark`, `light` or both. A theme with only one mode always
  shows that one, whatever the appearance setting.
- **Colours**: each key is one of the interface's colour names (an exported
  file lists them all), and each value a plain colour: `#rgb`, `#rrggbb`,
  `#rrggbbaa`, `rgb()` or `rgba()`. Any colour you leave out keeps its Classic
  value for that mode.
- **Buttons**: buttons have colours of their own. `button-bg` is the face,
  and the labels use `button-text`, `button-dim`, `button-accent`,
  `button-accent2`, `button-green`, `button-amber`, `button-red`. Left out,
  buttons use the theme's `control-bg`, `text`, `dim` and accent colours, like
  the fields.
- **Main buttons** such as **FETCH ROMS** use `primary-bg`, `primary-text`,
  `primary-dim`, `primary-accent`, `primary-accent2`, `primary-green`,
  `primary-amber`, `primary-red` and `primary-border`. These default to the
  button colours and the border.
- **Equipment panels** use `panel-title` for headings and `load-bg` and
  `load-ink` for the face and text of **LOAD ANY**. The picker shows the same
  colours. Use `load-secondary` for **LOAD LIB**, **LOAD STATE**, drive 8's
  **LOAD** and **BLANK**, and **EXPLORE**. These four colours follow `dim`,
  `primary-bg`, `primary-accent2` and `button-accent2` when omitted.
- **Stripes**: `accent-stripe` colours stripes laid over a fill, such as the
  Monitor's memory pages a captured screen was read from. Left out, it is the
  theme's `accent` at 30% opacity.
- **Keys**: key labels, and the keys you can press in Control Ports and
  **KEY MAP**, are neutral tints of the theme's `text` colour. `kbd-bg`,
  `kbd-border`, `kbd-hover` and `kbd-ink` have no effect, but a theme that sets
  them imports fine.
- **Page pattern**: the optional `look` names a pattern for each mode, drawn
  on the page behind the panels: `dither`, `bars`, `scanlines`, `grid`,
  `dots`, `fans`, `weave`, `stars`, `waves` or `none`, with a `size` of
  `small`, `medium` (the default) or `large`. It is drawn in `pattern-ink`,
  which has to be faint (an alpha of 0.15 or less, such as
  `rgba(0, 0, 0, 0.08)`) so the header text over it stays readable. Left out,
  the pattern uses the theme's `text` colour at 0.07. On a system set to ask
  for more contrast, the page stays plain. A file in the version 1 format
  (`c64ready-theme/1`) imports too, with no pattern.
- **Twinkle**: add `"twinkle": true` to a mode's look and its pattern
  twinkles. With `stars`, a few bright stars at a time flash and fade, each
  flash somewhere new. Other patterns flash a fainter copy of themselves the
  same way. Twinkle is drawn in the theme's `text` colour, brighter than the
  pattern ink, since it only shows for a moment. A system set to reduce motion
  keeps the pattern still, and so does the full-screen display.
- **Checks**: a file with an unknown name, a value that is not a colour, a
  pattern or size that is not on the list, a `twinkle` that is not `true` or
  `false`, an ink stronger than 0.15, or a missing `name` or `modes` is
  refused, and the message says which. Importing a file with the same name as
  an imported theme replaces it.
