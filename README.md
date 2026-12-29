# OpenShelf for Obsidian

Found a book on Amazon? Save it in Obsidian, check your library and compare prices at local bookstores. Track what you own and what you want to read. Your notes stay in your vault.

## Browser extensions

[Chrome extension (ZIP)](https://github.com/ExploitedBlackDuck/obsidian-openshelf/releases/download/0.9.5/OpenShelf-Chrome-0.2.1.zip) · [Firefox extension (ZIP)](https://github.com/ExploitedBlackDuck/obsidian-openshelf/releases/download/0.9.5/OpenShelf-Firefox-0.2.1.zip) · [Safari extension (ZIP)](https://github.com/ExploitedBlackDuck/obsidian-openshelf/releases/download/0.9.5/OpenShelf-Safari-0.2.1.zip)

These optional 0.2.1 beta downloads are for desktop testing. Firefox and Safari are unsigned temporary extensions. You can always use **My library → Add book** without a browser extension.

**0.9.6 public beta** · Obsidian desktop 1.6.0 or later · Tested on macOS

[Get OpenShelf](https://community.obsidian.md/plugins/openshelf) · [Read the guide with 11 examples](OpenShelf-Guide.md) · [Download the silent video](https://github.com/ExploitedBlackDuck/obsidian-openshelf/releases/download/0.9.5/OpenShelf-Tour.mp4) · [English captions](https://github.com/ExploitedBlackDuck/obsidian-openshelf/releases/download/0.9.5/OpenShelf-Tour.srt)

![The Quiet Atlas at page 164 of 328 in the sample library](docs/reading.png)

### Install your browser extension

Choose one ZIP above and extract it to its own folder. Use a test profile where available.

- **Chrome**. Open `chrome://extensions`, turn on **Developer mode** and select **Load unpacked**. Choose the folder containing `manifest.json` and `popup.html`. Keep it in place.
- **Firefox 142 or later**. Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select the extracted `manifest.json`. Firefox removes this temporary installation on restart. [Mozilla instructions](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/).
- **Safari on Mac**. In **Safari → Settings → Advanced**, show features for web developers. In **Settings → Developer**, select **Add Temporary Extension** and choose the extracted folder. Review the unsigned extension prompt. Confirm OpenShelf is enabled under **Extensions**. Safari removes it when you quit or after 24 hours. If the option is missing, use manual entry. [Apple instructions](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension).

Only load extensions whose source you trust. The Firefox and Safari packages are for testing. They don’t include a signed installer. OpenShelf 0.9.6 is desktop only.

## Install in a test vault

In Obsidian desktop, open **Settings → Community plugins → Browse**, search for **OpenShelf**, then choose **Install** and **Enable**. Open the command palette and choose **OpenShelf → Open library**. The browser extension is a separate download.

### Manual installation

1. Back up your vault. Download **main.js**, **manifest.json** and **styles.css** from [Release 0.9.6](https://github.com/ExploitedBlackDuck/obsidian-openshelf/releases/tag/0.9.6). Skip the source archives.
2. Create the folder `.obsidian/plugins/openshelf` in your test vault. Put all three files directly inside it. On a Mac, press **Command + Shift + .** in Finder to show hidden folders.
3. To see hidden folders, press **Command + Shift + .** in Finder. On Windows, choose **View → Show → Hidden items** in File Explorer. In many Linux file managers, press **Ctrl + H**.
4. Restart Obsidian. In **Settings → Community plugins**, enable community plugins if you trust the code, then turn on **OpenShelf**.
5. Open the command palette with **Command + P** on Mac or **Ctrl + P** on Windows or Linux. Search for **OpenShelf** and choose **Open library**.

**Upgrading?** Disable OpenShelf first. Replace only main.js, manifest.json and styles.css. Keep data.json, your notes and covers. Re-enable the plugin.

### Upgrading to 0.9.6

OpenShelf looks for book notes in **OpenShelf** and its subfolders. It remembers books you move out while the plugin is active. If you moved a book before upgrading or while the plugin was off, open its note and run **OpenShelf → Link or unlink this book outside OpenShelf**. This restores the book to the library and price checks. Repeat to unlink it. The note stays in place.

To copy a bookstore address, choose **Select link**, then press **Command+C** or **Ctrl+C**. The plugin no longer writes to your clipboard. The separate browser extension still offers manual import by copying a link.

## Try it in a minute

An empty library opens with ten fictional books. If you already have books, select **Sample books**. Choose **To read** to see four books. Select **Purchased** to narrow that to three. Type **garden** to find *The Garden Path*. Choose **Clear All** to start again.

Sample changes disappear when you leave. Choose **My library → Add book** to save a real book. Open a cover to track pages, a course or a due date. Each saved book has a Markdown note in **OpenShelf/Wishlist**.

## Capture a book from Amazon.com

Use your installed extension. If the browser does not open Obsidian, choose **Copy for manual import** or copy the text under **Show import link**. In Obsidian, run **OpenShelf → Import copied book** and paste the link.

1. On an Amazon.com book page, open the OpenShelf extension and check the edition, ISBN and exact vault name.
2. Choose **Review in Obsidian**, then **Open Obsidian** if prompted. To download a JPEG, select **Save cover art**. Choose **Save & find bookstores**.
3. In **Stores & prices**, check a catalog or open a bookstore search. Enter an offer manually or review a supported River Bend or RJ Julia listing. Use the same ISBN to compare editions accurately.

The [90-second tour](https://github.com/ExploitedBlackDuck/obsidian-openshelf/releases/download/0.9.5/OpenShelf-Tour.mp4) uses fictional data. Enable English subtitles in your player. If it doesn't display embedded captions, load the matching SRT.

## What to expect in the beta

- Add any number of libraries and local shops. Automatic availability checks support Welles Turner and Avon Free Public Library. Use other catalogs manually. Confirm stock before traveling.
- **Saved prices only** checks offers you record. Optional online checks contact a selected shop daily or weekly while Obsidian is open. Store pages can change or block lookups. Prices exclude tax and shipping.
- The extension reads the current page on request and remembers your vault name. Import links include the vault name and book or offer details. Chrome may load a cover preview from Amazon. The Firefox and Safari test builds skip the preview. Selecting Save cover art in Obsidian requests the cover from Amazon. Searches send the ISBN or search terms to the selected site.
- Reimporting a duplicate opens the existing note. It won't replace a missing cover. Back up **OpenShelf/Covers** and plugin **data.json** along with your notes.

## Send feedback

[Open a GitHub issue](https://github.com/ExploitedBlackDuck/obsidian-openshelf/issues/new) with your OS, Obsidian and OpenShelf versions, steps, expected result and actual result. Issues are public. Remove private notes, vault names, import links and identifying details from screenshots.

## Build and test

With Node.js 22 or later, run `npm ci --ignore-scripts`, then `npm test`. Run `npm run build` for the dependency-free build. Release only the root files `main.js`, `styles.css` and `manifest.json`. The matching numeric Git tag triggers tests and GitHub build attestations. Verify each file with `gh attestation verify FILE --repo ExploitedBlackDuck/obsidian-openshelf --source-ref refs/tags/0.9.6` before publishing.

Run `python3 ports/build.py` to generate the Firefox and Safari ZIPs in `dist`. With the test dependency above, run `node --test ports/check.mjs` for packaged popup tests. On macOS with Xcode, run `bash ports/build-safari.sh` for an unsigned local build check.
