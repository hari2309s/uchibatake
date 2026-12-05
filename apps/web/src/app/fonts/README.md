# Fonts

Shippori Mincho and Zen Kaku Gothic New (SIL Open Font License 1.1, see the
OFL files here), from github.com/google/fonts, cut down with fonttools'
`pyftsubset`:

- `*-latin.woff2`: Latin with accents, general punctuation, arrows and a few
  symbols (the Latin range in `../fonts.ts`).
- `*-jp.woff2`: Japanese punctuation, all kana, full-width forms, and every
  kanji found in `apps/web/src` and `packages/content/src`.

A kanji added to the copy later shows in the system's Japanese font until the
Japanese files are regenerated:

```sh
python3 -m venv /tmp/ft && /tmp/ft/bin/pip install "fonttools[woff]"
# add the new characters to jp-chars.txt, then for each font and weight:
/tmp/ft/bin/pyftsubset ShipporiMincho-Regular.ttf --unicodes="U+3000-303F,U+3040-30FF,U+FF01-FF5E" \
  --text-file=jp-chars.txt --layout-features='kern,ccmp,locl,vert,vrt2,palt' --flavor=woff2 \
  --output-file=ShipporiMincho-Regular-jp.woff2
```

`jp-chars.txt` lists the kanji and kana built into the subset; the unit test `fonts: every Japanese character in the copy is in the subset` (test/fonts.test.mts) fails when the copy uses one that isn't.
