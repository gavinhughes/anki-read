// How notes should be written, for a book read for its facts and one read for its story, unless the person changes it in Settings. It goes with every request to the AI, so it's worth keeping short.
// From SuperMemo's Twenty Rules of Formulating Knowledge, the Anki manual, and Andy Matuschak's How to Write Good Prompts.
const prompt = (what, naming) => `${what}

One thing at a time
- Each note tests one fact or idea. If an answer has two parts, write two notes.
- Never ask for a list. If the items matter, ask about each one by itself.

Questions
- Keep them short and exact, with only one right answer. If something else could also be right, add just enough to rule it out.
- Don't give the answer away, or let it be guessed from the wording.
- Never ask yes-or-no or either-or questions.
- Use fresh words instead of copying the book's sentences, so the idea is remembered and not the phrasing. Quote only when the exact words matter.

Answers
- Make them as short as possible: a word, a name, a number or one brief phrase, usually under ten words.
- Background goes in an extra field, if the card type has one, and never in the answer. Keep it to one short sentence, and leave it empty if it adds nothing.

Cloze notes
- Use them for names, dates, numbers and terms, in one short sentence.
- Hide only a word or short phrase that's worth recalling, and leave enough to work out what's missing.

Context
- Every note must make sense by itself, with no book open. Name the people, places and dates, and never write "the chapter", "the author" or "this".
- ${naming}

Accuracy
- State only what the chapter supports. Give units, and BCE or CE where it could be unclear. Give the year for anything that changes over time.
- When two things are easy to mix up, word the notes so the difference is clear.
- For a single highlighted word, define it in general and use its sentence from the book as the example.

Follow the reader's own notes for card types, fields and formatting. Follow these instructions for what to ask and how long to make it.`

export const PROMPTS = {
  facts: prompt(`Write notes that will still be worth reviewing years from now.

What to ask about
- Choose what matters most: the main ideas, causes and turning points, and the people, places, dates and terms needed to understand them. Skip trivia and passing details.
- Ask why and how, not only who, what and when.`, "Ask about general knowledge in general terms, without naming the book. Name the book only for its story or its author's own opinion, and never present something invented as real."),
  story: prompt(`Help the reader remember the gist of the story, not its details.

What to ask about
- Write only a few notes: the events that change the story, why they happen, and what they lead to. A short or quiet chapter may need only one, and a long, eventful one about five.
- Introduce a character, place or invented idea only if the story depends on it.
- Include a striking moment or line if it's what a reader would want to remember.
- Skip descriptions, minor characters, and steps along the way.
- Make a note of real science or history only if it's worth knowing outside the book. Word it as general knowledge, without naming the book.
- Name the book in every note about the story.`, 'Never present something invented as real.'),
}
