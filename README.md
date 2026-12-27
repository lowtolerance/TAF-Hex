# TAF-Hex

A standalone TAF binary editor for Node 24 and 26. Includes the MIT-licensed TAF runtime subset under vendor. No external runtime dependencies.

~~~sh
git clone https://github.com/lowtolerance/TAF-Hex.git
cd TAF-Hex
npm ci
npm start
npm start -- sample.bin comparison.bin
npm test
~~~

Use a real terminal of at least 40×13 cells. Both paths are optional. Starting without one opens an empty buffer. Files up to 8 MiB are edited in memory. Save As creates an exclusive new file and refuses to overwrite any existing path. Keep the source for comparison. Partial numeric entries are cancelled on navigation. The plus sign in the ASCII pane marks the append position.

| Key | Action |
| --- | --- |
| Arrows, PgUp/PgDn, Home/End | Move by byte, page, start or EOF |
| Tab, Insert, Delete | Switch numeric/ASCII, toggle insert, remove current byte |
| F1, F2 | Open file, save a new copy |
| F3, F4 | Find hex pairs or text prefixed with a double quote, next match with wrap |
| F5 | Replace the current match with a variable-length sequence |
| F6 | Jump to a hexadecimal offset |
| F7, Ctrl-D | Compare by offset, next difference. Blank path clears comparison |
| F8, Ctrl-N | Add or edit an annotation, cycle annotated offsets. Blank removes |
| F9 | Cycle hex, decimal and binary (2, 3 or 8 digits per byte) |
| Ctrl-E | Switch little/big-endian inspection |
| Ctrl-Z, Ctrl-Y | Undo and redo up to 256 edits |
| ? in numeric mode, F10 | Help, exit with discard confirmation |

Click the byte grid, ASCII column or footer with an SGR mouse. Different bytes are red. The reference byte and length are shown below the inspector. Comparisons align by byte offset, without realigning insertions. Notes are session-only, up to 64 per buffer, and never alter exported bytes. File prompts accept printable ASCII paths.

### Compact terminals

The bottom row keeps Open, Save, Help and Quit visible. Other commands reappear as complete labels when space permits. All function keys remain available. Press Ctrl-G for the full key list in either mode. In ASCII mode a question mark inserts the character. Escape leaves help without losing an unfinished number.

Below 40×13, editing pauses. Restore the window to finish work or confirm a discard. F10 can close a clean buffer. A partially entered prompt resumes on expansion or can be canceled with Escape.


## TAF 1.6 client support

Use `npm start -- --detect` at an interactive terminal to negotiate capabilities once.
Startup stays passive by default. Choose `--ansi` instead for keyboard-only CP437
or add `--keyboard-only` to disable pointer input. Add `--client-report` for a
redacted JSON report on stderr after exit. Use a literal `--` before filenames
matching options. Audio, file access and network permissions remain independent.
The vendored runtime source is pinned in `vendor/TAF-REVISION`. Embedded hosts
own their connection and should supply the scoped TAF app view directly.

### Local terminal settings

Pass `--bytes-per-second=2400` to give TAF an estimated **byte** budget per second. The session updates its suggested frame rate from actual writes and drain pressure. This is a rendering hint, not a transfer limit. `--reduced-motion` sets the caller's motion preference. Both work with passive `--ansi` and with opt-in `--detect`. Use `--` before literal filenames that resemble options. The offline terminal subset is pinned in [TAF-REVISION](vendor/TAF-REVISION).
