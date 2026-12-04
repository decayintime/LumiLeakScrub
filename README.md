# Leaked Tag Scrubber

A lightweight, frontend-only [Lumiverse](https://github.com/Lumiverse) Spindle extension that automatically hides leaked thinking/reasoning blocks and strips stray XML wrapper tags from rendered chat messages—without altering your actual message history.

## Features

- **Full block scrubbing:** Hides leaked reasoning tags *and* their contents, even when Markdown splits them across multiple paragraphs.
- **Wrapper tag cleanup:** Removes stray opening/closing wrapper tags (like `<response>` or `<story>`) while keeping the story prose inside intact.
- **Non-destructive:** Only affects the rendered view. Your underlying chat history stays untouched, and toggling the scrubber off restores the original text immediately.
- **Streaming & editor safe:** Runs smoothly during live streaming and ignores `<textarea>`, `<input>`, `<code>`, `<pre>`, modals, and Live Markdown Input's `.lmi-mirror` layer.
- **Zero permissions & no build step:** Pure client-side JavaScript (`dist/frontend.js`) with no backend hooks or external dependencies.

## Default Scrubbed Tags

| Type | Behavior | Default Tags |
| :--- | :--- | :--- |
| **Block tags** | Hides tags and all content inside | `thinking`, `thought`, `antthinking`, `reasoning`, `scratchpad`, `internal`, `internal_thought`, `reflection`, `cot`, `monologue` |
| **Wrapper tags** | Strips tags only; keeps prose | `response`, `output`, `reply`, `story`, `narrative`, `message`, `answer`, `final`, `content` |

## Installation

### Option 1: Install via GitHub (Recommended)
1. Open Lumiverse and go to **Settings → Extensions**.
2. Click **Install Extension**.
3. Paste this repository's URL and confirm.
4. Enable **Leaked Tag Scrubber** in your extensions list.

### Option 2: Manual / Local Install
1. Place the `leaked-tag-scrubber` folder inside your Lumiverse `extensions/` directory:
   ```text
   extensions/
   └── leaked-tag-scrubber/
       ├── README.md
       ├── spindle.json
       └── dist/
           └── frontend.js
   ```
2. Restart Lumiverse and enable the extension in **Settings → Extensions**.

## Usage

- The scrubber is **enabled by default** once activated.
- Open the chat input bar's **Extras** menu and click **Toggle Tag Scrubber** to switch it on or off anytime. Your preference is saved in `localStorage`.

## Customization

To add model-specific tags, edit the arrays at the top of `dist/frontend.js` (lowercase, without angle brackets):

```js
const BLOCK_TAGS = [
  'thinking',
  'thought',
  // add custom block tags here
];

const WRAPPER_TAGS = [
  'response',
  'story',
  // add custom wrapper tags here
];
```

## Compatibility

- **Minimum Lumiverse Version:** `1.1.0`
- **Permissions Required:** None (`[]`)

## Author

Created by **decayintime**.
