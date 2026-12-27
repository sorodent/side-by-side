# Side by side

A shared board for two people, so someone who knows a subject can help a friend reach a goal without sitting beside them.

The mentor sets the path: what to learn, in what order, and what "done" means. An AI chat does the teaching. The learner works through it at their own pace, and both can see how it is going.

![The board, with videos on the left, goals on the right, and two overlapping circles showing what each person has left to watch](docs/screenshot.png)

## What it does

- **Videos.** A YouTube link you add goes to the other person. They mark it To watch, Watching or Finished. If they note where they left off, the link reopens there.
- **Goals.** Set one for both of you, for yourself or for the other person. Break it into steps, with an optional due date. Progress shows who did which step.
- **AI prompts.** A goal can hold two prompts to copy into any AI chat: one to learn the subject and one to check the work.
- **Links and notes.** Anything else you paste into the box at the top is kept here.
- **Everywhere.** Search, edit, undo a delete, light and dark themes, and a phone layout.

## Use it for any goal

It suits anything one person can guide and another can practise: passing an exam, learning an instrument or a language, getting fit, a first coding project, a career change.

To set up a path:

1. Add one goal for each stage, in order, and set it for the other person. Three to eight stages is plenty.
2. In the details, say why the stage matters and finish with "Done when: …", so they can tell for themselves.
3. Add steps that are things to do, not only things to read or watch.
4. Share a video or two for each stage, and say why each is worth watching.
5. Add the two AI prompts with **Edit**.

These prompts are a starting point. Replace the words in brackets.

**To learn it**

```text
Be my [subject] tutor. I am a complete beginner. Use plain words and short messages.
Teach me [topic] one part at a time, and wait for my reply before you go on.
After each part, ask me to explain it back or try it, and correct me.
If you are not sure about a fact, say so.
```

**To check the work**

```text
Act as an experienced [role] who is mentoring me. My goal was: [what "done" means].
Look at my work below. Tell me what is strong, what is weakest and why.
Don't rewrite it for me. Ask me questions so I can fix it myself.

My work:
[paste here]
```

AI can be wrong, so the learner should check facts that matter, and the mentor should still look at the finished work.

## Run your own board

Side by side is a [Claude](https://claude.ai) artifact. Claude provides the sign-in and the database, so there is no server to run and no API key to set. Opened anywhere else, the page loads but cannot save.

1. Publish `index.html`, `style.css`, `app.js` and `logic.js` as one artifact, with the `db` and `user` capabilities turned on. In Claude Code, you can ask Claude to do this.
2. Open the artifact, type your name and select **Join**.
3. Use **Share** to invite the other person as an **Editor**. They need a Claude account. With view access they can look but not change anything.

Check who has access in **Share** before you add anything private. If the artifact is public, anyone signed in with the link can read the board.

## Development

It is plain HTML, CSS and JavaScript, with no dependencies and no build step. The tests need Node 22.

```sh
nvm install
npm test
```

| File | What is in it |
| --- | --- |
| `index.html` | Page structure and forms |
| `style.css` | Layout, colours and themes |
| `app.js` | Drawing, events and saving |
| `logic.js` | Functions that don't touch the page, such as reading links and sorting |
| `logic.test.js` | Tests for `logic.js` |

Each item is one document in the artifact's database, in one of four collections: `people`, `videos`, `goals` and `notes`.

## Limits

- A board holds two people.
- YouTube titles, thumbnails and playback don't load inside the page. Type a few words beside a link to give it a title.
- Progress is marked by hand. The page can't see what someone watched on YouTube.
- AI prompts are copied and pasted. The board doesn't talk to an AI itself.
