# Public information pages

Extract this update into the repository root, retaining all existing engine files, piece artwork and the Google verification HTML file. The updated server includes the Google verification route from the earlier instructions. If you made other manual server changes, merge them rather than overwriting them blindly.

Routes: `/`, `/rules`, `/strategy`, `/engine`, `/notation`, `/sitemap.xml`, `/robots.txt`.

All content pages are static HTML with individual titles, descriptions, canonical URLs and navigation. The canonical origin is `https://thue-morse-chess.onrender.com`. The homepage retains its existing gameplay JavaScript and CSS except for navigation styling and a structured-data URL. Existing API and engine routes are unchanged. No Dockerfile changes are necessary: the production Docker stage already copies the repository.

Run `npm test` before committing. After deployment, check all five public pages, your original Google verification URL and `/sitemap.xml`. In Google Search Console, use Sitemaps to submit `sitemap.xml`, and optionally request indexing of the five page URLs. Search engines determine indexing and rankings independently.

The strategy and notation examples were validated using the application's TPGN parser. The engine's approximate Elo labels are not calibrated Thue–Morse ratings. The strategy page describes a specific opening trap rather than claiming a solved opening theory.
