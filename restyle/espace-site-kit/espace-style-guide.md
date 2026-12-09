# Espace: Style Guide for thecomicopera.github.io

Version 1 · December 2026

This guide moves the site from dark neon cyberpunk to Space Age couture. It draws on three sources: Pierre Cardin's 1964 Cosmocorps collection, his 1971–73 Espace line, and Paco Rabanne's 1966 disc dresses. The aim is a site that feels like a well-made object: sculpted, warm, geometric, and a little strange. It should never read as a costume.

Companion files: `moodboard_collage.png` (the mood board), `specimen.png` (the style sheet), and `mockup.html` / `mockup.png` (a working homepage in this style, with your real content).

---

## 1. The idea in one paragraph

Cosmocorps was clothing for a future population, not for the court. It used vinyl, metal, op-art cutouts, unisex tunics and jumpsuits, and big asymmetric zippers ([Fashion History](https://fashionhistory.blog/designers/pierre-cardin), [Encyclopedia.com](https://www.encyclopedia.com/people/literature-and-arts/fashion-biographies/pierre-cardin), [Fashionista](https://fashionista.com/2021/01/retro-futurism-definition-fashion-designers)). Espace turned that language into objects: unisex watches in brushed steel and acrylic, shaped like capsules, visors, and portholes, with amber and smoked lucite against steel ([Japonista](https://japonista.com/blogs/news/pierre-cardin-watches-espace-jaeger-france-japan-guide), [Chrono24](https://www.chrono24.com/pierrecardin/pc113--id49331100.htm)). Rabanne built dresses from small identical discs joined by metal rings, with no fabric or sewing ([Wikipedia: Disc dress](https://en.wikipedia.org/wiki/Disc_dress)). Your site already has the right ethic: single files, no build step, nothing hidden. This aesthetic gives that ethic a look. **Each piece is a small, self-contained machine, made from one repeated part.**

### Three rules that come from the sources

1. **Use one module and repeat it.** Rabanne's disc and Cardin's circle work as building blocks. Build the page from a few shapes (circle, capsule, rounded rectangle) and repeat them.
2. **Keep it unisex and uniform.** Cosmocorps dressed men and women alike ([V Magazine](https://vmagazine.com/article/heroes-pierre-cardin/)). Keep components the same across all project types: same card, same badge, same button. Let color carry the meaning.
3. **Make it warm, not chrome.** This continues the "Bakelite Futurism" direction from your outfit image: ivory vinyl, amber acrylic, oxblood patent, and olive wool. Steel is the trim, not the main surface.

---

## 2. Palette

| Token | Name | Hex | Role |
|---|---|---|---|
| `--vinyl` | Vinyl White | `#F3EFE6` | Page background |
| `--cream` | Cosmocorps Cream | `#E7E0D2` | Cards, chips, secondary surfaces |
| `--ink` | Space Black | `#141312` | Text, feature cards, footer |
| `--lucite` | Smoked Lucite | `#3B3632` | Body copy, dark-mode surfaces |
| `--steel` | Brushed Steel | `#A9ADB1` | Rules, porthole rims, zipper |
| `--steel-lt` | Light Steel | `#D4D6D8` | Disc fills, footer text |
| `--amber` | Espace Amber | `#E0771C` | Primary action, "live" state |
| `--oxblood` | Oxblood Patent | `#6E1A1F` | Your name, links, emphasis |
| `--olive` | Olive Wool | `#5E6233` | Tool badges, secondary tags |
| `--cobalt` | Cardin Cobalt | `#1F3FA8` | Keyboard focus ring only |

### Proportions

Use about 70% vinyl and cream, 20% ink and lucite, and 10% accent. Amber is the one loud color. Use it only for things you can play or press.

### Contrast rules (checked against WCAG)

- Ink on amber: 6.0:1. This is fine for button labels and badges.
- **Amber on vinyl: 2.7:1. Never use amber for text on the light background.** Use it as a fill, with ink text on top.
- Oxblood on vinyl is 10.0:1, and cobalt on vinyl is 7.8:1. Both work for links and focus rings.
- Lucite on cream is 9.1:1, so body copy inside cards is fine.
- Amber on ink is 6.0:1, so amber links work in the footer and in dark mode.

### Dark mode: "Smoked Acrylic"

Keep a dark theme with `prefers-color-scheme: dark`, so the site's history isn't lost. Change only the tokens:

```css
@media (prefers-color-scheme: dark) {
	:root {
		--vinyl: #171514;
		--cream: #24201D;
		--ink: #EDE7DB;
		--lucite: #C9C1B4;
		--amber: #F08A2C;
		--oxblood: #D9646B;
	}
}
```

---

## 3. Typography

| Role | Face | Settings | Use |
|---|---|---|---|
| Display | Syncopate 700 | Uppercase, tracking +0.04em (large) to +0.3em (small labels) | Wordmark, your name, section labels, feature-card titles |
| Headline | Jost 500 | 24–30px, normal case | Card titles |
| Body | Jost 400 | 17px / 1.6, max 46–60ch | Paragraphs |
| Meta | IBM Plex Mono 500 | 10–13px, uppercase, tracking +0.1–0.2em | Badges, tech stack, buttons, nav |

Why these: Syncopate's wide caps echo the case lettering on Espace watches and Cardin's own wordmark. Jost is an open-source face in the Futura family, a geometric sans from the same period. Plex Mono is a quiet nod to your IBM i work.

**Keep the zero-network promise.** Your footer says "no network requests," so don't link to Google Fonts. Put the font files in the repo (`/fonts/`) and load them with `@font-face`. Syncopate uses the Apache 2.0 license, and Jost and Plex Mono use SIL OFL, so redistributing them is fine. Convert the files to `.woff2` to make them smaller. The fallback stacks are `Eurostile, Arial Black` for display and `Futura, Century Gothic` for body.

Only display text and meta text are uppercase. Never set paragraphs in Syncopate.

---

## 4. Layout

- **Width:** max 1120px, with 40px side padding.
- **Hero:** a 1.35 : 1 split, with name and lead on the left and the Espace dial emblem on the right.
- **Off-center axis:** a "zipper" (a dashed steel vertical rule) runs down the page at 62% width. This is the asymmetric zipper from Cosmocorps. It sits behind content and never crosses text.
- **Works grid:** three columns. The top project (Neon Relay, or your newest work) gets a 2-column feature card in ink with a porthole preview. Everything else uses the standard cream card.
- **Rhythm:** large vertical gaps (56–70px) between sections. Space Age layouts breathe; don't fill every gap.

---

## 5. Signature motifs

Use each motif with purpose. If one isn't doing a job, leave it out.

| Motif | Source | Job on the site |
|---|---|---|
| **Espace dial** | The offset amber-acrylic disc on Cardin's Espace PC113 watch ([Chrono24](https://www.chrono24.com/pierrecardin/pc113--id49331100.htm)) | Hero emblem and favicon. It replaces the current A-frame logo. |
| **Porthole** | Espace capsule and porthole cases, and Futuro-style windows | Round frames for project screenshots and previews |
| **Cutout** | Op-art cutouts on Cosmocorps tunics ([Encyclopedia.com](https://www.encyclopedia.com/people/literature-and-arts/fashion-biographies/pierre-cardin)) | A circle punched from the top-right corner of each card |
| **Disc mail** | Rabanne's ring-linked discs ([Philadelphia Museum of Art](https://www.philamuseum.org/objects/150783)) | Section divider and footer edge |
| **Pendulum** | Cardin's circle at the end of a long strip on belts and sleeves | Active nav indicator |
| **Zipper** | Cosmocorps asymmetric zippers | Off-center vertical page rule |

### CSS for each motif

```css
/* Cutout: circle punched from the card corner */
.card {
	border-radius: 28px;
	mask: radial-gradient(circle at calc(100% - 40px) 40px, transparent 17px, #000 17.5px);
}

/* Disc mail: linked discs as a divider */
.discmail {
	height: 34px;
	background:
		radial-gradient(circle at 17px 17px, var(--steel-lt) 0 11px, var(--steel) 11.5px 12.5px, transparent 13px) 0 0 / 34px 34px,
		radial-gradient(circle at 17px 17px, transparent 0 3px, var(--lucite) 3.5px 4.5px, transparent 5px) 17px 0 / 34px 34px;
}

/* Zipper: dashed steel rule, off-center */
.zipper {
	position: absolute; top: 0; bottom: 0; left: 62%; width: 10px;
	background: repeating-linear-gradient(180deg, var(--steel) 0 3px, transparent 3px 9px);
	opacity: .55; pointer-events: none;
}

/* Pendulum: a strip and a circle under the active nav link */
.nav a.on::after { content: ""; position: absolute; left: 50%; top: 22px; width: 2px; height: 18px; background: var(--ink); translate: -50% 0; }
.nav a.on::before { content: ""; position: absolute; left: 50%; top: 40px; width: 10px; height: 10px; border-radius: 50%; background: var(--amber); translate: -50% 0; }

/* Porthole frame */
.port { border-radius: 50%; overflow: hidden; box-shadow: 0 0 0 10px var(--lucite), 0 0 0 12px var(--steel); }
```

---

## 6. Components

**Cards.** These use a cream fill, a 28px radius, the corner cutout, and no border. The feature card is ink, with a capsule left edge (`border-radius: 140px 28px 28px 140px`) and a porthole preview.

**Badges.** These are full pills in mono uppercase. Color carries the meaning, so the shape never changes:

- Amber: playable or live
- Ink: game
- Olive: tool
- Oxblood: writing or essay, if you add a writing section

**Buttons.** These are pills in mono uppercase. The primary button is an amber fill with ink text. The secondary button is a 1.5px ink outline. Hover darkens amber to `#C9650F`. Focus always shows a 3px cobalt ring with a 3px offset.

**Chips (tech stack).** A cream pill with a small ink disc in front, like a single Rabanne disc.

**Nav.** Use a Syncopate wordmark on the left and mono links on the right. The active link gets the pendulum. Adding WRITING and ABOUT gives your essays (such as The Memory Leak) a place to live.

---

## 7. Imagery

- Frame every project screenshot in a porthole or a capsule. Never use a plain rectangle.
- For projects without screenshots, draw a simple SVG glyph in the palette inside the porthole. The Neon Relay circuit in the mockup is an example.
- Photos should look like editorial studio shots: soft, even light, warm ivory or grey backdrop, slight grain.
- Reference images like the mood board are for inspiration only. Don't put AI fashion photos on the live site unless they're clearly presented as art.

---

## 8. Motion

Motion should feel mechanical and smooth, like a watch, not glowing like neon.

- Card hover: lift 3px and rotate the corner cutout a little (shift the mask position 2px), 160ms ease-out.
- Dial emblem: the minute hand turns once per real hour, set from local time. It's a small working clock in the spirit of Espace and costs nothing.
- Disc-mail divider: on scroll into view, discs fade in left to right in a 40ms stagger, once only.
- Respect `prefers-reduced-motion`: turn off everything except color changes.
- No glows, scanlines, or `text-shadow` blooms. Those belong to the old theme.

---

## 9. Do and don't

| Do | Don't |
|---|---|
| Repeat a small set of shapes | Mix in hexagons, triangles, and diagonal slashes |
| Use amber for anything you can play or press | Use amber as decoration or for body text |
| Use warm ivory backgrounds | Use pure `#FFFFFF` or blue-black |
| Use steel for rims and rules | Use chrome gradients across large areas |
| Self-host fonts | Link to Google Fonts or a CDN |
| Use one bold display line per section | Set paragraphs in Syncopate |

---

## 10. Migration checklist

1. Replace the `:root` tokens (cyan, pink, purple) with the palette in section 2. Move the old neon values into an archived `/legacy.css` if you want them back later.
2. Add `/fonts/` with Syncopate, Jost, and Plex Mono as `.woff2`, plus the `@font-face` rules.
3. Remove the grid-line `background-image` and every `text-shadow` glow.
4. Swap the A-frame SVG emblem for the Espace dial. Export a 32px version as the favicon.
5. Rebuild `.card`, `.badge`, `.chip`, and `.links a` with the component specs in section 6. Your existing class names can stay. Only the CSS changes.
6. Promote one project to `.card.feature` with a porthole preview.
7. Add the disc-mail divider under the hero and at the top of the footer.
8. Add the zipper rule and the pendulum nav indicator.
9. Add the dark-mode token override and the reduced-motion rules.
10. Check every text and background pair against the contrast rules in section 2.

`mockup.html` is a working starting point for steps 1–8. It uses your current content and runs in a single file with local fonts.
