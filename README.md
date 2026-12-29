# OpenShelf for Obsidian

Keep your reading list in Markdown. Save a book you find on Amazon, see whether your library has a copy and compare prices at local bookstores. You can also enter books by hand and use the reading tracker without Chrome.

[Download the Chrome extension (0.2.1 ZIP)](https://github.com/ExploitedBlackDuck/obsidian-openshelf/releases/download/0.9.5/OpenShelf-Chrome-0.2.1.zip) · [Installation guide](https://github.com/ExploitedBlackDuck/obsidian-openshelf#capture-a-book-from-amazoncom)

**Chrome** is optional. Extract the ZIP to a permanent folder. In `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select the extracted folder containing `manifest.json`.

**Firefox and Safari** don’t have OpenShelf extensions yet. In Obsidian, choose **My library → Add book** and enter the title, author and ISBN by hand.

**0.9.5 public beta** · Obsidian desktop 1.6.0 or later · Tested on macOS

[Download the beta ZIP](https://github.com/ExploitedBlackDuck/obsidian-openshelf/releases/download/0.9.5/OpenShelf-0.9.5-beta.zip) · [Read the guide with 11 examples](OpenShelf-Guide.md) · [Download the silent video](https://github.com/ExploitedBlackDuck/obsidian-openshelf/releases/download/0.9.5/OpenShelf-Tour.mp4) · [English captions](https://github.com/ExploitedBlackDuck/obsidian-openshelf/releases/download/0.9.5/OpenShelf-Tour.srt)

![The Quiet Atlas at page 164 of 328 in the sample library](docs/reading.png)

## Install in a test vault

In Obsidian desktop, open **Settings → Community plugins → Browse**, search for **OpenShelf**, then choose **Install** and **Enable**. Open the command palette and choose **OpenShelf → Open library**. The browser extension is a separate download.

### Manual installation

1. Back up your vault. Download **OpenShelf-0.9.5-beta.zip** from [Releases](https://github.com/ExploitedBlackDuck/obsidian-openshelf/releases/tag/0.9.5). GitHub's automatic source archives are for developers.
2. Extract the ZIP. Copy the **openshelf** folder into **.obsidian/plugins** inside your test vault. Create **plugins** if missing. The final path should be `.obsidian/plugins/openshelf/main.js`, alongside `manifest.json` and `styles.css`.
3. To see hidden folders, press **Command + Shift + .** in Finder. On Windows, choose **View → Show → Hidden items** in File Explorer. In many Linux file managers, press **Ctrl + H**.
4. Restart Obsidian. In **Settings → Community plugins**, enable community plugins if you trust the code, then turn on **OpenShelf**.
5. Open the command palette with **Command + P** on Mac or **Ctrl + P** on Windows or Linux. Search for **OpenShelf** and choose **Open library**.

**Upgrading?** Disable OpenShelf first. Replace only main.js, manifest.json and styles.css. Keep data.json, your notes and covers. Re-enable the plugin.

## Try it in a minute

An empty library opens with ten fictional books. If you already have books, select **Sample books**. Choose **To read** to see four books. Select **Purchased** to narrow that to three. Type **garden** to find *The Garden Path*. Choose **Clear All** to start again.

Sample changes disappear when you leave. Choose **My library → Add book** to save a real book. Open a cover to track pages, a course or a due date. Each saved book has a Markdown note in **OpenShelf/Wishlist**.

## Capture a book from Amazon.com

[Download the Chrome extension ZIP](https://github.com/ExploitedBlackDuck/obsidian-openshelf/releases/download/0.9.5/OpenShelf-Chrome-0.2.1.zip) and extract it to a permanent folder. If you downloaded the full beta ZIP, use its **extension** folder instead. In Chrome, open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked** and select the folder containing the extension’s `manifest.json` and `popup.html`.

1. On an Amazon.com book page, open the OpenShelf extension and check the edition, ISBN and exact vault name.
2. Choose **Review in Obsidian**, then **Open Obsidian** if prompted. To download a JPEG, select **Save cover art**. Choose **Save & find bookstores**.
3. In **Stores & prices**, check a catalog or open a bookstore search. Enter an offer manually or review a supported River Bend or RJ Julia listing. Use the same ISBN to compare editions accurately.

The [90-second tour](https://github.com/ExploitedBlackDuck/obsidian-openshelf/releases/download/0.9.5/OpenShelf-Tour.mp4) uses fictional data. Enable English subtitles in your player. If it doesn't display embedded captions, load the matching SRT.

## What to expect in the beta

- Add any number of libraries and local shops. Automatic availability checks support Welles Turner and Avon Free Public Library. Use other catalogs manually. Confirm stock before traveling.
- **Saved prices only** checks offers you record. Optional online checks contact a selected shop daily or weekly while Obsidian is open. Store pages can change or block lookups. Prices exclude tax and shipping.
- The extension reads the current page on request and remembers your vault name. Import links include the vault name and book or offer details. Cover previews and downloads may contact Amazon. Searches send the ISBN or search terms to the selected site.
- Reimporting a duplicate opens the existing note. It won't replace a missing cover. Back up **OpenShelf/Covers** and plugin **data.json** along with your notes.

## Send feedback

[Open a GitHub issue](https://github.com/ExploitedBlackDuck/obsidian-openshelf/issues/new) with your OS, Obsidian and OpenShelf versions, steps, expected result and actual result. Issues are public. Remove private notes, vault names, import links and identifying details from screenshots.

## Build and test

With Node.js 22 or later, run `node build.cjs` to regenerate the plugin and local HTML preview. To run the offline tests, install the test dependency with `npm install --no-save --package-lock=false linkedom@0.18.12` and run `node --test tests/*.mjs tests/*.cjs` in a shell that expands wildcards.
