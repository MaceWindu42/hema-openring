// The words of the desk's Help: the things people want to do, how a
// tournament runs, stage by stage, a few words explained, and the three
// printable role cards. Kept here as plain data so the pages
// stay short and a test can check the words (no long dashes, every link a
// desk page).
//
// No server-only imports: used by pages in the browser as well.

export type Who = "desk" | "door" | "ring";

export const WHO: Record<Who, { label: string; where: string }> = {
  desk: { label: "Organiser at the desk", where: "the desk computer" },
  door: { label: "Volunteer at the door", where: "a phone or tablet at the check-in table" },
  ring: { label: "Scorekeeper at the ring", where: "the touchscreen at each ring" },
};

// "What do you want to do?": each answer opens the place that does it.
export const TASKS: { title: string; what: string; href: string }[] = [
  { title: "Set up the rings", what: "Step by step: how many, and a screen for each.", href: "/desk/rings/setup" },
  { title: "Add a division", what: "One competition, asked one question at a time.", href: "/desk/divisions/new" },
  { title: "Make or change the rules", what: "What each hit scores and when a match ends.", href: "/desk/settings?tab=rules" },
  { title: "Add fighters", what: "One by one, or from a spreadsheet.", href: "/desk/fighters" },
  { title: "Check people in", what: "Tick people off as they arrive.", href: "/desk/check-in" },
  { title: "Make the pools", what: "Open a division and follow its steps.", href: "/desk/divisions" },
  { title: "Run a ring", what: "Print the scorekeeper's card: scoring is done on the screen at the ring.", href: "/desk/help/cards" },
  { title: "Fix a wrong score", what: "Find the match and press Reopen. It goes back to its ring.", href: "/desk/matches" },
  { title: "Show the scores", what: "On a TV, or on people's own phones.", href: "/desk/rings" },
  { title: "Back up", what: "Download a copy of everything to a USB stick.", href: "/desk/settings?tab=backup" },
];

export const WORDS: { word: string; means: string }[] = [
  { word: "Division", means: "One competition, such as the women's longsword, with its own entrants and results." },
  { word: "Pool", means: "A small group in which everyone fights everyone else once." },
  { word: "Round robin", means: "A division that is one pool of everyone, with no knockout after it." },
  { word: "Bracket", means: "A knockout tree: the winner of each match moves on and the loser is out." },
  { word: "Seed", means: "A number saying how strong a fighter is expected to be, 1 being strongest, used to keep the strongest apart." },
  { word: "Bye", means: "A free pass to the next round when the bracket has more places than people." },
  { word: "Afterblow", means: "A hit made back straight after being hit." },
  { word: "Double", means: "Both fighters hit each other at the same time." },
  { word: "Ring-out", means: "A fighter steps outside the fighting area." },
  { word: "Rule set", means: "The saved rules of a division: what hits score, and when a match ends." },
  { word: "Event code", means: "The short code a ring screen asks for, so that only your screens can record scores." },
  { word: "Scorekeeper", means: "The person at a ring who records what the referee calls, and the screen they use for it." },
  { word: "Scoreboard", means: "The screen facing the fighters that shows the score and the clock." },
  { word: "Ring station", means: "A small computer with a screen that sits at a ring and runs its scorekeeper." },
];

export interface Stage {
  id: string;
  title: string;
  // What happens, in a sentence or two.
  what: string;
  who: Who[];
  // Where in OpenRing, as desk pages.
  where: { label: string; href: string }[];
}

export const STAGES: Stage[] = [
  {
    id: "setup",
    title: "Set up",
    what: "Before the day: add each division with its rules, format and gear checks, set the number of rings, and score a test match on every ring.",
    who: ["desk"],
    where: [
      { label: "Add a division", href: "/desk/divisions/new" },
      { label: "Rings and screens", href: "/desk/rings" },
    ],
  },
  {
    id: "people",
    title: "People",
    what: "Enter who fights in each division: one by one, picked from the event's list, or from a spreadsheet.",
    who: ["desk"],
    where: [
      { label: "Fighters", href: "/desk/fighters" },
      { label: "Divisions", href: "/desk/divisions" },
    ],
  },
  {
    id: "schedule",
    title: "Schedule",
    what: "Weeks ahead, give each division its day, start and rings, and share the rough timetable. Once the pools are drawn, print each fighter's own times. On the day the live page shows rough times from the real pace.",
    who: ["desk"],
    where: [
      { label: "Schedule", href: "/desk/schedule" },
      { label: "Day planner", href: "/desk/planner" },
    ],
  },
  {
    id: "checkIn",
    title: "Check-in",
    what: "On the day, each person is ticked in as they arrive, and their gear is checked at the table or later at the ring.",
    who: ["door"],
    where: [{ label: "Check-in", href: "/desk/check-in" }],
  },
  {
    id: "pools",
    title: "Pools",
    what: "The organiser draws each division into small groups (pools) and puts the matches on the rings. The scorekeepers score every match.",
    who: ["desk", "ring"],
    where: [
      { label: "Divisions", href: "/desk/divisions" },
      { label: "Matches", href: "/desk/matches" },
    ],
  },
  {
    id: "bracket",
    title: "Bracket",
    what: "The best from the pools go through to a knockout bracket once the organiser confirms them. Winners move on by themselves. A division can instead end with a final pool, where the best fight everyone else once more, or be one round robin with no bracket at all.",
    who: ["desk", "ring"],
    where: [{ label: "Pools and brackets", href: "/desk/brackets" }],
  },
  {
    id: "results",
    title: "Results",
    what: "The organiser checks the placings, marks each division final, downloads its results, and keeps a backup at the end.",
    who: ["desk"],
    where: [
      { label: "Divisions", href: "/desk/divisions" },
      { label: "Backup", href: "/desk/settings?tab=backup" },
    ],
  },
];

export interface RoleCard {
  id: Who;
  title: string;
  // One line: what this person is there for.
  job: string;
  steps: string[];
  // When something goes wrong: what happened, and what to do.
  trouble: { when: string; then: string }[];
}

export const ROLE_CARDS: RoleCard[] = [
  {
    id: "door",
    title: "Door and check-in volunteer",
    job: "You tick people in as they arrive and, for most divisions, check their gear.",
    steps: [
      "Open Check-in on the phone or tablet you were given, signed in with the check-in helper name and password the organiser gives you.",
      "When someone arrives, type the first letters of their name in the search box.",
      "Press Check in under their name.",
      "If their division checks gear at the table, go through the checklist shown under their name with them, then press Passed. If something is missing, press Needs fixing and write what, in a few words.",
      "If their division checks gear at the ring with a sticker, put a sticker on gear that passes.",
      "Tell them where they fight: once the pools are drawn, their row says their pool, its ring and about when. Ask them to watch the screens for their name.",
    ],
    trouble: [
      { when: "Their name is not on the list", then: "Send them to the desk. The organiser adds them, then you check them in." },
      { when: "Their name is spelt wrong, or the division is wrong", then: "Check them in anyway and tell the desk, who corrects it." },
      { when: "Their gear fails", then: "Press Needs fixing with a short note. When they come back with it fixed, press Passed." },
      { when: "Someone leaves, or is hurt before they fight", then: "Tell the desk. A withdrawal is done there, never at the door." },
      { when: "The page will not load or save", then: "Check the Wi-Fi and reload. If it still fails, write the names on paper and tell the desk." },
    ],
  },
  {
    id: "ring",
    title: "Ring scorekeeper",
    job: "You run the screen at one ring: the clock, every exchange the referee calls, and the result.",
    steps: [
      "The screen shows the match on now and who is on deck. Call both fighters to the ring by name.",
      "If a gear check list opens before the first match, check each fighter once and tap them off. A match can start once both of its fighters are checked.",
      "Press Start clock when the referee says fight, and Stop clock when they stop the action.",
      "After each exchange, tap the fighter who scored, then what the referee called. Check the points shown, then confirm.",
      "Use the buttons for an afterblow, a double, no exchange, a ring-out or a penalty. Undo takes the last entry back.",
      "At the end, check the score with the referee and press Confirm the result. The next match loads by itself.",
    ],
    trouble: [
      { when: "A fighter does not come", then: "Press Not here for a final call. If they still do not come, ask the desk what to do." },
      { when: "Someone is hurt", then: "Press Medical hold. The clock stops and the desk is told. Carry on when the referee says so." },
      { when: "You tapped the wrong thing", then: "Press Undo. Nothing is lost: an undo is a new entry." },
      { when: "A result was confirmed wrongly", then: "Tell the desk. They can reopen the match and it comes back to your screen." },
      { when: "The screen says it is not connected", then: "Keep scoring: entries are kept on the screen and sent when the connection is back. Tell the desk if it stays." },
      { when: "No match shows", then: "Nothing is waiting for your ring. The screen says why, for example a fighter busy on another ring. Ask the desk if unsure." },
    ],
  },
  {
    id: "desk",
    title: "Desk organiser",
    job: "You run the event from the desk: its divisions, its people, and each step from the draw to the results.",
    steps: [
      "Before the day, on Divisions, press Add a division for each competition, and enter its people. Set the rings on Rings and screens, and score a test match on every ring.",
      "On the day, keep Today open. The Next step card always says the one next thing to do, with a button to it.",
      "When a division's people are checked in, open the division and follow its steps: draw the pools, check them, put the matches on the rings.",
      "While matches run, watch the ring tiles and Needs attention on Today.",
      "When the pools are finished, confirm who goes through. The bracket then runs by itself.",
      "When the last match is done, check the placings, mark the division final and download its results. At the end, download a backup.",
    ],
    trouble: [
      { when: "A ring is waiting", then: "Its tile on Today says who it is waiting for and why: on another ring, resting, or at the gear table." },
      { when: "Someone withdraws", then: "Open the division, then All settings, Withdrawals. Their remaining matches are settled for you." },
      { when: "A result is wrong", then: "Open the division, find the match under Matches and press Reopen. It goes back to its ring." },
      { when: "A screen has dropped off", then: "Rings and screens shows which are connected. Open the start-up address on it again." },
      { when: "You are not sure what to do next", then: "Look at the Next step card on Today, or the current step on the division's page." },
      {
        when: "Nobody can sign in",
        then: "On the sign-in page, choose Forgot the password? Someone at the server makes a one-time code there. More organisers are added under Settings, Organisers.",
      },
    ],
  },
];
