CARD UNIVERSE TRANSLATIONS (6.9.0)

How the app is translated
- locales.js (loaded first on every page) picks the language, loads lang/<code>.js and translates
  text and pop-ups (alert/confirm/prompt) as the page changes. Elements with data-no-translate or
  data-user-text (player names, chat) are skipped.
- English text is the key. Numbers in a key match any numbers ("3 cards" matches "5 cards").
  Keys with {0}, {1}… are patterns; plural forms use {0|one:#…|few:…|many:…|other:…}.
- Text built from pieces is split on " · ", " — ", " – ", " + ", new lines and sentence ends,
  and each piece is translated.

Files here
- cat.json            every English string found in the app (id + key).
- out/cNN*.txt        translations by catalog id:  "@lang" line, then "id<TAB>translation".
- out/xNN.txt         extra keys:  "#English key" line, then "lang<TAB>translation" lines.
- build.cjs           checks placeholders and writes lang/<code>.js. Run: node dev/i18n/build.cjs
- extract.cjs/ext2.cjs  re-scan the source for English strings (writes cat.json).
- gaps*.cjs, lessoncheck.cjs, i18nkeys.cjs  coverage checks.
- tt.cjs              prints live translations: serve the repo on 127.0.0.1:8080, then
                      printf 'Text\n' | node dev/i18n/tt.cjs de,fr

To fix or add a line: add a block to a new out/xNN.txt and run build.cjs.
Russian also keeps the older dictionary in i18n.js; build.cjs merges it in.
