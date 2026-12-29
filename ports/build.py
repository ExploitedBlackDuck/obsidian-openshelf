"""Build unsigned Firefox and Safari test packages using Python 3.9+."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED, ZipInfo
import json

root = Path(__file__).resolve().parents[1]
src = root / "extension"
out = root / "dist"
out.mkdir(exist_ok=True)
for target in ("Firefox", "Safari"):
    meta = json.loads((src / "manifest.json").read_text())
    meta["icons"] = {"512": "icon.png"}
    meta["action"]["default_icon"] = "icon.png"
    if target == "Firefox":
        meta["browser_specific_settings"] = {"gecko": {
            "id": "openshelf@exploitedblackduck.github.io", "strict_min_version": "142.0",
            "data_collection_permissions": {"required": ["none"]}
        }}
    # Browser extensions use the promise-based WebExtensions namespace.
    popup = (src / "popup.js").read_text().replace("chrome.", "browser.")
    # Keep the cover ID for explicit download in Obsidian without sending
    # a preview request from the browser. No image is fetched by these ports.
    start = popup.index("  if(cover){")
    end = popup.index("  result.vault=", start)
    popup = popup[:start] + popup[end:]
    popup = "\n".join(line for line in popup.splitlines()
                      if "document.querySelector('#cover')" not in line) + "\n"
    # Keep navigation synchronous with the click for external URL handling.
    popup = popup.replace("location.href=link.value;", "window.location.assign(link.value);")
    popup = popup.replace("location.href=refresh();", "window.location.assign(refresh());")
    popup = popup.replace("Copy failed. Try Review in Obsidian.",
                          "Open Show import link and copy the link manually.")
    html = (src / "popup.html").read_text()
    html = html.replace("Amazon.com &nbsp;", target + " · Amazon.com &nbsp;")
    payload = {n:(src / n).read_bytes() for n in ("capture.js","price.js")}
    payload.update({"manifest.json":(json.dumps(meta,indent=2)+"\n").encode(),
                    "popup.js":popup.encode(),"popup.html":html.encode(),
                    "icon.png":(root/"ports/icon.png").read_bytes(),
                    "LICENSE":(root/"LICENSE").read_bytes()})
    package = out / ("OpenShelf-" + target + "-" + meta["version"] + ".zip")
    with ZipFile(package,"w") as z:
        for name, data in payload.items():
            z.writestr(ZipInfo(name),data,compress_type=ZIP_DEFLATED)
    print(package.name)
