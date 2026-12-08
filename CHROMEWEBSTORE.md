# Chrome Web Store Listing — Snippy

> Last Updated: 2026-12-07

## Store Listing

**Extension Name** Snippy

**Short Description** A fast, open-source, ad-free screenshot tool. Select any
area, edit with arrows, shapes, text, or blurs, and save as JPEG.

**Detailed Description** Snippy is a lightweight, blazing fast tool for
capturing, annotating, and saving screenshots directly within your browser. It
is fully open source and completely non-commercial: no ads, no accounts, no paid
tiers, and no data collection — just a screenshot tool.

Key Features:

- Free & Open Source: MIT-licensed with the complete source on GitHub
  (github.com/mjacobs/snippy). No ads, no upsells, nothing to buy.
- Instant Activation: Click the extension icon or press Ctrl+Shift+S
  (Cmd+Shift+S on Mac) to start selecting.
- Smooth Selection: The live viewport freezes in time, letting you drag and
  select any custom area precisely with real-time dimensions feedback.
- Modern Editing Canvas: The captured selection instantly opens in a clean,
  dark editing tab in violet and coral, with rounded tools and buttons.
- Comprehensive Annotation Set: Mark up your crops with freehand pens,
  custom-thickness rectangles, high-contrast text layers, and directional
  arrows.
- Numbered Callouts: Click to place red circles numbered 1, 2, 3… so you can
  refer to parts of a screenshot in accompanying text. Move, recolor, or delete
  markers, with undo and redo support. Labels stay centered in the circles.
- Compact Tools Panel: A narrow, single-column toolbar leaves more room for
  your screenshot.
- Dynamic Highlighting & Blurring: Apply neon yellow highlighters to accent
  elements, or instantly pixelate/blur sensitive credentials and private data.
- AI-Powered Lens (Optional): Connect a personal Google Gemini API key to unlock
  state-of-the-art vision capabilities—including accurate text extraction (OCR),
  detailed code explanations, contextual translation, tabular data extraction,
  and freeform chat about your captures.
- High-Performance Exports: Copy the finished result directly to your clipboard
  to paste in messaging apps, or download as a high-fidelity white-compensated
  JPEG image.
- Upload to Your Own Server (Optional): Point Snippy at your own self-hosted
  XBackBone image host, and one click uploads the annotated screenshot as a PNG
  and copies its link. Snippy asks for access to that one server only when you
  save it, and gives the access back when you clear or change the setting.

How to Use Snippy:

1. Navigate to the webpage you wish to capture.
2. Click the Snippy icon in your toolbar, or press the Ctrl+Shift+S shortcut.
3. Left-click and drag across the screen to define your crop area, then release.
4. Your crop opens in the Snippy Editor. Annotate or edit to your liking!
5. Click "Copy Image" to copy directly to your clipboard, click "Download
   JPEG" to save the file locally, or (if you set it up) click Upload to send
   it to your own XBackBone server and copy the link.

Privacy & Permissions: Snippy's capture and editing run entirely on your device.
Captures and settings use your browser's private extension storage
(chrome.storage.local); annotations exist only in the open editor tab.
They are never sent to Snippy's developer or any Snippy server.

There are two optional exceptions, each only when you choose to use it. The
first is AI Lens: the moment you click an AI action (Read Text, Explain, Translate, Format, or
a custom prompt), the current image is sent directly from your browser to
Google's Gemini API — or to your own Google Cloud Vertex AI endpoint — using the
API key you supply, so Google can analyze it. Snippy never proxies this through
its own servers. Your key is stored locally and sent to Google to authenticate
only the AI requests you choose to make.

The second is the Upload button: once you enter your own XBackBone server and
token, clicking Upload sends the annotated image and your token directly from
your browser to that server and copies the link. The captured page's URL is not
included. What that server keeps, and who can open the link, is up to the
server you chose. If you configure neither
AI Lens nor Upload, Snippy makes no external network requests at all.

**Category** Productivity

**Single Purpose** Enables users to quickly select custom browser regions,
annotate them in the built-in editor, and export the result (save, copy, or
upload to the user's own image host).

**Primary Language** English

## Graphics & Assets

| Asset            | Dimensions  | Status   | Filename                          |
| ---------------- | ----------- | -------- | --------------------------------- |
| Store Icon       | 128×128 PNG | ✅ Ready | icons/icon-128.png                |
| Screenshot 1     | 1280×800    | ✅ Ready | store-assets/screenshot-1.png     |
| Screenshot 2     | 1280×800    | ✅ Ready | store-assets/screenshot-2.png     |
| Small Promo Tile | 440×280     | ✅ Ready | store-assets/promo-tile-small.png |

### Screenshot Notes

- **Screenshot 1:** Active selection with the semi-transparent overlay, the
  white dashed crop border, the live `1014 × 464 px` size label in violet, and
  the instruction banner at top center.
- **Screenshot 2:** The editor holding that crop, annotated with a red box, a
  red arrow, a blur over the API key and three numbered callouts. The header
  shows the Upload button and the sidebar its collapsed settings card.
- **Small promo tile:** the bird icon, the name and "Capture. Annotate. Done."
  beside a cropped chart with its size label. Its source is
  `store-assets/promo-tile-small.html`.

All three are genuine renders of the extension, captured by
`node tools/store-shots/capture.mjs`. It builds the extension, loads it into
headless Chrome at a 1280×800 viewport, and drives the real capture and editor
flows with mouse input. The page being captured is a purpose-built fictional
analytics dashboard ("Meridian", `tools/store-shots/demo.html`), so the listing
carries no third-party branding and no personal data. The API key in the shot is
a made-up string, present so the blur tool has something to redact.

## Permissions Justification

| Permission  | Type        | Justification                                                                                                                                                            |
| ----------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `activeTab` | permissions | Required to capture the visible viewport pixels of the current active webpage upon user action. Grants secure temporary host permission without broad invasive scanning. |
| `scripting` | permissions | Required to programmatically insert the crop overlay interface (CSS/JS) into the webpage viewport.                                                                       |
| `storage`   | permissions | Used to pass captures and their source URLs to the editor, and to store editor preferences and the optional AI Lens credentials and Upload server address and token locally. Capture records are deleted after the editor reads them. No data is sent to the developer. |
| `clipboardWrite` | permissions | Powers the user-initiated "Copy Image" action (writes the annotated screenshot to the clipboard) Quick Snip's path handoff (copies the saved file's location for pasting into a terminal), and the optional Upload button (copies the returned link). Writes only on explicit user action; nothing is read from the clipboard. |
| `downloads` | permissions | Used for Save + Path, Quick Snip's fallback saves in Downloads/snippy.tmp, looking up completed download paths for clipboard copying, and cleaning up expired Snippy-created temporary files. The plain Download JPEG button uses a standard browser download without this API. |
| `nativeMessaging` | permissions | Used only by the optional Quick Snip helper: if the user installed the local companion (from the GitHub repo), captures are handed to it for silent saves to a per-user temp directory. Without it, the extension falls back to the downloads API. No other native communication. |
| `offscreen` | permissions | An offscreen document (CLIPBOARD reason) lets the service worker write the saved screenshot's file path to the clipboard without routing it through page content scripts, so page scripts never see local filesystem paths. It performs no other work. |
| `https://*/*`, `http://localhost/*`, `http://127.0.0.1/*` | optional_host_permissions | Requested at runtime, one host at a time, only when the user saves the address of their own XBackBone server for the optional Upload button. Snippy requests exactly that host and removes the grant when the user clears or changes the setting. Never granted at install. |
| `https://*.googleapis.com/*` | host_permissions | Used exclusively by the optional, user-configured AI Lens: screenshots go directly to Google's Gemini API (generativelanguage.googleapis.com) or the user's own Vertex AI endpoint (region-specific `*-aiplatform` hosts — hence the wildcard) with the user's own API key. If neither AI Lens nor Upload is configured, the extension makes no network requests at all. |

**Remote code:** answer **No**. All JS and fonts ship inside the package; there
is no `eval`, no remote `<script>`, no Wasm. AI Lens transmits image data to an
API and renders the text response, and Upload posts the image and reads back a
link — data transmission (disclosed under Data Use), not remote code
execution.

## Privacy & Data Use

### Data Collection

**Does the developer collect user data?** No — Snippy's developer receives and
stores nothing. Where each kind of data lives:

- **Captures** contain screenshot pixels and the captured page's URL. They
  pass through `chrome.storage.local` to the editor, which deletes the record
  after reading it. An unread record is removed at the next capture once it
  is more than five minutes old; there is no background cleanup timer.
- **Annotations** exist only in the open editor tab. They are included in
  exported images and in the image sent when the user invokes AI Lens or
  Upload.
- **The source URL** stays in the editor and is embedded as metadata in
  images the user copies or downloads. It is not sent to AI Lens or Upload.
- **AI Lens credentials and preferences** are stored in
  `chrome.storage.local`. The credential is sent to Google only to
  authenticate an AI request initiated by the user.
- **Upload settings** (server URL and token) are stored in
  `chrome.storage.local`. The annotated image and token go to the user's own
  XBackBone server only when the user clicks Upload; the source URL does not.

**Does the extension transmit user data to a third party?** Yes, conditionally.
When the user invokes the optional **AI Lens**, the current screenshot is sent
from the user's browser directly to Google (Gemini API or the user's own Vertex
AI endpoint), using the user's own API key. When the user clicks the optional
**Upload** button, the annotated image and upload token go directly to the
XBackBone server the user configured. Both are disclosed in the listing and in
`PRIVACY.md`.

**Store "Data Use" form guidance:** Check these three data-type boxes:

- **Website content** — screenshot pixels and annotations. The annotated
  image is sent directly to Google only when the user invokes AI Lens, and
  directly to the user's own XBackBone server only when the user clicks Upload.
- **Authentication information** — the user's AI Lens API key or access token,
  sent to Google to authenticate user-initiated AI requests, and the user's
  XBackBone upload token, sent to the user's own server with each upload. Both
  are stored locally.
- **Web history** — the captured page's URL, kept locally and embedded in
  exported image metadata. It is not sent to AI Lens or Upload.

These disclosures cover data handled by the extension even though the
developer receives none of it. Google requires disclosure of
[local-only data handling](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq)
too. Do not certify "does not transmit user data" while AI Lens or Upload
ships.

Keep **remote code = No**, the three form certification boxes checked, and
the existing privacy-policy URL below. Upload, new in 1.2.0, adds the
`optional_host_permissions` entries in the table above and a second
user-initiated transmission, to the user's own server. No new data-type box is
needed: "Website content" and "Authentication information" cover it.

### Data Use Certification

- [x] I do not sell or transfer user data to third parties, outside of the
      approved use cases.
- [x] I do not use or transfer user data for purposes that are unrelated to my
      item's single purpose.
- [x] I do not use or transfer user data to determine creditworthiness or for
      lending purposes.

The only transmissions are the AI Lens screenshot and credential → Google, and
the Upload screenshot and token → the user's own XBackBone server, each sent
directly by the browser at the user's explicit request.

## Privacy Policy

**Privacy Policy URL** <https://github.com/mjacobs/snippy/blob/main/PRIVACY.md>

## Distribution

**Visibility**: Public **Regions**: All regions **Pricing**: Free

## Developer Info

**Publisher Name** Matthew Jacobs

**Contact Email** <m@m4tt.xyz>

**Support URL / Email** <https://github.com/mjacobs/snippy/issues>

**Homepage URL** <https://github.com/mjacobs/snippy>

## Version History

| Version | Date       | Changes                                                                                                                                                                                                                                      | Status |
| ------- | ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| 1.2.0   | 2026-12-07 | Optional upload to a self-hosted XBackBone (adds optional host permissions, granted one host at a time); editor redrawn in violet and coral on a dark ground with a new bird icon; empty-editor message; native helper renamed to `xyz.m4tt.snippy` and installable for Helium. See CHANGELOG.md. | Draft |
| 1.1.6   | 2026-10-20 | Numbered callouts with centered labels, move/recolor/delete, undo/redo, and export support; a compact single-column toolbar with a narrower sidebar. See CHANGELOG.md. | Draft |
| 1.1.4   | 2026-08-08 | Store submission build: corrected PRIVACY.md permission disclosures (googleapis host permission, downloads scope). No functional changes. See CHANGELOG.md.                                                                                   | Submitted |
| 1.1.3   | 2026-08-08 | Editor internals modularized (no behavior change), open-source/ad-free messaging, new listing assets and icons, minor sidebar fix. Submission withdrawn before review; superseded by 1.1.4. See CHANGELOG.md.                                | Withdrawn |
| 1.1.2   | 2026-08-07 | Bug fixes: per-capture storage records so concurrent captures don't overwrite each other, text-wrap/textarea/highlighter corrections, module service worker. See CHANGELOG.md.                                                               | Draft  |
| 1.1.1   | 2026-08-06 | Resize selected text boxes to control line wrapping, with live reflow, Undo/Redo, and width preservation across editing and font-size changes. See CHANGELOG.md.                                                                             | Draft  |
| 1.1.0   | 2026-08-06 | Shape editing (restyle + reshape handles), inline text editing from any tool, My Colors saved palette, redo, full-viewport capture shortcut, new fonts, opt-in text shadow (off by default), Quick Snip concurrency fixes. See CHANGELOG.md. | Draft  |
| 1.0.0   | 2026-07-09 | Initial deployment release including overlay canvas selection, vector editing suite, Undo states, and JPEG download/copy actions.                                                                                                            | Draft  |

## Review Notes

### Known Issues / Limitations

- Cannot capture Chrome system directories (e.g. `chrome://` settings, the
  Chrome Web Store) due to standard Manifest security blocks.
