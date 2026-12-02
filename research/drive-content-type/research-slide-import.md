# Importing slides from Google Slides, PowerPoint, and Keynote

Research for the session editor at `/plan/`, December 2, 2026. Question: what
would it take to bring a deck from Google Slides (in the person's Drive) or
from a file on their computer (.pptx, .key) into Human Shaped slides, at $0,
in the browser, with only `drive.file` and `drive.install`?

Marks used below: **[doc]** is confirmed by a primary source quoted or linked
here; **[repo]** is read from this repository's code; **[measured]** was
checked on this machine today; **[inference]** is reasoning that still needs a
test before anything ships.

## Short answer

1. **PowerPoint is the hub format.** A .pptx is a zip of XML that a browser can
   read with no server and almost no library: native `DecompressionStream`
   plus `DOMParser`. Titles, points, bullet levels, speaker notes, and the
   pictures themselves are all in the file.
2. **Google Slides comes through the same door.** Once the person picks the
   presentation in Google Picker, `drive.file` is enough to call Drive
   `files.export` to .pptx (10 MB cap) and also the Slides API's
   `presentations.get` and `getThumbnail`. Exporting to .pptx means one
   parser serves both sources.
3. **Keynote is not worth parsing.** Its format is private, versioned
   protobuf; the practical path is File > Export To > PowerPoint (editable) or
   PDF (pictures), both in Keynote itself.
4. **PDF to picture slides is the fallback for anything.** pdf.js already
   runs on this site (the board), and a picture slide is already a slide kind.
5. **Overflow is handled by rules, never by rewriting.** Words stay the
   author's own; the import moves lines, never edits them, and shows every
   slide that needs a person's eye.

---

## 1. Our slide format, precisely

Sources: `SESSION-DESIGN.md` ("The slide studio"), `assets/slides-lib.js`,
`assets/slide-model.js`, `assets/slide-studio.js`, `assets/kinetic-kit.js`,
`assets/my-drive.js`. All **[repo]**.

**Where a deck lives.** A session file holds parts; a slides part is
`{ kind: 'talk', title, slides: "<deck text>" }` (`MyDrive.session`,
`talkOf`). The deck is Tiny Little Office's markdown dialect. `SlidesLib.deck()`
adds the front matter `theme: humanshaped` / `qr: no` only at draw time, so
the stored text has none.

**Slides.** A line of exactly `---` outside a code fence starts a new slide
(`split`). Empty slides are dropped.

**Headline.** The first `# ` or `## ` line (both draw the same). It may carry:
- an icon before the words: `## :lightbulb: One idea` (kebab-case name);
- marks in braces at the end: `{.title}` (Title layout), `{.two}` (Two
  columns), `{.icon}` (Big icon), `{.build}` (reveal lines one at a time).
  No mark means the Words layout. These are the four tiles in
  `SlideModel.LAYOUTS`; Kinetic is a fifth tile that swaps in a fence.

**Points and lines.** `- ` or `* ` lines are points. Any other plain line is
drawn as a line of text (the Title layout uses one as the line under the
title). The point pattern allows leading spaces, but whether the deck kit
draws indented points as sub-levels was not verified (the bundle needs a
DOM to run); treat nesting as unsupported on plain slides. Inline `**bold**`,
`_italic_`, `` `code` ``, and `[links](...)` are written as markdown;
`___` stays a fill-in blank.

**Two columns.** `{.two}` on the headline and a line holding only `|`; what
comes before it is the left column, after it the right.

**Spoken words.** Every line beginning `>` is a speaker note, shown only to
leaders (`noteOf`, `notes`). `setNote` writes them at the end of the slide,
one `> ` line per line.

**Pictures.** `![words read out](https://...)` or `![words](pic:name.webp)`.
One per slide (`SlideModel.picture` takes the first). A slide whose only
non-note line is a picture is a *picture slide* and fills the stage
(`SlidesLib.pictureOf`); under a headline the picture sits beneath it; with
other words the slide becomes two columns with the picture on the right
(DECISIONS.md, "Pictures on slides..."). In a Drive session, a picture is
uploaded by `MyDrive.picture(token, blob, name)`: it goes into the "Human
Shaped sessions" folder, is made readable by anyone with the link, and the
slide stores `https://drive.google.com/thumbnail?id=<id>&sz=w2000`.
`MyDrive.picture` does no resizing; the studio hands it the chosen file as is.

**Blocks (fences).** `` ```sheet `` (table, or chart with `chart: bar` in its
head), `` ```diagram `` (outline as a mind map and so on), `` ```github ``,
and `` ```kinetic `` (legacy `motion`). A kinetic fence has a head
(`kind:` one of 24 keys, optional `labels: A | B`) and at most **8** points
(`KINETIC_MOST`); relating kinds write a point as `left | right`; `cause`
reads two-space indents as depth; a point may carry one picture.

**What a slide can hold:** one headline, a handful of lines or points, one
optional column split, one picture, one block, spoken words, an icon, and
one of the layouts. **What it cannot hold:** free-positioned text boxes,
more than one picture, fonts, colors or backgrounds (the stage always draws
in its own dark colors, rule 11), animations other than build and kinetic,
video or audio, charts other than `sheet` charts, and SmartArt.

**A fit check already exists.** The deck kit's `lint()` reports, for
example, "the words are set at their smallest size, Npx, to fit", and the
studio already lists the first three findings under the slide
(`slide-studio.js` line 122). The importer can use the same check to flag
slides.

---

## 2. Google Slides with `drive.file`

### What the scope allows

- `drive.file` is "Recommended Non-sensitive" and means "See, edit, create,
  and delete only the specific Google Drive files you use with this app";
  `presentations` and `presentations.readonly` are **Sensitive**
  ([Slides API scopes](https://developers.google.com/workspace/slides/api/scopes)) **[doc]**.
- `drive.file` covers files "that you open with an app or that the user
  shares with an app while using the Google Picker API or the app's file
  picker" ([Drive auth](https://developers.google.com/workspace/drive/api/guides/about-auth)) **[doc]**.
  `MyDrive.pick` already builds a Picker with `setAppId`, which is what ties
  the pick to our app **[repo]**. Picker has a `ViewId.PRESENTATIONS` view
  ("Google Drive Presentations"), and `DocsView.setMimeTypes` can show
  Slides, .pptx, and PDF together
  ([ViewId](https://developers.google.com/workspace/drive/picker/reference/picker.viewid)) **[doc]**.

### (a) Slides API `presentations.get`

Accepts any one of `drive`, **`drive.file`**, `drive.readonly`,
`presentations`, `presentations.readonly`
([presentations.get](https://developers.google.com/workspace/slides/api/reference/rest/v1/presentations/get)) **[doc]**.
It returns structure, not a file: each page element's `placeholder.type`
(`TITLE`, `CENTERED_TITLE`, `SUBTITLE`, `BODY`, and others,
[Placeholder](https://developers.google.com/workspace/slides/api/reference/rest/v1/presentations.pages/other)),
paragraphs whose `bullet.nestingLevel` is "the nesting level of this
paragraph in the list"
([text](https://developers.google.com/workspace/slides/api/reference/rest/v1/presentations.pages/text)),
and speaker notes: find the slide's notes page, read
`notesProperties.speakerNotesObjectId`, and take that shape's text; no such
shape means no notes
([speaker notes guide](https://developers.google.com/workspace/slides/api/guides/notes)) **[doc]**.
The Slides API must be enabled on the Cloud project (no charge: "All use of
the Google Slides API is available at no additional cost",
[limits](https://developers.google.com/workspace/slides/api/limits)) **[doc]**.

### (b) Drive `files.export`

Accepts `drive`, **`drive.file`**, `drive.meet.readonly`, `drive.readonly`;
"the exported content is limited to 10 MB"
([files.export](https://developers.google.com/workspace/drive/api/reference/rest/v3/files/export)) **[doc]**.
Presentations export to .pptx
(`application/vnd.openxmlformats-officedocument.presentationml.presentation`),
ODP, PDF, and `text/plain`; image formats are listed only for Drawings
([export formats](https://developers.google.com/workspace/drive/api/guides/ref-export-formats)) **[doc]**.
That the .pptx export carries speaker notes and embedded media is
**[inference]** (it is how Google's own Download as PowerPoint behaves) and
is the first thing to test. `text/plain` would lose which line is a title and
which a point, and probably the notes **[inference]**.

### (c) Notes, thumbnails, images

- Notes: from `presentations.get` (above) or inside the exported .pptx.
- Thumbnails: `presentations.pages.getThumbnail` accepts the same five
  scopes including `drive.file`; sizes SMALL 200px, MEDIUM 800px, LARGE
  1600px wide; the `contentUrl` "has a default lifetime of 30 minutes"; it
  "counts as an expensive read request"
  ([getThumbnail](https://developers.google.com/workspace/slides/api/reference/rest/v1/presentations.pages/getThumbnail)) **[doc]**.
  Quota: 60 thumbnails per minute per user, 300 per minute per project
  ([limits](https://developers.google.com/workspace/slides/api/limits)) **[doc]**.
- Embedded images: `Image.contentUrl` is "An URL to an image with a default
  lifetime of 30 minutes. This URL is tagged with the account of the
  requester. Anyone with the URL effectively accesses the image as the
  original requester"
  ([images](https://developers.google.com/workspace/slides/api/reference/rest/v1/presentations.pages/images)) **[doc]**.
  Whether a page on humanshaped.org can `fetch()` those bytes (CORS) so it
  can copy them into Drive is **unknown**; it needs a test.

### Which path, narrowest scope

Both paths need only `drive.file`. **Recommended: Picker, then
`files.export` to .pptx, then the same parser as a .pptx from the computer.**
It gives titles, body text, bullet levels, notes, and the image bytes in one
request, with no Slides API and no CORS question. **Fallback for decks over
10 MB:** `presentations.get` for the text and notes (no size cap), and either
no pictures or `getThumbnail` per slide as picture slides, subject to the
CORS test.

---

## 3. PowerPoint (.pptx) in the browser

### Structure

All **[doc]** from Microsoft's
[Structure of a PresentationML document](https://learn.microsoft.com/en-us/office/open-xml/presentation/structure-of-a-presentationml-document)
(which quotes ISO/IEC 29500) unless marked.

- `ppt/presentation.xml` has `<p:sldIdLst>`; each `<p:sldId r:id="rIdN">`
  points through `ppt/_rels/presentation.xml.rels` to a slide part. The list
  order is the deck order ("Each slide is associated to the presentation by
  means of a slide ID and a relationship ID").
- Each slide is its own part, `ppt/slides/slideN.xml`, root `<p:sld>`, shapes
  in `<p:cSld><p:spTree>`. Its `_rels/slideN.xml.rels` points at its layout,
  its notes slide ("A package shall contain one Notes Slide part for each
  slide that contains notes... the target of an implicit relationship from
  the Slide part"), and images (`../media/imageN.png`).
- A shape that fills a layout slot has `<p:nvPr><p:ph type="..." idx="..."/>`.
  Types: `title`, `body`, `ctrTitle`, `subTitle`, `dt`, `sldNum`, `ftr`,
  `hdr`, `obj`, `chart`, `tbl`, `clipArt`, `dgm`, `media`, `sldImg`, `pic`
  ([PlaceholderValues](https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.presentation.placeholdervalues)).
- Text: `<p:txBody>` holds `<a:p>` paragraphs of `<a:r><a:t>` runs. A
  paragraph's `<a:pPr>` has `lvl` (Level) and bullet children such as
  `buNone` (No Bullet), `buChar`, `buAutoNum`
  ([a:pPr](https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.drawing.paragraphproperties)).
  `lvl` runs 0 to 8 per ECMA-376 (from the standard's schema; not
  re-fetched today).
- Notes slide: the notes text is in the `body` placeholder (Microsoft's
  example uses `PlaceholderValues.Body`); the same part also has the
  `sldImg` slide picture and usually `sldNum`
  ([Working with notes slides](https://learn.microsoft.com/en-us/office/open-xml/presentation/working-with-notes-slides)).
- Layouts: `<p:sldLayout type="title">` and so on name the layout kind;
  layouts and masters hold the default positions and bullet styles that
  slides inherit.
- Hidden slides carry `show="0"` on `<p:sld>`
  ([Slide.Show](https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.presentation.slide.show)).

### Libraries (checked on npm today)

| Library | License | State | Fit |
|---|---|---|---|
| Native `DecompressionStream('deflate-raw')` + `DOMParser` | browser | Baseline "Widely available... since May 2023" ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/DecompressionStream/DecompressionStream)) | **Best.** Nothing to vendor; a zip central-directory reader is about 80 lines. |
| [fflate](https://github.com/101arrowz/fflate) 0.8.3 | MIT | updated 2026-07 | Good backup. 8 kB core, UMD build, `unzipSync` with a filter. Vendorable. |
| [JSZip](https://github.com/Stuk/jszip) 3.10.2 | MIT or GPL-3.0 | 3.10.2 published 2026-09-08 after four years at 3.10.1 | Works, but bigger (bundles pako and stream shims). No reason to prefer it. |
| [pptxtojson](https://github.com/pipipi-pikachu/pptxtojson) 3.0.2 | MIT | active (2026-11) | Aimed at visual fidelity (positions, themes, base64 media); npm only, no UMD noted; depends on JSZip, txml, tinycolor2. Would need a build step. Overkill. |
| officeparser 8.9.0 | MIT | active | Bundles pdfjs-dist and tesseract.js (37 MB unpacked). Wrong size class. |
| pptx2json 0.0.10 | MIT | small | Uses xml2js (Node). Skip. |

All are permissive, so vendoring into `assets/vendor/` is allowed if wanted.
**Recommendation: write our own small reader** (`assets/pptx-import.js` plus
a pure `pptx-import-lib.js` for tests), since what we need is narrow and the
site's rule is no build step.

### Mapping .pptx to our deck

Per slide, in `sldIdLst` order:

1. **Shapes.** Walk `spTree`, into `grpSp` groups. Sort non-placeholder
   shapes by position (top, then left). Take positions from the shape's own
   `a:xfrm`, else from the layout placeholder with the same `idx`.
2. **Headline.** `title` or `ctrTitle` text, verbatim, joined runs, `a:br` as
   a space. `ctrTitle` (or a layout of `type="title"`) means `{.title}`, and
   a `subTitle` becomes the line under it.
3. **Points.** Paragraphs of `body` or `obj` placeholders and of plain text
   boxes. A `buNone` paragraph is a plain line; every other one is a point
   (bullets usually come from the master, so "in a body placeholder" is the
   practical test). Keep `lvl` for the overflow rules below.
4. **Two columns.** Exactly two text-bearing body or object shapes side by
   side (their horizontal ranges do not overlap, their vertical ranges do),
   or a layout type such as `twoObj` / `twoTxTwoObj`: write `{.two}` and the
   `|` line between them. Anything more complex becomes one column.
5. **Spoken words.** The notes slide's `body` placeholder, each paragraph a
   `> ` line, verbatim.
6. **Picture.** For each `p:pic` (and picture fills), follow `a:blip r:embed`
   through the slide's rels to `ppt/media/...`. Keep the **largest** by area
   (one picture per slide). Resize to at most 2000 px wide as JPEG or WebP, the
   way `board-pages.js` `imagePage` does, then `MyDrive.picture`. Alt text
   comes from the picture's `p:cNvPr/@descr` when the author wrote one, else
   the file name, never written by us. EMF, WMF, and TIFF cannot be decoded
   by a canvas: skip and flag. A slide that is only a picture becomes a
   picture slide.
7. **Tables** (`a:tbl` in a graphic frame) become a `` ```sheet `` block.
   **Charts, SmartArt, video, and audio** are not converted; the slide is
   flagged with what was left behind.
8. **Hidden slides** (`show="0"`): see open questions.

---

## 4. Keynote (.key)

- **Format [doc]:** an iWork document holds `Index.zip` of `.iwa` files plus
  `Data/` (images and video) and `Metadata/`; IWA uses Snappy framing "but
  not strictly" (no stream identifier, no CRC) around protobuf messages
  whose types "must be extracted from the iWork apps at runtime"
  ([iWorkFileFormat](https://github.com/obriensp/iWorkFileFormat/blob/master/Docs/index.md)).
  The page also lists top-level previews `preview.jpg`, `preview-web.jpg`,
  `preview-micro.jpg`.
- **Parsers [doc]:** [psobot/keynote-parser](https://github.com/psobot/keynote-parser)
  is Python (MIT), supports Keynote 14.4 "current as of April 2025", and
  warns new Keynote versions "will inevitably create .key files that cannot
  be read" until its protobufs are regenerated on a Mac. JavaScript ports exist
  (keynote-archives 2.0.1, MIT, last published 2023; keynote-parser2 0.7.0,
  Node-oriented with fs dependencies) and SheetJS's browser iwa-inspector
  shows it can be done, but none is maintained for the current Keynote.
- **Previews [measured]:** a real .key on this Mac (a 2019 package of 76
  slides, opened read-only) has `preview.jpg` at 1024 x 576, which is the first slide
  only, and just two slide thumbnails in `Data/`. **A .key does not carry a
  picture per slide**, so there is no cheap picture fallback inside it. (The
  older Keynote '09 QuickLook folder is not present in the modern format.)
- **Pragmatic path [doc]:** Keynote's File > Export To > PowerPoint makes a
  .pptx that "can be opened and edited by Microsoft PowerPoint", and Export
  To > PDF puts one slide on each page, with options for presenter notes,
  skipped slides, and each build stage on its own page
  ([Apple Keynote guide](https://support.apple.com/guide/keynote/tana0d19882a/mac)).

**Recommendation:** accept `.key` in the file chooser only to answer it:
"Keynote files open here once exported: in Keynote, choose File > Export To >
PowerPoint." Do not build an IWA parser (about 1 to 2 weeks plus upkeep after
every Keynote release, for a format that may change without notice).

---

## 5. The fallback: pictures of slides

**What exists [repo]:** `assets/board-pages.js` already loads pdf.js 3.11.174
from cdnjs, hands its worker over as a blob, and renders every page about
1600 px wide as a JPEG (`pdfPages`). DECISIONS.md "Pictures on slides, and
what an imported course shows in Meet" (November 12) says "A PDF deck becomes
picture slides (its pages rendered and stored the same way)", and
`SlidesLib.pictureOf` draws a picture-only slide fitted to the stage. So "a PDF
becomes picture slides" is a port of working code into the studio, saving
through `MyDrive.picture` instead of the board's storage.

Note on vendoring: the brief says pages load only scripts in
`assets/vendor/`, but the board loads pdf.js from cdnjs today. pdf.js is
Apache-2.0, so it can be vendored if the rule is meant strictly.

**Pictures versus conversion:**

| | Picture slides | Editable conversion |
|---|---|---|
| Sources | PDF (any app, Keynote included); Google Slides via `getThumbnail` | .pptx; Google Slides via .pptx export |
| Looks like the original | Yes | No: the stage's own type and colors |
| Editable, kinetic, fits Meet's 765 x 430 stage | No; small type in a dense slide is unreadable at that size | Yes |
| Spoken words | From notes when the source has them (thumbnails path: notes from `presentations.get`); a PDF has none | Notes come across verbatim |
| Accessibility | Alt text needed; use the page's own text from pdf.js `getTextContent`, the author's words, not ours | Real text |
| Fits Human Shaped's way of teaching | Weak: a slide shown whole lets the room read ahead | Strong |

A picture slide's extracted text belongs in the picture's alt text (read out
for anyone who cannot see it), not in spoken words: spoken words are what the
leader says, and repeating the slide there adds nothing **[inference]**.
Offer pictures as a choice ("Keep the original look") rather than the
default.

---

## 6. Human Shaped's principles and overflow

The rule (session-content-rules, PLAN-DESIGN.md "a title that states the one
point, a few short lines at most"; four short lines at most) and the standing
rule "No AI-written lists or copy in the product" together mean: **the import
moves the author's words but never rewrites, shortens, or summarizes them.**
Each move is mechanical and shown.

Proposed rules, all deterministic:

1. **Headline.** The source title, verbatim. No title: leave the slide
   without one and flag it ("No headline"); do not insert "A headline".
2. **Sub-points.** Level 0 paragraphs stay as points. Deeper levels
   (`lvl >= 1`, `nestingLevel >= 1`) are usually elaboration, so they move to
   the spoken words, each under its parent's words, verbatim.
3. **More than four lines.** Default: the first four stay; the rest move to
   the start of the spoken words, above the original notes, verbatim. The
   slide is flagged "Lines moved to spoken words".
4. **Split instead.** One press on a flagged slide (or for the whole import)
   splits it into slides of four lines each, repeating the headline as
   written. A choice the leader makes, never automatic.
5. **Too long to fit.** If the deck kit's `lint()` says words are at their
   smallest size, flag the slide ("Smallest type").
6. **Left behind.** Charts, SmartArt, extra pictures, video, unreadable
   images: flagged by name, nothing invented in their place.

**What the person sees** (one view, following SESSION-DESIGN.md): after
import, the film strip marks each flagged slide with the kit's state piece,
and a "Needs a look: 7 of 32" control walks them in order. Each flag names
what happened in three words or fewer, with Undo. This surfaces the
decisions instead of burying them, and leaves the editing, the learning
part, to the leader. It passes the learning-orientation test: the tool
removes copying, and leaves judgment with the person.

---

## Recommended plan

| Phase | What | Effort (focused days) |
|---|---|---|
| 0 | Owner answers the open questions; gather 6 to 8 fixture decks (Google Slides export, PowerPoint, Keynote export, Canva export, one dense lecture deck, one image-heavy deck over 10 MB) | 0.5 |
| 1 | **.pptx from the computer to editable slides.** Zip reader on `DecompressionStream`, PresentationML mapping, notes, one picture per slide (resized, uploaded with `MyDrive.picture`), tables, overflow rules, "Needs a look" walk. Imports into a new slides part. Node tests over the fixtures (needs an XML parser in tests, for example a small `@xmldom/xmldom` dev dependency, or a parser written to run on both sides) | 3 to 4 |
| 2 | **Google Slides from Drive.** Picker view for presentations and .pptx; `files.export` to .pptx feeding phase 1; a .pptx already in Drive read with `alt=media`. Plain message over 10 MB | 1 |
| 3 | **PDF to picture slides in the studio** (port `pdfPages`), alt text from page text. Covers Keynote (via PDF), Canva, anything. Keynote file chooser answer | 1 |
| 4 | **Over 10 MB Google Slides:** Slides API enabled; `presentations.get` for text and notes; optional `getThumbnail` "Keep the original look" mode after a CORS test | 1.5 to 2 |
| 5 (optional) | Drive "Open with" for .pptx and Slides files (the `drive.install` integration in research-drive-ui.md), so a deck opens straight into a new session | 1 |

Build Phase 1 first: it is the core, it is entirely local (no Google call at
all until pictures are saved), and Phases 2 and 3 are thin on top of it.

## Risks

- **Inheritance.** Bullets, positions, and sometimes text come from layouts
  and masters; slides built from free text boxes (Canva, Google exports) have
  no placeholders, so title detection falls back to "the topmost, largest
  text", which will sometimes be wrong. Flag low-confidence headlines.
- **The 10 MB export cap** will hit image-heavy Google decks [doc]; the
  phase 4 fallback costs a new API to enable and a CORS unknown.
- **Unconfirmed: notes in Google's .pptx export** [inference]; test first.
- **Image formats.** EMF/WMF (common in older PowerPoint) cannot be drawn in
  a browser; those pictures are lost, and flagged.
- **Every imported picture becomes readable by anyone with its link**
  (`MyDrive.picture` grants `anyone: reader`, as approved November 28). A
  whole deck's images is more exposure than a hand-chosen picture.
- **Many Drive calls.** Each picture is an upload plus a permission call; a
  60-slide deck is about 120 calls. Free, but slow; show progress, and allow
  stopping.
- **Expectation.** People may expect their design to come across. The
  editable import deliberately drops it; the picture mode exists for that.
- **Memory.** Large decks on phones or Chromebooks; read entries lazily and
  process one slide at a time.
- **Browser support.** `deflate-raw` needs Safari 16.4 or later (Baseline
  2023); older browsers would need fflate.

## Open questions for Ben

1. Overflow default: move extra lines to spoken words (proposed), split into
   more slides, or keep everything and only flag it?
2. Sub-points: into spoken words (proposed), or flattened into points?
3. Hidden or skipped slides: leave them out, or bring them in?
4. One picture per slide: keep only the largest (proposed), and is it all
   right that every imported picture is readable by anyone with its link?
5. Offer "Keep the original look" (picture slides) for Google Slides and PDF,
   as a choice next to the editable import?
6. Keynote: is "export to PowerPoint or PDF first" acceptable?
7. pdf.js: keep loading it from cdnjs like the board, or vendor it into
   `assets/vendor/`?
8. Where an import lands: a new slides part (proposed), appended to the part
   being edited, or a new session?
9. Enable the Slides API on the Cloud project (needed only for phase 4)?

## Ben's answers (December 2, 2026)

- **Long slides:** "We are trying to encourage slides to be simple without too much text on the slide. So, it makes sense to either have the extra words go into the spoken words/notes section OR to be converted into a new slide type (Kinetic, for example) that allows for more content to be shown on the slide, but to reveal it over time instead of having it all on the screen at once. We are attempting to provide better teaching and learning practices rather than replicating the overly wordy slides of powerpoint or Google Slides." So: a slide with more than four lines becomes a kinetic slide that reveals its points one at a time (within the kinetic limit of eight points), or, past that, keeps four and moves the rest to spoken words; never rewritten.
- **Pictures:** the largest one per slide, readable by link as slide pictures are now.
- **Keynote:** export to PowerPoint or PDF first, with a one-line instruction.
- **Where an import lands:** a new Slides part in the run of show.
