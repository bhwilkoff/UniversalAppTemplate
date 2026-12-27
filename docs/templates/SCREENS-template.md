# What each screen is for

One section for each screen, written before the screen is built or changed. It says who uses each thing on the screen, what
they came to do, and how often. A change to a screen does not merge without it (`fleet-plugin/kit/policy/MERGE-POLICY.md`).

- **Files** are the files that draw the screen, on every platform.
- **From** is what a person taps to get here: the names on the things, four words each at most, such as `Library > History`.
  The first screen says `open`.
- **For** is what a person comes to the screen to do.
- **Element** is the thing as a person sees it. A set of like things, such as a shelf, is one row.
- **Who** is the person, in the moment they need it. "Users" is not an answer.
- **Came to** is what they wanted, as they would say it to a friend, not what the control does. It finishes the sentence
  "I came here to". Three new readers are given it word for word and asked where they would tap, so it may not use a word
  that is on the control or say where to look. Commit it before the first reading: a goal that readers failed cannot be
  changed, only the screen can.
- **How often** is one of `most visits`, `many visits`, `some visits`, or `rarely`. Put the most used first. Something
  used rarely goes below the main thing on the screen, in the bar, or off the screen.
- **Owner** stays empty, unless the owner ruled on that row. Then quote their words, with the date. The words must name the
  screen or the thing, and they are looked for in what the owner typed. Write a ruling down soon: a session's record is
  deleted after about a month, and this file is what lasts.

Readers know what a newcomer knows: the device, how they got here, and what the app is in one line. That line is the
`description` in `manifest.json`, or else in `index.html`, as it stands on the main branch. Give the app one.

A quiet button with a plain name, in the bar, is enough for something rare. Do not add a line that explains it, and do not
make it larger, to pass a reading.

Copy this file to `docs/SCREENS.md`, and replace the example.

## Sing

Files: js/sing.js
From: open
For: pick a song and sing it with other people

| Element | Who | Came to | How often | Owner |
| --- | --- | --- | --- | --- |
| Today's song | someone with a few minutes | sing something without choosing | most visits | |
| Songs | someone with a group in mind | pick something that four friends can sing | many visits | |
| The code, and Join | someone a friend invited | sing with a friend who invited them | rarely | |
