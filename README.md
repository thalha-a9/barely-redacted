# Barely redacted

**Drop in a PDF. Watch the black boxes come off.**

Try it: **[thalha-a9.github.io/barely-redacted](https://thalha-a9.github.io/barely-redacted/)**

![A memo with its black boxes removed and the hidden words shown in blue](docs/screenshot.png)

People hide words in a PDF by drawing a black box over them. Often the words are still in the file, and
anyone can copy them out. This page shows you what is still there, then makes a copy that is safe to send.

It is one HTML file. Open [dist/index.html](dist/index.html) in a browser, online or not. There is nothing to
install, and your PDF stays on your device: the page carries a rule that makes the browser block every
request it could make.

## What it finds

- words under boxes of any colour, images, and stamps or squares added as comments
- white, see-through and black-on-black text
- text on layers that are switched off, and text past the edge of the page
- hidden text behind a scan, where the picture is blacked out and the words are not
- older versions of the document, still saved inside the file

It also lists comments, attached files and the author name.

## How it works

Most checkers look for black rectangles. This one does not care what does the hiding. It works out where the
file puts each letter, then looks at the finished picture. If the file has a letter there and the picture is
one flat colour, the letter is hidden.

**Make a safe copy** turns each page into a picture, so there is nothing underneath, no layers and no history.
Then it checks its own copy, and gives it to you only if it finds no text at all. The price is that you cannot
search or select text in the copy.

## Tested

- 16 ways of hiding text: each must be found word for word, and each safe copy must come back empty.
- 10 honest pages in 3 typefaces, such as white headings on black and yellow highlights: no false alarms.
- The finished page at phone size: it opens a file, saves a copy, and cannot reach the network.
- The test files of [x-ray](https://github.com/freelawproject/x-ray), a Python tool that finds rectangles over
  text. Everything x-ray reports on them is found here too. The opening quote mark beside a box can be lost.
- 452 difficult PDFs from the PDF.js project, to see that a broken file gives a message and not a frozen page.

## What it cannot do

- **A clean result is not a promise.** It cannot see words that were turned into shapes, words under a photo with
  a lot of detail, or letters too small to judge.
- **It can be wrong on patterns.** Boxes filled with stripes give loose letters. So can the hidden text of a scan
  when it does not line up with the picture.
- **A good redaction can still leak.** The width of a box can give away a short name. That is
  [real research](https://petsymposium.org/popets/2023/popets-2023-0069.php), and this page does not measure it.
- Files with a password must be saved without one first.

Use it on your own files, and on files you are allowed to read.

## Build

```
npm install
npm test        builds dist/index.html, then runs every test
```

MIT license. It contains PDF.js and Libre Franklin, see [THIRD-PARTY.md](THIRD-PARTY.md).
