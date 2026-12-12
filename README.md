# orfoz.js

A pixel-art spearfisher follows your cursor and a dusky grouper (*orfoz*) swims around the page. The grouper is wary: it hides next to images and cards, flees from fast movement, and only comes closer when the diver keeps still.

If you do hit it, the game stops. Instead of a score you get a short card explaining why the dusky grouper is protected in Turkish waters, and the diver stays unarmed for the rest of the visit. There is another ending, which needs no speargun at all.

One file with no dependencies and no asset files: every sprite is a small text grid in the source. About 24 KB minified, 12 KB gzipped.

## Install

```html
<script src="https://cdn.jsdelivr.net/gh/genceumut/orfoz-js@v0.1.2/orfoz.min.js" data-info-url="https://orfoz.co" defer></script>
```

That is the whole setup. The tag can go in `<head>` or at the end of `<body>`.

## How it plays

- **Move the mouse.** The diver follows, slower and softer than a desktop cat.
- **Breathe.** Breath lasts about 30 seconds underwater. The top 48 px of the window is the surface, marked by a wavy waterline that turns solid as the diver gets close or runs low on breath; there it refills in about 3 seconds. At zero the diver swims up on their own and ignores the cursor until their lungs are full.
- **Z fires the speargun.** The range is about 260 px and reloading takes 1.5 seconds. Every shot also costs breath.
- **The grouper:**
  - it wanders the page;
  - from time to time it tucks itself against a page element (an image, a card, a section), where it is faint and cannot be hit;
  - it bolts when the diver moves fast nearby;
  - it comes to look when the diver hangs still close to it.
- **A hit freezes the game and opens a card.** "Let it go" releases the grouper, and the diver swims unarmed until the tab is closed.
- **The photograph.** Stay within about 120 px of a curious grouper for 10 seconds without firing, and you photograph it instead. This happens once per visit.
- **✕ in the corner** hides the game and remembers that choice. A small grouper icon stays in the corner and brings the game back.

## Attributes

| Attribute | Values | Default |
| --- | --- | --- |
| `data-lang` | `tr`, `en`, `auto` | `auto`: Turkish when `navigator.language` starts with `tr`, otherwise English |
| `data-scale` | `1` to `6`: CSS pixels per art pixel | `2` |
| `data-info-url` | URL opened in a new tab by "Learn more" | none: the button is hidden |
| `data-z-index` | base z-index of the layers | `2147483000` |

## When it stays off

orfoz.js creates nothing at all when:

- the visitor prefers reduced motion (and it removes itself if that setting is switched on later);
- the device has no hover or only a coarse pointer, as on phones and tablets (there is no touch version in v0.1);
- the window is narrower than 768 px. It starts once the window is wide enough, and pauses whenever the window gets narrow again.

## API

```js
Orfoz.enable();   // show the game again after ✕ or disable(), and forget that choice
Orfoz.disable();  // same as ✕: hide the game, remember it, keep the small icon
Orfoz.destroy();  // remove every element, style and listener for this page view
Orfoz.version;    // "0.1.2"
```

## Events

orfoz.js tracks nothing and makes no network requests. Instead it dispatches DOM events on `window`, and the page can forward them to its own analytics. Each event carries `detail.lang`. The events are:

- `orfoz:fire`
- `orfoz:hit`
- `orfoz:release`
- `orfoz:learn_more`
- `orfoz:photo`
- `orfoz:disable`
- `orfoz:enable`

To forward them to Google Analytics:

```js
for (const name of ['fire', 'hit', 'release', 'learn_more', 'photo', 'disable', 'enable'])
  addEventListener('orfoz:' + name, (e) => gtag('event', 'orfoz_' + name, { lang: e.detail.lang }));
```

## Storage

| Key | Storage | Set when |
| --- | --- | --- |
| `orfoz:disabled` | localStorage | ✕ or `disable()` |
| `orfoz:unarmed` | sessionStorage | "Let it go" |
| `orfoz:photo` | sessionStorage | the photograph ending |

All storage access is guarded. When storage is blocked, the game still runs but remembers nothing.

## Keyboard and accessibility

- The game canvas ignores the pointer, so links and buttons under it keep working. Only the HUD (bottom right) and the card take clicks.
- Z is ignored in these cases, and the page's own shortcuts are never blocked:
  - while typing in an input, textarea, select or editable element;
  - with Ctrl, Cmd or Alt held;
  - on a held-down key.
- The card is a modal dialog: focus stays inside it, Esc means "Let it go", and focus goes back where it was afterwards.

## About the card

The Turkish text cites the fishing communiqués that ban catching the dusky grouper (*Epinephelus marginatus*):

- Commercial Fishing Communiqué 6/1, No. 2024/20, Art. 26
- Recreational Fishing Communiqué 6/2, No. 2024/21

Both are valid from 1 September 2024 to 31 August 2028. The card also gives the species' IUCN Red List status: Vulnerable globally, Endangered in Europe.

## Development

```bash
npm install
npm run build
python3 -m http.server 8000
```

- `npm run build` writes `orfoz.min.js` and fails if it reaches 25 000 bytes.
- With the server running, open http://localhost:8000/demo/ for the test page, or http://localhost:8000/demo/sprites.html for the sprite sheet.
- `orfoz.js` is the readable source. `orfoz.min.js` is built from it: debug code is dropped and internal property names are shortened.
- The demo page has a bench in the bottom-left corner: it switches the language, the build (source or min) and the debug overlay, and logs every `orfoz:*` event.
- In the source build, the `data-debug` attribute draws hitboxes and states on the canvas.

## License

MIT © 2026 Gence Umut Demirkaya
