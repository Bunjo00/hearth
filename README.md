# Hearth

*A calm, private home for your books.*

Hearth is a reading app that runs in your browser. Put your EPUBs, PDFs and text files on a shelf with covers, and read them with highlights, notes, voice memos, themes and gentle ambience. It needs no account and no cloud. It works offline, and your books never leave your device.

## Run it

You need [Node.js](https://nodejs.org) installed (any recent version). No `npm install` is needed because Hearth has no dependencies.

```bash
node server.js          # opens http://localhost:8080
node server.js --lan    # also lets phones/laptops on your Wi-Fi open it
```

You can also double-click **Start Hearth (Mac).command** or **Start Hearth (Windows).bat**.

If you have no Node, `python3 -m http.server 8080` in this folder works too.

> Opening `index.html` straight from disk (`file://`) won't work. Browsers block the PDF engine there, so use one of the commands above.

### Put it online with GitHub Pages (free)

1. Push this folder to a GitHub repository.
2. Go to **Settings → Pages**, then under **Source** choose *Deploy from a branch*, pick `main` and `/ (root)`, and save.
3. After a minute your site is live at `https://<you>.github.io/<repo>/`.

Everyone who opens the link gets their own private library stored in their own browser. Nobody can see anyone else's books. On a phone, use **Add to Home Screen** to install it like an app.

## What it does

**Library**
- Add EPUB, PDF, Kindle (MOBI/AZW3 without DRM), TXT, Markdown and HTML files.
- Import Kindle highlights and notes by adding a Kindle's `My Clippings.txt`. You can drag and drop them anywhere.
- Covers are taken from each book automatically. If a book has none, Hearth makes a quiet one. You can also upload your own cover.
- "Continue reading" card, filters (reading / not started / finished), sorting and search.
- **Notebook**: every highlight, note and voice memo across all books in one place, and you can search it.
- **Readers** (profiles): several people can share one device. Each gets their own shelf, notes and progress.
- Reading stats: minutes today, a daily goal, a streak and a 7-day chart.

**Reading**
- Pages or continuous scroll. Two-page spread on wide screens, like an open book.
- Page turns: **Book** (the paper bends and curls as it turns over, shows the next page on its back and casts a moving shadow), **Slide**, or **Instant**, with an optional soft paper sound.
- **Grab a page**: drag it with your finger, or with the mouse from the page edge. Let go halfway and it finishes turning, or let go early and it falls back.
- One-tap **one page / two pages** button in the top bar, plus stacked paper edges that show how far through the book you are.
- 8 themes (Paper, Sepia, Sage, Rose, Dusk, Forest, Ocean, Midnight) plus Auto, which follows your device.
- **Dark pages**: white PDF and scanned pages are turned dark with light text, keeping colours natural. EPUB text always follows the theme, and white-background images can be flipped too. Can be set per book.
- Fonts, text size, line spacing, margins, justification and hyphenation.
- **Zoom**: for PDFs use fit page, fit width, `+`/`−` or Ctrl+scroll. In other books those keys change text size, and you can click any image to zoom it.
- Warmth (night light) and dim sliders.
- Remembers your exact place down to the sentence, plus the **furthest point** you reached ("Jump to furthest").
- Time left in the chapter and in the book, based on your reading speed.
- Table of contents, bookmarks (`B`), full-text search (Ctrl+F) and a position slider.
- **Read aloud**: the most natural voice on your device is picked automatically (✨ Natural voices are listed first). It highlights the current sentence and turns pages for you. Pausing, or changing the voice or speed, carries on from the same sentence, and two voices never talk at once.

**Your thoughts**
- Highlights in 5 colours, with notes.
- **Voice notes**: record yourself on a highlight or anywhere in the book.
- **Snippets**: turn a quote into a share-ready image card.
- Export a book's notes as Markdown.

**Ratings & reviews**
- 1–5 stars with half stars, favourites, and a written review for every book.
- A **Reviews** page with your average rating, a star breakdown, and finished books still waiting for a rating.
- Hearth asks "How was it?" when you finish a book. Any review can be shared as an image card.
- You can filter the shelf by favourites or rated books, and sort it by your rating.

**Ambience**
- **✨ Auto ambience**: Hearth reads the words on each page, picking up the weather (rain, storms, snow, the sea…), places (caves, cafés, libraries) and feelings (spooky, cheerful, sad, tense, romantic, magical, battle), and fades in matching sounds and scenes as the story moves.
- 18 soundscapes made live in the browser, no audio files:
  - **Nature**: rain, thunderstorm, howling wind, fireplace, ocean, forest birds, summer night, dripping cave.
  - **Moods**: cheerful music box, melancholy piano, eerie drones and creaks, suspense heartbeat, romance, magic bells, adventure drums.
  - **Places**: busy café, quiet library clock, brown noise.
- Scenes drifting over (or behind) the page: rain, snow, fireflies, sunlit dust, falling leaves, fog, sparkles, petals and rising embers.

**Safety of your data**
- Everything is stored in the browser's IndexedDB on your device.
- Settings → **Back up everything** saves books, covers, notes and recordings in one `.zip`. Drop that zip onto Hearth on any device to restore it.
- A single book can be shared *with your notes* as a `.hearth.zip`.

## Accounts & shared spaces (optional)

Hearth works fully without an account. Signing in (the **Sign in** button in the library) adds:
- **Sync**: your books, covers, reading places, highlights, notes, voice notes, ratings and reviews follow you to every device. Books over 50 MB stay on the device they were added on, but their notes and progress still sync.
- **Spaces**: private groups (for example “Us”). Invite someone by email. Once they sign in with that email and accept, you both see the books you add to the space, each other's progress, stars and reviews, and the notes and highlights of anyone who switches on *Share my notes on this book*.

Accounts and spaces run on a Supabase project (`hearth`). Every table is protected by row-level security: people only ever see their own data, plus what's in spaces they have accepted. The publishable key in `js/config.js` is safe to be public. Emails are only used to sign in, confirm the account, reset a password, and match invites. Once an invite is accepted, the email is erased from it, so space members only ever see each other's names. A pending invite's email is visible only to the person who sent it, the space owner, and the person invited.

## Keyboard

| Key | Action |
| --- | --- |
| `→` / `←`, Space | Turn page |
| `B` | Bookmark |
| `F` | Full screen |
| `+` / `−` | Zoom / text size |
| Ctrl+F | Search in book |
| Esc | Close / back to library |

## Project layout

```
index.html          app shell
css/app.css         all styles and themes
js/app.js           startup and routing
js/library.js       shelf, notebook, details, profiles, settings
js/reader.js        reading screen, highlights, notes, read-aloud
js/flow.js          EPUB/text pagination engine
js/pdfview.js       PDF engine (pdf.js)
js/turn.js          page-turn effects
js/ambient.js       soundscapes and scenes
js/formats.js       importing EPUB / PDF / TXT / MD
js/state.js, db.js  settings, profiles, storage
lib/                pdf.js and JSZip, bundled so it works offline
server.js           tiny local server (no dependencies)
```

Uses [pdf.js](https://mozilla.github.io/pdf.js/) (Apache-2.0) and [JSZip](https://stuk.github.io/jszip/) (MIT).
