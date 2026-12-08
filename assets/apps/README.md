# Store screens

Small copies of each founding app's iPhone screenshots from its App
Store listing, used as the app's cover on /apps/, its own page, and the
home page (`shotsOf` in `assets/apps-lib.js`), so every app is shown on
the same device. `node tools/app-shots.mjs` fetches them again from the
listings, 600 pixels wide, and rewrites the table below.

| File | Source |
|---|---|
| archive-watch-1.webp | Archive Watch, App Store (id6776697407), iPhone screenshot 1 |
| archive-watch-2.webp | Archive Watch, App Store (id6776697407), iPhone screenshot 2 |
| tidbits-trivia-1.webp | Tidbits Trivia, App Store (id6782202277), iPhone screenshot 1 |
| tidbits-trivia-2.webp | Tidbits Trivia, App Store (id6782202277), iPhone screenshot 2 |
| bsky-dreams-1.webp | Bsky Dreams, App Store (id6760909675), iPhone screenshot 1 |
| bsky-dreams-2.webp | Bsky Dreams, App Store (id6760909675), iPhone screenshot 2 |
| ear-drama-1.webp | bhwilkoff/Ear-Drama `build/store-shots/final/iphone/01-hear-and-make.png`, the App Store set for 1.0.133. Ear Drama is live now (Apple marked 1.2.13 ready for distribution on December 7, 2026), but these have not been fetched again from its listing yet. |
| ear-drama-2.webp | bhwilkoff/Ear-Drama `build/store-shots/final/iphone/02-play-and-record.png` |
