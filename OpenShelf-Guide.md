# OpenShelf for Obsidian

OpenShelf keeps a book list in your Obsidian vault. You can track what you own, plan your reading and compare a library copy with a bookstore offer. Start with the ten fictional books. You can try them without a browser extension or an Amazon account.

## Install the desktop beta

1. Back up your vault. Download **main.js**, **manifest.json** and **styles.css** from [Release 0.9.6](https://github.com/ExploitedBlackDuck/obsidian-openshelf/releases/tag/0.9.6). Skip the source archives.
2. Create the folder `.obsidian/plugins/openshelf` in your test vault. Put all three files directly inside it. On a Mac, press **Command + Shift + .** in Finder to show hidden folders.
3. Open **Settings → Community plugins** in Obsidian. If you trust the code, enable community plugins for this test vault and turn on **OpenShelf**. Restart Obsidian if the entry is missing.
4. Press **Command + P** on Mac or **Ctrl + P** on Windows. Search for **OpenShelf** and choose **Open library**.

Already using OpenShelf? Disable it first. Replace only main.js, styles.css and manifest.json. Keep data.json, your notes and your covers. Enable the plugin again.

### Upgrading to 0.9.6

OpenShelf looks for book notes in **OpenShelf** and its subfolders. It remembers books you move out while the plugin is active. If you moved a book before upgrading or while the plugin was off, open its note and run **OpenShelf → Link or unlink this book outside OpenShelf**. This restores the book to the library and price checks. Repeat to unlink it. The note stays in place.

To copy a bookstore address, choose **Select link**, then press **Command+C** or **Ctrl+C**. The plugin no longer writes to your clipboard. The separate browser extension still offers manual import by copying a link.

## Try three things in Sample books

An empty library starts with the samples. If you already have books, choose **Sample books** in the toolbar. Sample edits disappear when you leave. They don't create notes or count toward your goals.

### 1. Find a class book you already own

Choose **To read**. You'll see four books. Select **Purchased** to see the three you own. Select **Art History**. Only *Forms of Light* remains. A shelf tells you where you are in a book. Purchased tells you whether you own it.

### 2. Find a book when you remember only one word

Choose **Clear All**. Type `garden` in the search box. You'll see *The Garden Path*. Clear All also removes the search. If a filter is gray, no book matches that combination.

### 3. Mark the halfway point

Choose **Clear All** and open *The Quiet Atlas*. Change **Current page or %** from 137 to 164. Leave **Total pages** at 328. Choose **Save**. You should see 50%. For an ebook, try **Track by → Percentage** and enter 50.

Choose **My library** when you're ready to save your own books. The next examples use your personal library. You can return to **Sample books** at any time.

## Save a book

### 4. Add a book by hand

Choose **Add book**. Enter the title and author. For example, try *The Secret Garden* by Frances Hodgson Burnett. Copy the ISBN from your copy if available. Choose **Save & find bookstores**. Open the cover and set **Shelf** to **To read**. Check **Purchased** if you own it. Choose **Save**.

An ISBN identifies an edition. A hardcover and paperback can have different numbers. Use the 13-digit number on your copy when comparing prices.

### 5. Bring in a book from Amazon.com

[Chrome extension (ZIP)](https://github.com/ExploitedBlackDuck/obsidian-openshelf/releases/download/0.9.5/OpenShelf-Chrome-0.2.1.zip) · [Firefox extension (ZIP)](https://github.com/ExploitedBlackDuck/obsidian-openshelf/releases/download/0.9.5/OpenShelf-Firefox-0.2.1.zip) · [Safari extension (ZIP)](https://github.com/ExploitedBlackDuck/obsidian-openshelf/releases/download/0.9.5/OpenShelf-Safari-0.2.1.zip)

### Install your browser extension

Choose one ZIP above and extract it to its own folder. Use a test profile where available.

- **Chrome**. Open `chrome://extensions`, turn on **Developer mode** and select **Load unpacked**. Choose the folder containing `manifest.json` and `popup.html`. Keep it in place.
- **Firefox 142 or later**. Open `about:debugging#/runtime/this-firefox`, choose **Load Temporary Add-on** and select the extracted `manifest.json`. Firefox removes this temporary installation on restart. [Mozilla instructions](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/).
- **Safari on Mac**. In **Safari → Settings → Advanced**, show features for web developers. In **Settings → Developer**, select **Add Temporary Extension** and choose the extracted folder. Review the unsigned extension prompt. Confirm OpenShelf is enabled under **Extensions**. Safari removes it when you quit or after 24 hours. If the option is missing, use manual entry. [Apple instructions](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension).

Only load extensions whose source you trust. The Firefox and Safari packages are for testing. They don’t include a signed installer. OpenShelf 0.9.6 is desktop only.

### Save a book from the browser

1. Open a book's Amazon.com page. Select the edition you want. Open the OpenShelf extension.
2. Check the title, format and ISBN. Enter the exact vault name shown in Obsidian. For example, if your vault folder is **Reading Lab**, enter **Reading Lab**.
3. Choose **Review in Obsidian**. If your browser asks, choose **Open Obsidian** once. You can leave **Always allow** unchecked.
4. Review the details. Turn on **Save cover art** if you'd like a local JPEG. Choose **Save & find bookstores**.

Look in **OpenShelf/Wishlist** for the Markdown note and **OpenShelf/Covers** for the downloaded image. Changing shelves updates the note in place. A repeat import opens the existing note and leaves its artwork alone. Changing the ISBN during review drops the original Amazon link and art. Capture the correct edition again if you need its cover.

## Read and study

### 6. Plan a reading assignment

Open a saved book. Choose **Reading** and enter **History 201** in **Course**. Set page 85 of 320. Set **Read by** to the day you want to finish and save. If you have five days including today, that's 235 pages left, or 47 per day. Use **Deadlines** to find dated books. Choose **Stats**, enter 24 in **Annual book goal** and choose **Save goal** to aim for two books per month.

### 7. Keep a passage with the book

Open a cover and choose **Highlight**. Try a study note such as “Compare the two maps before class.” Enter **p. 85** as the location. Choose **Save to book note**. Reopen the book and choose **Open note** to find your entry.

## Borrow before buying

### 8. Add your library and record a loan

Choose **Libraries**. Enter **Welles Turner Memorial Library** and paste this catalog address.

`https://glastonbury.lcicatalog.org/search?query={query}&searchType=everything&lang=en`

Choose **Add library**, then **Prefer**. Add as many catalogs as you like. For another library, search its website for `garden`. Replace that word in the results address with `{query}`. A homepage link works too, but you'll need to type your search there.

Open a saved book and choose **Stores & prices → Borrow from a library**. Use ISBN for the same edition or title for other editions. **Check availability** supports Welles Turner and Avon Free Public Library. Other libraries open for manual searches. Confirm the branch and edition with the library before traveling.

After checkout, open the cover and expand **Library availability & borrowing**. Select the library, choose **Borrowed**, set **Return by** and save. Look under **Loans & holds**. After returning it, clear the record with **No library record** and save. OpenShelf doesn't place holds or renew loans.

## Compare prices

### 9. Try a neighborhood bookstore

In OpenShelf settings, add one bookstore per line. Replace the sample name and address below with your shop's name and HTTPS search address.

`My shop | https://example.org/search?q={query}`

Open **Stores & prices** on a saved book. Choose the shop to search. An “available to order” result doesn't promise a copy on the shelf.

### 10. Record an offer

For a book with an ISBN, choose **Add price**. Try **17.75** in USD. Choose the condition and availability, then **Save price**. Use **Compare saved prices** to compare like conditions. Add tax and shipping yourself.

You can also choose **Paste a bookstore listing** and **Review price**. Use text with one matching ISBN and one clear price. On supported River Bend or RJ Julia book pages, open the extension and choose **Review price in Obsidian**. Check the edition, condition and stock before saving.

### 11. Watch for a lower price

In **Stores & prices**, choose **Set a price alert**. Enter **18.00** in **Target in USD**. Keep **Saved prices only** and choose **Save alert**. If an available new copy was $21 and you save a new price of $17.75 for that same offer, it qualifies. Existing prices set the starting point. Rentals and out-of-stock offers don't qualify.

Choose **Alerts → Preview alert** to see an example. Saved prices only doesn't check websites. Reminders prompt you to review prices. Optional experimental online checks contact one selected store daily or weekly while Obsidian is open. A store can decline a check. Use **Review prices** to check manually.

## If something doesn't work

- **The browser didn't open Obsidian.** Choose **Copy for manual import**. In Obsidian's command palette, run **OpenShelf → Import copied book**. This also works for price links.
- **A book seems missing.** Check the vault name, choose **My library** and select **Clear All**.
- **A price won't import.** Compare the ISBNs. Check for multiple prices in the listing. Enter the amount by hand if necessary.
- **A feature is missing.** Leave Sample books. For edition-specific prices and alerts, open a saved book with an ISBN.

## Privacy and feedback

The extension reads the active page when you ask and remembers your vault name. Import links include that name and book or price details. Chrome can load a preview from Amazon. Firefox and Safari skip previews. Saving a cover in Obsidian contacts Amazon. Store and catalog searches share the ISBN or search terms with the site. Back up your notes, covers and plugin data.json together.

Report feedback in [GitHub Issues](https://github.com/ExploitedBlackDuck/obsidian-openshelf/issues/new). Issues are public. Include your operating system, Obsidian version, OpenShelf version, steps, expected result and actual result. For example, “On 0.9.5 I chose To read and Purchased in Sample books. I expected three books and saw two.” Remove vault names, import links and private notes from screenshots.
