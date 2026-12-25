# EduSetu

[![CI](https://github.com/roshnidbth/EduSetu/actions/workflows/ci.yml/badge.svg)](https://github.com/roshnidbth/EduSetu/actions/workflows/ci.yml)

Free algebra, physics and economics lessons in English, Hindi, Bengali, Tamil and Telugu. They can be read aloud, they work without the internet, and nobody needs an account. *Setu* means bridge.

![Home page: a bridge between two pencils, with a sign for each of the five languages](docs/images/home.webp)

## What you can do with it

- **Learn from 15 short lessons.** Each one has an explanation, a picture you can change, a worked example and a quiz that explains its answers. You can switch the language in the middle of a lesson and keep your place.
- **Listen instead of reading.** The page reads itself aloud and marks the part it has reached. It says "x²" as "x squared" and "₹90" as "90 rupees".
- **Ask the study helper.** It finds answers in the lessons, solves equations step by step, and follows requests like "open light and optics" or "bigger text". You can type or speak.
- **Make the page fit you.** There are four text sizes, wider spacing, light, dark and high-contrast colours, and a switch for less movement. Everything also works with the keyboard alone.
- **Go offline.** The first visit saves the whole site on the device, in all five languages. That takes less than 1 MB.
- **Keep your progress.** Ticks, quiz scores and a daily streak are saved in the browser. An optional account brings them to other devices. It asks for a username and a password, but not for an email address.

![Four phones: a drawing in Tamil, the progress page in Hindi, an equation solved in Telugu with dark colours, and a lesson in Bengali with high contrast](docs/images/phones.webp)

## Quick start

You need [Node.js](https://nodejs.org) 22 or newer. No key, account or separate database is required. (Node.js 20 works too, but there `npm install` has to compile the database package, which needs a C++ compiler and Python.)

```bash
git clone https://github.com/roshnidbth/EduSetu.git
cd EduSetu
npm install
npm start          # then open http://localhost:3000
```

| Command | What it does |
|---|---|
| `npm run dev` | Starts the site and restarts it when the server code changes |
| `npm test` | Tests the lessons, the study helper and the server |
| `npm run test:browser` | Tests the whole site in the Chrome on your computer |
| `npm run lint` | Checks the code style |
| `npm run messages` | Shows what people sent through the contact page |

Accounts, progress and messages are kept in `data/edusetu.db`. The port and other settings are explained in [`.env.example`](.env.example).

The `public` folder is also a complete site of its own. On a host for plain files, everything works except accounts and the contact form.

## How it works

```mermaid
flowchart LR
    subgraph browser["In the browser, also offline"]
        direction TB
        L[Lessons in 5 languages]
        H[Study helper]
        V[Reading aloud]
        P[Progress]
    end
    browser <-->|accounts and messages| S[Express server]
    S --> D[(SQLite)]
    S -.->|optional| A[AI model]
```

The pages are plain HTML, CSS and JavaScript modules. There is no framework and no build step.

| Part | How it is done |
|---|---|
| **Lessons** | Text files in [`public/content`](public/content), one folder for each language. The order and the right answers are in one shared file, so they can't differ between languages. |
| **Study helper** | [`search.js`](public/js/search.js) cuts the lessons into short passages and scores them by the words they share with the question. Rare words and explained terms count more. [`solver.js`](public/js/solver.js) solves equations with exact fractions. Nothing leaves the device. |
| **Offline use** | A service worker ([`sw.js`](public/sw.js)) saves every file. If the connection breaks, the next page you open carries on where it stopped. |
| **Progress** | [`progress.js`](public/js/progress.js) only stores times, such as "finished at". Joining two devices keeps the newest time of each, so the order doesn't matter and nothing gets lost. The browser and the server share this code. |
| **Accounts** | [`app.js`](server/app.js) stores passwords as scrypt hashes, and login cookies and recovery codes as hashes too. Ten wrong passwords lock an account for 15 minutes. A recovery code replaces the usual "reset by email". |

### How well does the study helper find answers?

There are 20 questions for each language that a student might ask, plus some that the lessons don't cover. Half of them were used while adjusting the search. The other half was kept aside and measured afterwards:

| | Used for adjusting | Kept aside |
|---|---|---|
| The right lesson comes first | 49 of 50 | **46 of 50** |
| It says "not in the lessons" when that is true | 15 of 15 | **14 of 15** |

The search compares words. It doesn't understand a question, and the same author wrote the lessons and the questions, so expect a lower score with real students. `npm test` prints these numbers and every miss. The questions are in [`tests/questions.json`](tests/questions.json).

### Optional: explanations by an AI model

If you set `AI_BASE_URL` and `AI_MODEL`, people who are logged in can ask an AI model to explain an answer in other words. The model gets the question and the matching part of the lesson, but not the username. This is off at first. Before you use a company's model, check its rules about users under 18. Google's Gemini API, for one, doesn't allow it in services for them.

## Tests

- **`npm test`** checks that no translation is missing and that all numbers in quizzes and examples match the English text. It puts the solver's answers back into 729 equations, and joins progress from devices in every order. It also tries to break into the server: with addresses that lead to private files, requests from other websites, guessed passwords and old recovery codes.
- **`npm run test:browser`** opens every lesson in every language and moves every slider. It switches the server off and keeps learning. It does a lesson with the keyboard alone, looks for accessibility problems with [axe](https://github.com/dequelabs/axe-core) in light, dark and high-contrast colours, and checks that all pages fit on a small phone, even with the biggest text.

GitHub runs both for every change.

## Change or add a lesson

1. Edit the text in `public/content/<language>/`. A new lesson also needs an entry in `courses.json`.
2. Run `npm run fill-html` and `npm run cache-list`. They update the text inside the pages and the list of files for offline use.
3. Run `npm test`. It names every text that is missing, and every number that differs between the languages.

## Good to know

- The Hindi, Bengali, Tamil and Telugu texts were translated with AI. No native speaker has checked them yet, so corrections are very welcome.
- Reading aloud needs a voice for the language on the device. Many computers only have an English one. The site says so when a voice is missing.
- Browsers only save a site for offline use if it comes over https or runs on the same computer. Over plain http, for example on a school's own network, lessons and accounts still work.
- Voice typing only works in some browsers, such as Chrome. The browser may send the recording to the company that made it.
- It has been tested in Chrome and Edge. Current versions of Firefox and Safari should work too, but that hasn't been tried.
- Automatic checks find only some accessibility problems. The site hasn't been tried by people who use a screen reader every day.
- The AI explanations have only been tested with a stand-in for the AI server.

## Where it comes from

EduSetu began in 2025 as a hackathon project by a team of five, about learning tools that leave nobody out. That version used the [Mentor](https://bootstrapmade.com/mentor-free-education-bootstrap-theme/) template by BootstrapMade and a login form by [Colorlib](https://colorlib.com). All the code here is new. It keeps the name, the colours, the list of lessons and four of the team's pictures, which were made with AI.

The fonts are [Poppins](https://fonts.google.com/specimen/Poppins) and [Open Sans](https://fonts.google.com/specimen/Open+Sans) (Open Font License). The icons are from [Bootstrap Icons](https://icons.getbootstrap.com) (MIT licence).
