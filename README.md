# Realtor OS

Private follow-up CRM for The Modern Real Estate Group. Installs on iPhone and Mac like an app.

- **This repo holds only the app's code. It holds no contacts.** Your contacts live in your own Supabase database (Canada Central), behind a login.
- Never put a `service_role` key, a database password, or a backup file in this repo.

## One-time setup (about 15 minutes)

### 1. Database (Supabase)
1. supabase.com > New project. Region: **Canada (Central)**. Save the database password in your password manager. You will not need it again.
2. SQL Editor > New query > paste all of `supabase/schema.sql` > Run. It should say "Success".
3. Authentication > Sign In / Providers > Email: turn **Allow new users to sign up** OFF. (Users you add yourself in step 4 still work.)
4. Authentication > Users > Add user > Create new user. Your email + a strong password. Tick **Auto Confirm User**.
5. Project Settings > API Keys: copy the **Project URL** and the **anon / publishable** key.

### 2. Connect the app
Open `config.js`, replace the two placeholder values with the URL and anon key, save. (The anon key is meant to be public. Your login and the database rules protect your data. Never paste the `service_role` key.)

### 3. Publish (GitHub Pages)
Repo > Settings > Pages > Source: **Deploy from a branch** > Branch: `main`, folder `/ (root)` > Save. After about a minute the site is at `https://<your-github-name>.github.io/closing-desk/`.

### 4. Install it
- **iPhone:** open the link in **Safari** > Share > **Add to Home Screen** > Add. Open it from the new icon and sign in once.
- **Mac:** Safari > File > **Add to Dock**. (Chrome: install icon in the address bar.)

### 5. Bring your contacts in
More > **Restore a backup** > choose your `closing-desk-backup-....json`. Goals and closed deals come back with it.

## Everyday use
- Home (v2.9): Today’s five (the next person on top with Call, WhatsApp and Log), then Also today (one task list), then the rest. Log with Talked / Messaged / No answer / Later to set the next date. After five are logged it shows Five done, with a link to everyone still due. Clients has Leads on top, then Due today as a slim list (name, type, status). Tap a row to open the action window.
- Phone and laptop stay in sync live.
- If the connection drops, you see your last saved copy. Changes don't save until it's back, and the app tells you.
- The database copies everything each night (`supabase/backups.sql`): the last 14 nights, plus one a month for three months. Settings > Backup shows the last one and downloads any night. The copies live in the same database, so also use **Download backup now** sometimes and keep that file somewhere private. It includes your notes.
- Every release must change `CACHE` in `sw.js`: pages open from the saved copy first.

## Home and the look (v2.0, Home redesigned in v2.9)
- **Home** (`home.html`) always opens first, also after signing in. Order on a phone: date and refresh, theme and settings buttons; the app name, the day's affirmation with the name in it (`affirm.js`: 84 lines from the pillars and the goals in Settings), then the reached / tasks / habits meters; the **New Year wishes** button; **Happening now**; **Five pillars**; **Calendar** (events and tasks in one list, two lines a row, with an add box); **People to reach** (up to five, a call button on each row, tap a name for the same box as on Clients); **Waiting** (dots by hot, warm, cold, stale); **2027 goals**; **In motion**; **Around the desk** (Builders, Ready to email, Apple Calendar) and **Progress details** (folded). Tablet shows two columns; a laptop (1180 px and up) shows the people on the left, pillars and calendar in the middle, and the summary cards on the right.
- Home reads the same data as the other pages and uses the same rules: `crm-core.js` has who is due, the order, and what Talked / Messaged / No answer saves (it mirrors `touch()` in `app.js`); `day-core.js` has today's plan tasks (it mirrors the Board's day plan); `tasks-today.js` has your tasks and the calendar events, and `tasks-all.js` (with `tasks-all.css`) builds the one Today list and the Task lists card that Home and Tasks > Today both draw. `pillars-data.js` holds the five pillars (week plans, daily habits, the Communication rules, closing lines and word budgets). The Five pillars card on Home and the Pillar habits row in Today read it; a missing file just hides them.
- Nothing new is stored. No new table, key or function. Logging a touch on Home saves through the same `patch_contact` call as Clients.
- **Bottom bar (6, since v2.1):** Home, Tasks, Clients, Pipeline, Email, Builders. Settings is the sliders button in the page header (and the last item of the left menu on a laptop). Tasks has the sub-tabs Calendar, Ideas, Pillars; today's list is on Home (since v2.16).
- **Look:** `ros.css` is loaded last on every page and only overrides the shared color names, so each page keeps its own layout. Dark is the default; light is warm paper. Home sets its own colors in `home.css` (dark green with champagne gold, or ivory with antique gold). Fonts are Sora and DM Sans.
- `dashboard.html` is now a redirect to Home.
- Not covered by tests here: a real iPhone or Galaxy Tab, the live GitHub Pages site, a real iCloud calendar and the live database. Everything else was run in a browser against a copy of the database.

## Board and navigation (v1.11)
- **One bottom bar on every page:** Board, Clients, Pipeline, Email, More. Clients has two views: *Due today* and *Everyone* (the old Lists).
- **Board** (`tasks.html`) is the home screen: Backlog | Today | Doing | Done. Plan, Ideas and Notes are the chips at the top. Ideas opens with a **Prospecting ideas** card (20 ways to find investors and estate buyers, filter by audience, Add to Today, Ask Claude for the plan), then the content ideas. The numbers page is `dashboard.html` (Board > All numbers, or More).
- Each card has small steps (about 2 minutes). Start opens one step at a time. Only one card can be Doing. Pushing the same task twice shrinks it to its first step.
- Steps live in `tasks-steps.js`: hand-written for the vague tasks, otherwise taken from the task's own sentences. Reach tasks list the people due in Clients, using the contacts and phone numbers you saved. Nothing is invented.
- Steps, Doing and push counts are saved in the same `os_docs` row (`main`) as the rest of Win the Day, so no new SQL is needed.

## Laptop and tablet layout (v1.11.1)
- One extra stylesheet, `wide.css`, loaded last on every page. Everything in it sits inside `min-width` media queries, so the phone layout (under 700px) is unchanged.
- **700 to 1023px** (tablet held upright, such as the Galaxy Tab S7 FE): the bottom bar stays. Content gets wider, the Board is a 2 by 2 grid, due cards and Everyone rows go two across.
- **1024 to 1359px** (tablet on its side, small laptops): the bottom bar becomes a slim left rail (icon over label). Four Board columns, each scrolling on its own.
- **1360px and up** (laptops, desktops): a full left sidebar with the Realtor OS name.
- Clients (Due today) has a `tdgrid` wrapper: the list on the left, the numbers panel on the right. On a phone it is just stacked, as before. The **Spotlight Card** (v2.14) shows one person large: from 1180 px it sits between the list and the numbers and a tap on a name fills it; below that the next person is a card on top and a row opens the box.
- The nav markup has a `.sb` brand block that only shows on wide screens. Each page's `<body>` has a class (`pg-clients`, `pg-board`, `pg-dash`) so wide.css can place the top buttons beside each heading.

## Email setup (v1.5, about 20 minutes, once)

**What it does.** You write one email, pick who gets it, and Realtor OS sends it from your own Gmail, one person at a time, at a safe speed. It never uses a BCC list. It stops by itself if Gmail says to slow down.

### The limits it follows
| Rule | Free Gmail | Google Workspace (paid) |
|---|---|---|
| Gmail's own limit (everything you send, 24 hours rolling) | about 500 | about 2,000 |
| Most this app will ever send in 24 hours | 200 | 500 |
| Your daily cap (you choose, default) | 100 | 100 |
| Warm-up (emails allowed on sending day 1, 2, 3, 4, 5, 6, 7) | 20, 30, 40, 60, 80, 100, 120 | same |
| Pause between emails | 20 to 45 seconds (Normal) or 45 to 90 (Gentle), random | same |
| Sending hours | 8 am to 8 pm (you can change) | same |
| Skip anyone emailed in the last | 30 days | same |

Your normal Gmail use counts toward Gmail's limit too, which is why the app stays far under it. If Gmail answers "rate limit", sending pauses for an hour, the cap is cut in half, and nothing is retried right away. Five rejected addresses in a row also pause everything. To use the paid limits later: Email settings > Gmail account type > Google Workspace.

### 1. Database (once)
Supabase > SQL Editor > New query > paste all of `supabase/email.sql` > Run. This lets the unsubscribe page mark a contact as unsubscribed, and nothing else. (A fresh database set up with the current `schema.sql` already has it.)

### 2. Google Cloud (once)
1. console.cloud.google.com > create a project (name it Realtor OS).
2. APIs & Services > Library > **Gmail API** > Enable.
3. APIs & Services > OAuth consent screen (Google Auth Platform) > User type **External** > fill in the app name and your email. Publishing status stays **Testing**. Add your own Gmail address under **Test users**.
4. Data access / Scopes: add `.../auth/gmail.send` and `.../auth/userinfo.email`. Nothing else.
5. Clients > Create client > **Web application**. Under **Authorized JavaScript origins** add `https://<your-github-name>.github.io` (no path, no slash at the end). Create. Copy the **Client ID** (not a secret).

### 3. In the app
1. Email tab > Set up email. Paste the Client ID. Fill in your name, brokerage line and **mailing address** (required by Canadian anti-spam law in every email).
2. Tap **Test unsubscribe link**. It must say Working.
3. Tap **Connect Gmail**. Google will say the app is not verified. That is expected for your own private app: Advanced > Go to Realtor OS (unsafe) > Continue, and tick the box that allows sending email.
4. Lists > Select > pick people > **Email consent** to record who agreed (see below).
5. Email > New campaign. Pick a starter or write your own, choose who, **Send a test to me**, then Start sending.

### Good to know
- **Keep the page open** while it sends (a laptop is best; a phone sleeps). The Google sign-in lasts about an hour, so tap Connect Gmail again when it asks.
- It waits by itself for the daily cap, your sending hours and Gmail's pause, as long as the page stays open. A big list simply takes several days.
- If the app is closed mid-campaign it stays put until you open it, tap Connect Gmail and Resume. Nothing is sent twice.
- If an email might or might not have gone out (network trouble), the app stops and lists it under "Not sure if these went out". Check your Gmail Sent folder and tell it which.
- Unsubscribes are saved on the contact. People can also use the Unsubscribe button Gmail shows; that one sends you an email, so mark them unsubscribed on their contact.

### Consent and the law (CASL), plain language, not legal advice
- Every person must be marked **Said yes** (express, does not expire), **Client** (about 2 years from the closing date) or **Asked me** (about 6 months from the day they contacted you). People without a mark are skipped. You are the one who has to prove it, so only mark people who truly fit.
- Every email carries your name, brokerage, mailing address and an unsubscribe link automatically. Unsubscribes must be honoured within 10 business days; here it is immediate.
- Check the brokerage line wording and your email content with your brokerage's compliance contact (RECA advertising rules). The app warns about words like "best", "#1" and "guaranteed".

## Tell Claude setup (v1.6, about 10 minutes, once)

**What it does.** A box at the top of Today. Type a quick note ("Met Harpreet at the show home, 403 555 0147, wants a 3-bed duplex in Airdrie under 550k, call her Friday") and Claude suggests what to save: a new contact, a note in a client's history, a follow-up date, a buyer profile, a change to a detail, a to-do, or an idea for your workspace. **Nothing is saved until you tap Apply.** Changes to details you already saved, and possible duplicates, start unticked.

**Where it runs.** Your note goes from the app to a small function in your own Supabase project, which asks Claude (Anthropic's API) and sends the suggestions back. The function never writes contacts. Your Anthropic key lives only in Supabase, never in this repo or the browser.

**Cost.** Each note uses Claude Opus 5.5 and costs roughly 2 to 5 cents, billed by Anthropic. The app shows the approximate cost on every note. Set a monthly limit in the Anthropic Console.

### 1. Database
Supabase > SQL Editor > New query > paste all of `supabase/tell-claude.sql` > Run. (Done 2026-11-03.) It adds three private tables: `inbox` (your notes), `tasks` (to-dos) and `requests` (workspace ideas).

### 2. Anthropic API key
1. console.anthropic.com > sign in > Billing: add a small credit balance and set a monthly spend limit.
2. API keys > Create key. Name it Realtor OS. Copy it (it starts with `sk-ant-`).
3. Supabase > Edge Functions > Secrets > Add new secret. Name: `ANTHROPIC_API_KEY`. Value: the key. Save. Never put this key anywhere else.

### 3. The function
Supabase > Edge Functions > Deploy a new function > Via Editor. Name it exactly `tell-claude`. Replace the sample code with all of `supabase/functions/tell-claude/index.ts` > Deploy. Then in the function's Settings, turn **Verify JWT with legacy secret** off and save: the function checks your sign-in itself, and the legacy check can reject sign-ins from Supabase's newer keys. (Deployed 2026-11-03.)

### 4. Turn it on
Tell Claude ships switched **off** (no box, no calls, no cost). In `config.js`, change `tellClaude: false` to `tellClaude: true`, commit, and open the app twice so it updates.

### 5. Try it
Open Realtor OS > Today > Tell Claude. The first note confirms everything works. If something is missing, the app says which step.

## Real Estate OS connection (v1.7)

Realtor OS is the source of truth for contacts, touches, consent, deals and the Reached counter. The Daily 3 Tasks page is the source of truth for the day's 3 tasks, notes, content ideas and the content calendar. They are linked two ways. Nothing here adds a server, a key or a database table.

**1. The Reached card (Today).** Shows how many contacts (not Dead) you have reached at least once, calls and messages today, mass emails today, and who is still to reach. Reached = a logged Talked, Sent a message, Call, Text, WhatsApp, Email, Meeting, Mass email, birthday wishes or home anniversary. No answer, Note and Added do not count. **Copy for Daily 3** copies one plain sentence of these numbers; paste it as a note in Daily 3 and Claude reads it as a scoreboard. **Open Daily 3** jumps to that page.

**2. Automatic copy (needs the Supabase connector in Claude).** `supabase/os-snapshot.sql` is one read-only SELECT with the same definition as the card. Claude runs it against this project and copies the single result row into the Daily 3 page, where it shows as a small Realtor OS card and can tick Task 1 when your logged calls and messages reach the number in the task. It only reads. It never writes to your contacts.

The card in app.js (`osStats`) and the SQL are tested to give identical numbers on the same data. If you change one, change the other.

## Updating the app
Change files in the repo, commit to `main`. Open the app twice (it updates in the background). If a phone seems stuck on an old version, close the app fully and reopen it.

## Today tab and Apple Calendar (v1.13)
- The Board page has a **Today** tab (`tasks-today.js`, hash `#today`). One list for today: Apple Calendar events (labelled Calendar), tasks you add (Added by you), and today's plan tasks from the Board (From Claude). Unfinished tasks from earlier days carry over with their date.
- Your tasks and the calendar link are saved in one `os_docs` row, id `today` (no new SQL). Calendar events themselves are never saved, only fetched.
- **Apple Calendar** has no sign-in for web apps, so it uses an iCloud *Public Calendar* link: Calendar > Calendars > (i) > Public Calendar > Share Link. Paste it on the Today tab. Anyone with the link can read that calendar.
- The link is read by the Supabase Edge Function `calendar-feed` (`supabase/functions/calendar-feed/`). It needs a signed-in user (JWT on), only talks to `*.icloud.com` over https, handles repeating, moved and cancelled events and all-day events, and returns just today's events in Edmonton time. Deploy: `supabase functions deploy calendar-feed`. No secrets needed.

## Builders (v2.1)
- **Builders** is the 6th bottom-bar button (`builders.html`). Tabs: Overview, Directory, Deals, Replies, Settings. Home shows a card when the monthly ask is ready or there is something to review.
- **Data:** three rows in `os_docs`: `bld` (builders, emails with sources, communities, monthly runs, settings), `bld-deals` (replies and deals), `bld-sum` (a tiny summary for Home). No new table. Saves merge between devices.
- **Email from Builders** uses the same Gmail sign-in and the same Email settings (name, brokerage, mailing address, phone, Google client ID). Builders never writes them. Nothing sends until you tap Send. Each email goes alone, with a random pause, inside your hours, under a daily limit.
- **One-time setup before the first send**
  1. Email settings: fill in your mailing address and phone (the law requires an address in every email). The Google client ID from the Email setup must be set.
  2. Google Cloud (same project as Email): Data access, add the scope `https://www.googleapis.com/auth/gmail.readonly`. It is a restricted scope. For one user the app can stay in Testing with you as a test user. Then use Connect Gmail again and accept reading.
  3. Reading replies and sending both need Gmail connected on the page you are on (the token is kept in memory only).
- **Reading replies with Claude (optional, off by default).** Without it, replies are read with simple rules (addresses, prices, dates, bedrooms) and you review them. To switch it on: add `ANTHROPIC_API_KEY` as a Supabase secret (the Tell Claude setup already does this), deploy `supabase/functions/parse-builder-reply` (verify JWT on), then set `builderParse: true` in `config.js`. Every value Claude returns is checked against the email text and dropped if it is not there.
- **Client PDF** is made on your phone or laptop with `vendor/jspdf.umd.min.js` (jsPDF 4.2.1, MIT). Nothing is uploaded.
- **Limits:** a mailbox cannot be proven to exist without sending. The app marks an address healthy only after a reply, and bad after a bounce. Replies are kept with their text for 90 days, then only the extracted details stay.
- Tested in a browser against a copy of the database with Gmail and DNS mocked. Not tested: a real Gmail send or read, real DNS, Claude reading with a real key, a real iPhone.

## 2027 MAP (v2.10)
- `map.html` (with `map.js`, `map.css`, `map-data.js`) is the yearly plan, opened from the 2027 goals card on Home ("Open the 2027 MAP").
- The plan, entered by Shivam on 2026-12-16: $220K gross = $170K residential + $50K commercial (first goal $200K). 24 residential deals at about $9,000: 6 listings and 18 buyers. 10 buyers are pre-con, and half of those (5, about $45K) pay in 2028. 24 x $9K = $216K written, minus $45K = $171K, rounded to $170K.
- Since v2.25 the page opens as a brain map: the gross goal in the centre and six branches (`branches()` in `map.js`) that fold. The curves are drawn in SVG from the bubbles' real positions. Progress and Month by month sit below it.
- Rhythm: 2 firm sales every month; a listing in Feb, Apr, Jun, Aug, Oct and Dec (1 listing + 1 buyer those months, 2 buyers the others).
- Progress comes from the deals you already record (Mark closed > Sold a listing / Helped a buyer), by closing-date month. Pre-con vs resale and commercial deals are not tracked per deal yet.
- Change the numbers in `map-data.js`. The page saves nothing except the **Use the MAP goals** button, which sets listings 6, buyers 18, year 2027 in your settings. New installs default to 6 and 18.

## WhatsApp wishes (v2.12)

- Home, then "WhatsApp wishes". Choose a language for each person on any device, then Send.
- Your Mac does the sending through its WhatsApp app. Open Start WhatsApp Sender on the Mac, sign in once, and keep the Mac on and unlocked.
- Every send request is signed with a code made on the Mac (`link.json` in the sender's folder) and typed once into each device (`cd.maclink` in localStorage). The Mac ignores unsigned, changed, old or repeated requests. Never store the code in the database or this repo. Signing out removes it from the device.
- Choices, messages and results are private rows in `os_docs` (`wishes`, `wishes-ask`, `wishes-mac`, `wishes-sent`, `wishes-need`, `wishes-words`). No new table is needed.
- It remembers how each person was written to (language, name in front, added words, occasion) in `style` inside the `wishes` row, and suggests it next time. Clear `picks` for a new occasion, never `style`, and change `OCCASION` in `wishes-core.js`. Test mode is not remembered.
- **Skip permanently** (v2.19): people who must never be messaged from here (other realtors, for example) are in `never` inside the `wishes` row, by contact id and number. Never clear it with the picks. Anything new that sends on WhatsApp, such as builder deals (PLN-021), must leave out everyone for whom `WISH.blocked(doc, contact)` is true. It does not affect Clients or the Email tab.
- **Not on WhatsApp** (v2.20): when WhatsApp says a number has no account, the Mac writes `why: "nowa"` in `wishes-sent`, goes on to the next person, and the app keeps them in `nowa` inside the `wishes` row (contact id and number). Like `never`, keep it when clearing the picks. A new kind of send must leave out `WISH.offWa(doc, contact)` too.
- Translation of typed words: deploy `supabase/functions/translate-wish` (same Anthropic key as Tell Claude), then set `wishTranslate: true` in `config.js`.

## Files
| File | What it is |
|---|---|
| `index.html`, `app.css`, `app.js` | The app screens and logic |
| `slide.js` | The left or right slide when you change tabs on a phone (v2.18). The animation itself is in `glass.css` |
| `health.js` | Time limits and safe retries for database calls, the problem report, and the new version notice (v2.17). Loaded before `supa.js` |
| `supa.js` | Everything that talks to the database (login, saving, live sync) |
| `gmail.js` | Google sign-in and sending through the Gmail API (builds the message, nothing else) |
| `email.js` | The Email tab: who may be emailed, daily cap, warm-up, pacing, pause/stop rules |
| `unsub.html`, `unsub.js` | The page a recipient opens from the unsubscribe link |
| `config.js` | Your Supabase URL and public key |
| `tasks.html`, `tasks.css`, `tasks.js`, `tasks-plan.js` | Win the Day (your daily 3 wins, notes, ideas, posts, and the Later list on the Plan tab for future tasks, saved as `later` in the os_docs document) |
| `tasks-today.js` | The Today tab (v1.13, reworked in v2.0): your tasks, plan tasks and the calendar in one list, with All / Calendar / Mine / Claude |
| `supabase/functions/calendar-feed/` | Reads an iCloud calendar link and returns one day of events, or up to 42 days for the Calendar tab (v1.13, v2.16) |
| `home.html`, `home.css`, `home.js` | Home (v2.0): the first screen |
| `map.html`, `map.css`, `map.js`, `map-data.js` | 2027 MAP (v2.10): the yearly plan and progress against it |
| `builders.html`, `builders.css`, `builders.js`, `builders-ui.js`, `builders-views.js`, `builders-data.js`, `builders-core.js`, `builders-pdf.js` | Builders (v2.1): directory, monthly ask, replies, deals, client PDF. `builders-core.js` holds the rules and has no browser code |
| `supabase/functions/parse-builder-reply/` | Optional: reads a builder's reply with Claude (v2.1, off until deployed and `builderParse` is true) |
| `vendor/jspdf.umd.min.js` | jsPDF 4.2.1 (MIT) for the client PDF |
| `ros.css` | The Realtor OS look (colors, buttons, cards, bottom bar), loaded last on every page |
| `crm-core.js`, `day-core.js`, `tasks-info.js` | Shared rules for Home: who is due and what a tap saves; today's plan tasks; plan task titles and descriptions |
| `flow.js`, `flow.css` | Tasks (v2.16): Calendar, Ideas and Pillars, and how an idea becomes a planned task |
| `board.js` | Drag and drop for the Pipeline boards (v2.16) |
| `dashboard.html` | Redirects to Home |
| `glass.css` | The glass look for every page: colours, glow, cards, floating bar. Loaded last |
| `launch.js` | Opens Home whenever the main address is opened; links that name a tab, and `?login`, stay on Clients |
| `osstats.js` | The one place the Reached numbers are counted, used by Today, Win the Day and the Dashboard |
| `tell.js` | The Tell Claude box on Today: saves your note, asks the function, shows suggestions, applies what you tick |
| `supabase/tell-claude.sql` | Tables for Tell Claude, run once |
| `supabase/functions/tell-claude/index.ts` | The Supabase function that asks Claude (holds no data, writes nothing) |
| `sw.js`, `manifest.webmanifest`, `icons/` | Makes it installable and able to open with a weak signal |
| `vendor/supabase.js` | supabase-js 2.117.3 (MIT), saved locally so the app does not depend on a third-party host |
| `supabase/schema.sql` | Database setup, run once (already includes `email.sql`) |
| `supabase/os-snapshot.sql` | One read-only SELECT of the Reached numbers, for the Daily 3 page (v1.7) |
| `supabase/backups.sql` | The nightly backup: table, function and schedule (v2.17) |
| `supabase/email.sql` | Only the email part of the setup. Run this one if your database was set up before v1.5 |

## What's inside (v1.7)
- **Reached card (v1.7):** on Today. How many contacts you have reached at least once, plus a link to Daily 3. See "Real Estate OS connection".
- **Tell Claude (v1.6):** a box on Today. Claude turns quick notes into suggested contacts, notes, follow-ups, buyer profiles, to-dos and workspace ideas; you apply what you want. See "Tell Claude setup".
- **Email (v1.5):** a tab for emailing many people through your own Gmail without getting blocked. See "Email setup" below.
- **Today:** goals, last-7-days strip, Moments this week (birthdays and home anniversaries), and the daily follow-up list.
- **Buyer profiles:** open a contact > Add buyer profile (budget, areas, home type, pre-approval, timeline). Lists > **Match buyers** finds who fits a home.
- **Bell (v1.4):** top right. Shows what changed in every release; the red number counts releases you have not opened.
- **Pipeline (v1.3, reworked in v2.16):** two boards with a Buyers / Sellers toggle. Buyers: Cold, Engaged, Searching, Under contract, Closed. Sellers: Cold, Engaged, CMA, Listed, Pending, Sold (Pending and Sold are stored as "Under contract" and "Closed"). A contact's **Type** (buyer, investor, seller) decides the board. Drag a card to move it (hold first on a phone; Shift + arrow keys on a keyboard); the drag code is `board.js`. Some moves open a pop-up: what the buyer wants, contract details with sub-tasks, the listing checklist, offers and waiver dates, closing with commission and costs. Extra deals for one client are kept on the contact in `more`. Closing records the deal for your yearly goal. Home prices accept short forms: 500 or 500k is $500,000, 1.2 is $1,200,000. "Needs a type" lists untyped leads.
- **Family (v1.2):** open a contact > Family. Add relatives with a relationship and birthday; their birthdays show in Moments.
- **Scorecard (More):** leads, meetings, deals and ad spend by source, with cost per lead.

## Releasing a change
1. Add an entry at the **top** of `RELEASES` in `app.js` (version, date, title, short plain-language bullets).
2. Set `APP_VERSION` to the same number.
3. Commit and push. The bell shows a red number on every device that has not opened that release yet.

## Not built yet
WhatsApp Business API and mass WhatsApp. The WhatsApp button uses click-to-chat with a prefilled message for now.
