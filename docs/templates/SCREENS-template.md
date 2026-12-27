# What each screen is for

One section for each screen, written before the screen is built or changed. It says who uses each thing on the screen, what
they came to do, and how often. A change to a screen does not merge without it (`fleet-plugin/kit/policy/MERGE-POLICY.md`).

- **Files** are the files that draw the screen, on every platform.
- **For** is what a person comes to the screen to do.
- **Element** is the thing as a person sees it. A set of like things, such as a shelf, is one row.
- **Who** is the person, in the moment they need it. "Users" is not an answer.
- **Came to** is what they wanted, not what the control does.
- **How often** is one of `most visits`, `many visits`, `some visits`, or `rarely`. Put the most used first. Something
  used rarely goes below the main thing on the screen, or off it.
- **Owner** stays empty, unless the owner ruled on that row. Then quote their words, with the date. The words must name the
  screen or the thing, and they are looked for in what the owner typed. Write a ruling down soon: a session's record is
  deleted after about a month, and this file is what lasts.

Copy this file to `docs/SCREENS.md`, and replace the example.

## Sing

Files: js/sing.js
For: pick a song and sing it with other people

| Element | Who | Came to | How often | Owner |
| --- | --- | --- | --- | --- |
| Today's song | someone with a few minutes | sing something without choosing | most visits | |
| Songs | someone with a song or a group in mind | find a song for the voices they have | many visits | |
| The code, and Join | someone a friend sent a code | join that friend's song | rarely | |
