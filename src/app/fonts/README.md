# Self-hosted fonts

These woff2 files replace `next/font/google` so the build never downloads fonts from
Google at build time (that download is what broke the Vercel build with
`Module not found: Can't resolve '@vercel/turbopack-next/internal/font/google/font'`,
see vercel/next.js#99114 and #97378).

- Geist, Geist Mono: Copyright The Geist Project Authors, SIL Open Font License 1.1 (OFL-Geist.txt)
- Noto Sans: Copyright The Noto Project Authors, SIL Open Font License 1.1 (OFL-NotoSans.txt)

They are the exact variable-font files Google Fonts served for these families (one file per
unicode-range subset). `../fonts.css` declares them with the same family names, unicode-ranges
and CSS variables (`--font-geist-sans`, `--font-geist-mono`, `--font-noto-sans`) that
`next/font/google` produced, so rendering is unchanged. Noto Sans is one variable file per
subset covering weights 400-800 (the weights the app used).
