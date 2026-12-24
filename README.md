# Slop Sans Everywhere

A Chrome and Firefox extension that shows every web page in [Slop Sans](https://github.com/context-dot-dev/slopsans), a font that puts a red squiggle under AI clichés, in English and Russian.

![The same two notes with the extension off and on. With it on, "In today's fast-paced world", "game changer" and "It's not just a tool, it's" get red squiggles. The plainly written note gets none.](docs/before-after.png)

It works on ordinary web pages, in text boxes as you type, and in Google Docs and Sheets. You can [turn it on and off](#turn-it-on-and-off) from the browser's toolbar, everywhere or for one site.

## Install

These steps are for Chrome. For Firefox, see [Firefox](#firefox) below.

It isn't in the Chrome Web Store, so you add it by hand. You need Chrome 119 or newer on a computer.

1. **[Download slop-sans-extension.zip](https://github.com/NousResearch/slop-sans-extension/releases/latest/download/slop-sans-extension.zip)** and unzip it. Put the `slop-sans-extension` folder somewhere permanent, because Chrome runs the extension from there.
2. Type `chrome://extensions` in the address bar and press Enter.
3. Turn on **Developer mode** in the top right corner.
4. Click **Load unpacked** and choose the `slop-sans-extension` folder, the one with `manifest.json` inside.
5. Reload any tabs you already had open.

**Check that it works:** open Wikipedia's [Signs of AI writing](https://en.wikipedia.org/wiki/Wikipedia:Signs_of_AI_writing). The text should change font, and phrases like "I hope this helps" should have a red squiggle:

![Wikipedia's list of chatbot phrases, with red squiggles under "I hope this helps", "Certainly!" and others](docs/wikipedia.png)

### Firefox

You need Firefox 153 or newer on a computer. Firefox only keeps add-ons that Mozilla has signed, and this one isn't signed yet, so it goes away when you quit Firefox and you have to load it again.

1. Download and unzip the same [slop-sans-extension.zip](https://github.com/NousResearch/slop-sans-extension/releases/latest/download/slop-sans-extension.zip).
2. Type `about:debugging#/runtime/this-firefox` in the address bar and press Enter.
3. Click **Load Temporary Add-on** and choose `manifest.json` inside the `slop-sans-extension` folder.
4. Reload any tabs you already had open.

### Update

Download the new zip, replace the old folder with the new one, and click the reload arrow on the extension's card in `chrome://extensions`.

### Uninstall

Click **Remove** on the extension's card, then delete the folder.

## Turn it on and off

Click the puzzle piece in the toolbar, then **Slop Sans Everywhere**:

<img src="docs/popup.png" width="282" alt="The extension's popup, with two checkboxes: Use Slop Sans, and On en.wikipedia.org">

- **Use Slop Sans** turns it on or off everywhere.
- **On [this site]** turns it on or off for the site you're on.

Pages change right away, with no reload. The exception is Google Docs and Sheets: the tab you're on reloads itself, and any others you have open need a manual reload.

**Tip:** click the pin next to **Slop Sans Everywhere** in the puzzle piece menu to keep its button in the toolbar.

## If something looks wrong

| What you see | What to do |
| --- | --- |
| "Manifest file is missing or unreadable" | You picked the wrong folder. Choose the one that has `manifest.json` directly inside. |
| Nothing changed on a page | Reload the tab. Chrome doesn't let extensions run on its own pages or the Chrome Web Store. |
| The font changed but there are no squiggles | The page may have no phrases from the font's list. Try the Wikipedia page above. |
| Nothing changes on a file saved on your computer | Open the extension's **Details** and turn on **Allow access to file URLs**. |
| A site looks broken | [Turn the extension off for that site](#turn-it-on-and-off), and please open an issue with the address. |

## What to expect

- **A squiggle doesn't prove AI wrote something.** The font matches a list of stock phrases, and people use those too.
- **Russian works too.** This extension adds its own list of about 3,500 Russian phrases and word forms, such as «важно отметить» and «играет ключевую роль». The list is in [`tools/phrases-ru.txt`](tools/phrases-ru.txt).
- **Some phrases are missed or only partly marked,** for example when one wraps onto the next line.
- **Google Docs breaks lines and pages in different places** on your screen. The document and what other people see don't change.
- **Chrome's spellcheck squiggle is also red,** so the two can look alike while you type.
- **Very long pages load slower.** A 16,500-word page took 1 to 2 seconds longer in our test.
- **Maths, code editors and terminals keep their own fonts.** The extension also skips common icon classes, inline icon fonts and selectors from readable stylesheets. Custom icons may appear as text when Chrome hides a stylesheet's rules or a site adds rules through JavaScript.
- **Desktop apps aren't affected.** The extension only works inside the browser, so not in desktop Word or the Discord app.

Tested in Chromium on Linux with Google Docs, Google Sheets, X, Wikipedia, GitHub and YouTube. Discord chat and Word Online haven't been tested yet. In Firefox, only Google Docs (on macOS) and small test pages (on macOS and Linux) have been checked.

## Privacy

Your browser will say the extension can read and change your data on all websites. It needs that to change the font on every page. It has no server, makes no network requests and collects nothing. It saves only your on/off choices, in your browser.

## How it works

| File | Job |
| --- | --- |
| `font.css` | Registers the four font faces. |
| `content.js` | Applies the font in pages and web components, handles on/off and excludes icon selectors. |
| `shadow-main.js` | Tells `content.js` when a page creates a new web component. |
| `docs-main.js` | Google Docs and Sheets draw text on a canvas, so this swaps the font inside their drawing calls. |
| `tools/make_styles.py` | Builds the files in `fonts/`. |
| `tools/russian.py` | Adds underlined Cyrillic letters and the Russian rules during that build. |
| `tools/phrases-ru.txt` | The Russian phrases. Edit this and rebuild the fonts to change them. |

Slop Sans only comes in Regular. The bold and italic files here combine letter shapes from Inter 4.1 with Slop Sans's phrase rules. The Regular is rebuilt too, without the passage-scoring data, and matches phrases across non-breaking spaces.

## Credits and licences

- [Slop Sans](https://github.com/context-dot-dev/slopsans) is by [Context.dev](https://www.context.dev), built with [DualDet-v3-9B](https://huggingface.co/ecogpt/dualdet-v3-9b) by [EcoGPT](https://ecogpt.com). This extension is a separate project.
- Letter shapes come from [Inter](https://github.com/rsms/inter).
- The extension's code is under the [MIT licence](LICENSE). The font files keep their own licences: the [SIL Open Font License](fonts/OFL.txt), the [EcoGPT attribution licence](fonts/EcoGPT-LICENSE.txt) and [third-party notices](fonts/ThirdPartyNotices.txt).
