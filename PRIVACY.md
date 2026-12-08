# Snippy — Privacy Policy

_Last updated: 2026-12-07_

Snippy is a browser screenshot and annotation tool. This policy explains exactly
what happens to your data. The short version: **your screenshots stay on your
own device, and the only times anything is sent off-device are when you
personally click an AI Lens action or Upload.**

## What Snippy stores, and where

Captures and settings use your browser's local storage. Annotations exist in
the open editor tab. None of this data is transmitted to the developer or to
any Snippy-operated server — there is no Snippy server.

| Data | Where it lives | Sent anywhere? |
|------|----------------|----------------|
| The screenshot you capture | Passed in local storage from the capture page to the editor tab | No (except AI Lens and Upload — see below) |
| The captured page's URL | Passed with the capture to the editor, then embedded as metadata in images you copy or download | Not sent to AI Lens or Upload; included in files you copy or download |
| Your annotations (arrows, text, blurs, etc.) | Rendered in the editor tab only | Included in the image when you use AI Lens or Upload |
| Editor preferences (e.g. sidebar width) | `chrome.storage.local` | No |
| Your AI Lens API key & settings | `chrome.storage.local` | The key authenticates requests to Google only when you use AI Lens |
| Your Upload URL & token | `chrome.storage.local` | The token authenticates uploads to your XBackBone instance only when you click Upload |

The editor deletes a capture record after reading it. A record left behind
by an editor that never opened is removed at the next capture once it is more
than five minutes old; there is no background cleanup timer. Annotations
disappear when the editor tab closes unless you exported the image.

Uninstalling Snippy removes this local data.

### Temporary screenshot files (Quick Snip / Save + Path)

The Quick Snip shortcut and the editor's Save + Path button write the
screenshot to a file on your own disk so you can paste its path elsewhere:

- The editor's **Save + Path** button writes to `Downloads/snippy.tmp/`. If
  Chrome's "Ask where to save each file before downloading" setting is on,
  Chrome shows a save dialog with that location preselected — a file you
  redirect somewhere else is yours and is **not** cleaned up by Snippy.
- **Quick Snip** writes to `Downloads/snippy.tmp/` too, unless the optional
  native helper is installed, in which case it writes to a per-user temp
  directory (`$XDG_RUNTIME_DIR/snippy`, or `/tmp/snippy-<uid>` as a fallback).
- Cleanup, per location: files under `Downloads/snippy.tmp/` are removed by
  Snippy ~24 hours after creation, at the next quick snip or browser startup.
  Native-helper files are removed ~24 hours after creation at the next
  helper-backed quick snip; `$XDG_RUNTIME_DIR` is additionally cleared by the
  OS on logout, while `/tmp` cleanup depends on your OS's policy. To remove
  all residual files yourself, delete both directories.

These files never leave your device. **Uninstalling the extension does not
immediately delete files already written to disk** — remove the folders above
yourself if you want them gone sooner.

## Exception 1: AI Lens

AI Lens is **optional** and does nothing until you supply your own Google API
credentials and click one of its actions (Read Text, Explain, Translate, Format,
or a custom prompt).

When — and only when — you click an AI Lens action:

- The **current image in the editor** is sent **directly from your browser** to
  the AI provider you configured:
  - **Google AI Studio (Gemini API)** — `generativelanguage.googleapis.com`, or
  - **Google Cloud Vertex AI** — your project's `*-aiplatform.googleapis.com`
    endpoint.
- The request is authenticated with **your own** API key or access token.
- Snippy does **not** proxy, copy, log, or retain the image or the response on
  any server. The round trip is strictly browser → Google → browser.

Your use of Google's APIs is governed by Google's terms and privacy policy:

- <https://policies.google.com/privacy>
- <https://ai.google.dev/gemini-api/terms> (AI Studio)
- <https://cloud.google.com/terms> (Vertex AI)

## Exception 2: Upload to your own XBackBone

Upload is **optional** and does nothing until you enter the address of an
XBackBone instance and an upload token, and click the Upload button.

When — and only when — you click Upload:

- The **current image in the editor**, as a PNG, is sent **directly from your
  browser** to the XBackBone instance you configured, with your upload token.
  The captured page's URL is not included.
- That instance is a server you (or someone you chose) run. What it stores and
  who can open the link is governed by that server, not by Snippy.
- Snippy asks Chrome for permission to reach that one host when you save the
  setting, and gives it back when you clear or change the setting.
- Clearing the setting or uninstalling Snippy does not delete images you
  already uploaded. Delete those on your XBackBone instance.

If you configure neither AI Lens nor Upload, Snippy makes **no external network
requests at all.**

## What Snippy does NOT do

- No analytics, telemetry, tracking pixels, or usage reporting.
- No advertising, and no selling or sharing of data with third parties.
- No accounts, and no collection of personal information by the developer.

## Permissions

- **activeTab** — capture the pixels of the current tab, only when you invoke
  Snippy.
- **scripting** — inject the selection overlay into the current page.
- **storage** — hold the captured image, preferences, and (if you set one up)
  your AI Lens key and Upload settings locally.
- **clipboardWrite** — copy the annotated image, a saved file's path, or the
  link to an image you uploaded, when you ask for it.
- **downloads** — save JPEGs to your own Downloads folder for Save + Path and
  the Quick Snip fallback, look up the saved file's path, and clean up expired
  Snippy-created temp files. (The plain Download button uses a regular browser
  download without this API.)
- **offscreen** — copy the saved file's path to your clipboard in an
  extension-owned page, so the path is never exposed to the web page.
- **nativeMessaging** — talk to the optional local temp-file helper, only if
  you installed it (see above).

Snippy requests one host permission, `https://*.googleapis.com/*`, used
exclusively by the optional AI Lens to send your screenshot directly to
Google's Gemini API or your own Vertex AI endpoint with your own key, only
when you click an AI action. It does not cover unrelated websites, and Snippy
uses it only to make those AI API requests — it cannot read pages you don't
explicitly capture.

Upload uses an **optional** host permission: Snippy asks for access to the one
host you enter, at the moment you save it, and releases it when you clear or
change the setting. The manifest lists `https://*/*`, `http://localhost/*` and
`http://127.0.0.1/*` only as the range Chrome may grant from; nothing is
granted until you approve a specific host.

## Contact

Questions or concerns: **m@m4tt.xyz**, or open an issue at
<https://github.com/mjacobs/snippy/issues>.
