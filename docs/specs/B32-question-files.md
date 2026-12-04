# B32: Files and links with a question (like Topmate's Priority DM attachments)

## What it does

A guest can attach files to their question (a CV, a screenshot, a document), and the host can answer with files and a link
(a recorded video or voice note, such as a Loom link) as well as, or instead of, text. Builds on B19.

## Guests

- The ask form has an optional file picker: up to 3 files, 5 MB each, checked in the browser first (count, size, type) so
  nobody pays and is then told a file was refused. The files go up right after the question is created, before payment, so
  the host sees them with the question. A file that fails to attach is reported on the question page, where it can be added
  again. A second press after closing Checkout doesn't upload them twice.
- The private page `/q/<token>` lists the guest's files and has an "Add a file" form while the question is waiting for payment
  or for an answer (up to 3 in all). Once answered, it shows the answer, the host's link and the host's files.
- `POST /api/question-files/<token>` (multipart `file`, same-origin) takes one file; it answers JSON to the ask form and
  redirects to the page for the plain form. `GET /api/question-files/<token>/<file>` serves the guest's own files, and the
  host's only once the question is answered.

## Hosts (Dashboard → Questions)

- Each question shows the guest's files (download) and, while it's open, "Add a file to your answer" (up to 3, each can be
  removed before sending) and an optional link next to the answer text. An answer needs text, a link or at least one file.
- `POST /api/host-question-files/<question id>` (multipart, signed-in owner, same-origin, not a server action so the 3 MB
  limit stays) and `GET /api/host-question-files/<question id>/<file>` (owner only, either side).

## Files

- Stored in Postgres (`question_files`) like product files, with the same allowed types (PDF, PNG, JPG, DOCX, XLSX, PPTX, ZIP,
  EPUB, MP3, TXT, CSV) and content checks against the extension. 5 MB each, 3 per side, 200 MB per host across all questions
  (files on questions that were never paid for don't count). Names are cleaned of slashes, quotes and line breaks.
- Always served as attachments with `nosniff`, a sandboxing CSP and `no-store`.
- When the job runner marks an unpaid question failed, its files are deleted. Files stay with answered and declined questions.

## Emails and webhooks

The host's new-question email has a "Files attached" row with the count (host's language). The guest's answer email shows the
link, says how many files are on their page and points the button there. The `question.answered` webhook gains
`answer_link`; `answer` is empty when the host answered with files or a link only.

## Not in this version

Voice recording in the browser, a follow-up thread, files in the API and MCP question listings, and removing a guest's file.
