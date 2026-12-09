# studythingy

Static study site: flashcards, multiple-choice quizzes and notes, grouped by subject. Plain HTML/CSS/JS, no build step. Liam makes sets with Claude Code from his own PDFs and notes, pushes, then runs `git pull` on the server.

- `index.html`, `style.css`, `app.js`: the whole app. Don't touch these when making a set.
- `content/index.json`: the list of subjects and sets (static servers can't list folders, so a set that isn't here doesn't exist).
- `content/<subject>/<set>.json`: cards and quiz. `content/<subject>/<set>.md`: notes (optional).
- `sources/`: Liam's PDFs and notes. Gitignored. Never commit anything from it.

## Making a set

When asked to make a set (e.g. "make a set on enzymes from sources/bio-ch4.pdf"):

1. **Read the whole source.** Only use what's in it. Don't pad with outside facts; if the source is thin, make a smaller set.
2. **Pick ids.** Subject and set ids are lowercase letters, digits and dashes (`biology`, `cell-structure`). Reuse the existing subject if there is one. A big chapter should be split into several sets of 15 to 40 cards, one per topic, rather than one huge set.
3. **Write `content/<subject>/<set>.json`:**

   ```json
   {
     "cards": [
       { "q": "What do ribosomes make?", "a": "Proteins, by translating mRNA." }
     ],
     "quiz": [
       {
         "q": "Where are proteins made?",
         "choices": ["Nucleolus", "Lysosomes", "Chloroplasts", "Ribosomes"],
         "answer": 3,
         "why": "Ribosomes translate mRNA into protein. The nucleolus makes ribosomes but not proteins."
       }
     ]
   }
   ```

   Cards:
   - One fact per card. The question should have exactly one right answer.
   - Answers short: a phrase or one or two sentences. Plain text only, no markdown.
   - Cover definitions, processes, differences between similar things, and anything the source flags as important or examinable.
   - No duplicate questions (progress is saved per question text).

   Quiz (`quiz` is optional, but include one, 8 to 15 questions):
   - Four choices. Distractors must be plausible: real terms from the same topic, common mistakes.
   - `answer` is the 0-based index of the right choice. Spread right answers across positions; don't make it always B.
   - `why` says why the right answer is right, and where useful why the tempting wrong one is wrong.
   - Avoid "all of the above" and "none of the above".

4. **Write `content/<subject>/<set>.md` notes** (optional, recommended): a revision summary, not a copy of the source. The site's renderer supports only: `##`/`###` headings, paragraphs, `-` or `1.` lists (no nesting), `**bold**`, `*italic*`, `` `code` ``, `>` quotes, pipe tables and fenced code blocks. No links, images or HTML. Don't use a `#` heading; the page already shows the set title.
5. **Add the set to `content/index.json`:** `{ "id": "<set>", "title": "Human-readable title" }` under its subject; add a new subject `{ "id", "name", "sets": [...] }` if needed. Keep sets in a sensible study order.
6. **Run `python3 check.py`.** It must print `✓ content OK`. Fix anything it reports.
7. **Commit** just the `content/` changes with a message like `Add biology/enzymes set`, and push if Liam asked to.

The `biology/cell-structure` set is an example. Remove it (files and its `index.json` entry) when Liam asks, or once he has real sets of his own and agrees.

## Previewing

`python3 -m http.server 8000` in this folder, then open http://localhost:8000. Opening `index.html` as a file won't work (the browser blocks loading `content/`).
