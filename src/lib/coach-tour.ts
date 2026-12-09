// The feature tour on /coaches and /coaches/tour. Screens are real screenshots of the app with made-up demo
// clients (Emma, Sophie, Laura, Chloe, Rachel), saved in public/coaches. To retake them see docs/coach-site.md.

export type Shot = { src: string; alt: string };
export type TourSection = {
  id: string;
  tag: string;
  title: string;
  outline: string;
  line: string;
  points: string[];
  laptop?: Shot;
  phone?: Shot;
};

const s = (name: string, alt: string): Shot => ({ src: `/coaches/${name}.webp`, alt });

export const TOUR: TourSection[] = [
  {
    id: "dashboard",
    tag: "Your week",
    title: "Every client.",
    outline: "One glance.",
    line: "Open the app and see who needs you today: check-ins to answer, messages, tasks and how many places you have left.",
    points: ["Check-ins, messages and set videos waiting", "Your own to-do list, with or without a client", "Every client's goal, country and status in one list"],
    laptop: s("laptop-dashboard", "Coach dashboard with today's tasks and client counts"),
    phone: s("phone-home", "A client's home screen with roadmap, goal date and weigh-in trend"),
  },
  {
    id: "training",
    tag: "Training",
    title: "Write it",
    outline: "your way.",
    line: "Build programmes from 640 exercises or start from a template, then set the days each client actually trains.",
    points: ["Sets, reps, tempo and RIR, with intensifiers beside the set", "Warm-ups added for them, or your own", "Clients see last time's numbers on every set"],
    laptop: s("laptop-training", "Coach programme builder for a client"),
    phone: s("phone-workout", "A client logging sets in a workout"),
  },
  {
    id: "videos",
    tag: "Training",
    title: "See every",
    outline: "set.",
    line: "Clients film a set from the workout screen. You watch it, leave a note and keep the clips that matter.",
    points: ["Film any set, straight from the workout", "Side by side with an earlier clip", "Clips clear after 8 weeks unless you keep them"],
    phone: s("phone-train", "A client's week of sessions"),
    laptop: s("laptop-diary", "Coach diary of a client's food and training by day"),
  },
  {
    id: "nutrition",
    tag: "Nutrition",
    title: "Meal plans.",
    outline: "In grams.",
    line: "Write plans as macros, meal plans or hand portions. Clients log food, scan barcodes and swap like for like.",
    points: ["Raw weights, kcal with kJ alongside", "Food databases for the UK, NZ and more", "Shopping list built from the plan"],
    laptop: s("laptop-nutrition", "Coach nutrition plan for a client"),
    phone: s("phone-food", "A client's food today with macros left"),
  },
  {
    id: "checkins",
    tag: "Check-ins",
    title: "Check-ins.",
    outline: "Reply by video.",
    line: "Scores, weight, photos and notes come in on any day. Reply in writing or record a video with your screen and face.",
    points: ["Scores 1 to 10 with change since last time", "Your own goal questions per client", "Your reply sits at the top of their next check-in"],
    laptop: s("laptop-checkin", "Coach reviewing a client's weekly check-in"),
    phone: s("phone-checkin", "A client filling in a check-in"),
  },
  {
    id: "prep",
    tag: "Competitors",
    title: "Peak week.",
    outline: "Not a spreadsheet.",
    line: "Prep is built in, not bolted on: peak week you set day by day, posing practice for their class and a show checklist.",
    points: ["Peak week set by you, shown when you're ready", "Posing practice by federation and class", "Show checklist: suit, tan, travel"],
    laptop: s("laptop-peak", "Coach setting a client's peak week"),
    phone: s("phone-prep", "A competitor's prep page with weeks out and show checklist"),
  },
  {
    id: "posing",
    tag: "Competitors",
    title: "Posing.",
    outline: "Practised daily.",
    line: "Clients practise each pose with a timer and you see how many minutes they've put in this week.",
    points: ["Weekly posing target set by you", "Hold timer for each pose", "Roadmap from off-season to show day"],
    phone: s("phone-posing", "A competitor's posing practice timer"),
  },
  {
    id: "library",
    tag: "Library",
    title: "Ready",
    outline: "to copy.",
    line: "640 exercises with how-to guides and the muscles they work, plus programme and meal plan templates you can copy in one tap.",
    points: ["Add your own demo videos", "Your own templates, saved from any client", "Filter by goal, level and days a week"],
    laptop: s("laptop-library", "Exercise library with demos"),
  },
  {
    id: "messages",
    tag: "Messages",
    title: "Talk to them.",
    outline: "Without WhatsApp.",
    line: "Messages live in the app next to their plan, so you never hunt for what you said.",
    points: ["One thread per client", "Group chats for your prep team", "No pressure to reply instantly"],
    phone: s("phone-messages", "A client's messages with their coach"),
    laptop: s("laptop-tasks", "Coach to-do list"),
  },
  {
    id: "brand",
    tag: "Your business",
    title: "Your name.",
    outline: "Your colours.",
    line: "Clients see your name, logo and colour on their phone. Switch features on or off for everyone or one client.",
    points: ["Your logo on the home screen icon", "Features on or off per client", "Two-step sign-in and weekly backups"],
    laptop: s("laptop-features", "Coach settings to switch features on or off"),
    phone: s("phone-roadmap", "A client's roadmap from prep to show day"),
  },
];
