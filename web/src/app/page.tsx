import type { Metadata } from "next";
import Link from "next/link";
import { ChromedMark, Icon } from "./icons";
import { EnginePreview, HeroStage } from "./landing-art";
import { LandingTabs } from "./landing-tabs";
import { SkylightCards } from "./skylight-cards";
import { TextPortrait } from "./text-portrait";
import "./landing.css";

const META_DESC = "chromed is a free, unlimited ai with a real personality. run a squad of bots at once, sync with GitHub, send email, search the web, make images. invite-only beta, no tiers.";

export const metadata: Metadata = {
  title: "chromed — make it your own",
  description: META_DESC,
  openGraph: {
    title: "chromed — make it your own",
    description: META_DESC,
    siteName: "chromed",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "chromed — make it your own",
    description: META_DESC,
  },
};

const MODES = [
  { key: "unfiltered", blurb: "calm, academic, discusses anything" },
  { key: "insane", blurb: "unhinged, chaotic, 1000% energy" },
  { key: "comedian", blurb: "savage, quick-witted, roasts 100%" },
  { key: "silent", blurb: "1–10 words max, blunt" },
  { key: "paranoid", blurb: "they are watching. everything is connected." },
  { key: "depressed", blurb: "melodramatically sad, still knows stuff" },
  { key: "disappointed", blurb: "not mad. just disappointed. loudly." },
  { key: "teacher", blurb: "calm, patient, step by step" },
  { key: "vibe", blurb: "laid back, chill, just here to exist" },
  { key: "suspicious", blurb: "trust nobody, interrogate first" },
];

const FEATURES: { title: string; text: string }[] = [
  { title: "Team mode", text: "Up to six bots work at once, then merge into one answer." },
  { title: "GitHub sync", text: "Read files, follow commits, open issues, and ship changes." },
  { title: "Approvals", text: "Email and repo changes wait for your OK. Or auto-approve them." },
  { title: "Web search", text: "Pull fresh facts and sources right into the chat." },
  { title: "Browser + shell", text: "Drive a real browser or run code in a private sandbox." },
  { title: "Image generation", text: "Make visuals from a prompt without leaving the chat." },
  { title: "Memory", text: "Facts stick across chats, so you repeat less." },
  { title: "Scheduled jobs", text: "Give a bot a standing job. Cron wakes it up on time." },
  { title: "Discord command center", text: "All 97 Chromed bot commands run from the site in the server and channel you pick. Or tell the agent what to build." },
  { title: "Music in this tab", text: "Play songs, albums and playlists from Spotify with no login. Search in the Music tab, press play on the official player, or use /music in chat." },
];

const STEPS: { title: string; text: string }[] = [
  { title: "Build your bots", text: "Name them, pick a mode and model, and tick the tools each one can use." },
  { title: "Drive the chatbox", text: "Type / for commands, @ for bots, drop files in, and switch strategy from the dock." },
  { title: "Let them run", text: "The squad plans, searches, reads, writes, and merges while tool calls land in real time." },
  { title: "Approve or automate", text: "Press approve on email and commits, or flip auto-approve in Settings." },
];

const FAQS = [
  {
    q: "is it really free?",
    a: "yes. beta is invite only: you need a CHRM- beta key from someone already inside. after that everything is open: no tiers, no credit counter, and no upgrade button. unlimited messages, unlimited bots.",
  },
  {
    q: "how do invite keys work?",
    a: "every account gets 5 invite keys for life. one key makes one account. deleted keys still count toward the 5, and when you make your 5th key every key you made locks and stops working. give them out one at a time, not all at once.",
  },
  {
    q: "can bots run terminal commands?",
    a: "yes. tick run_terminal on a bot and it can run shell commands in a private temp folder on the server with a 15 second limit. bots can also run JavaScript, do math, and send HTTP requests. server secrets are not passed to the terminal.",
  },
  {
    q: "what is team mode?",
    a: "one prompt goes out and several bots work at the same time. split + merge adds a planner that gives each bot its own part, then merges every answer into one reply. six bots can run at once.",
  },
  {
    q: "do i need api keys?",
    a: "no. chromed uses kilo free models first, with no key. if you add OpenRouter, Groq, Navy, or OpenAI keys on Vercel, they become extra fallbacks when a free model is down.",
  },
  {
    q: "how does github sync work?",
    a: "you add a fine-grained personal access token (it starts with github_pat_). classic tokens are rejected. give it Contents read/write and Issues read/write on the repos you pick. bots can list files, read files, commit changes, and open issues.",
  },
  {
    q: "can a bot send email without asking me?",
    a: "only if you turn on auto-approve for email in Settings. by default every email and every repo change waits in Approvals until you press approve. flip the switches when you trust your bots.",
  },
  {
    q: "does it remember things?",
    a: "yes. the remember tool saves facts that every bot reads, and each bot keeps its own chat history. you can edit or delete memory facts at any time.",
  },
  {
    q: "can i use spotify and my discord bot from the site?",
    a: "yes. Spotify needs no login: search a song, album or playlist in the Music tab, or type /music play <song> in chat, then press play on the official Spotify player card. link Discord under Apps, open the Discord tab, pick a server and channel, and run any bot command. you can also tell the agent what to change, like create 41 chattable channels.",
  },
  {
    q: "what themes are there?",
    a: "skylight is the calm sky theme with drifting clouds, a serif font toggle and orange and white start cards you can hide. the others are OLED, Dark, Light White, Dusk, Sage and Sand. the theme and font button sits tilted inside the what's inside card on Skylight, and floats in the corner on other themes or when cards are off. use it to switch at any time, and toggle the font or cards there too.",
  },
];

export default function LandingPage() {
  return (
    <div className="land">
      <header className="land-head">
        <div className="land-head-in">
          <Link href="/" className="land-brand" aria-label="chromed home">
            <ChromedMark size={26} />
            <span className="land-brand-name">chromed</span>
            <span className="land-beta">beta</span>
          </Link>
          <nav className="land-links" aria-label="Main">
            <a href="#features">what it does</a>
            <a href="#toolkit">toolkit</a>
            <a href="#modes">modes</a>
            <a href="#how">how it works</a>
            <a href="#faq">faq</a>
          </nav>
          <div className="land-actions">
            <a className="land-icon-btn" href="https://github.com/Chrxmaticc" target="_blank" rel="noreferrer" aria-label="GitHub">
              <Icon name="github" size={17} />
            </a>
            <Link href="/app" className="land-btn land-btn-line land-btn-sm">open app</Link>
          </div>
        </div>
      </header>

      <main>
        <section className="land-hero">
          <h1>Make chromed your own.</h1>
          <div className="land-hero-meta">
            <div className="hero-copy">
              <p>Say what you want to build. chromed runs a squad of bots that read your repo, ship commits, send email, search the web, and make images. Then play music from Spotify and run every Discord bot command in one calm place.</p>
              <p className="hero-copy-sub">Free forever. Invite-only beta. No tiers.</p>
            </div>
            <div className="hero-act">
              <div className="hero-cta">
                <Link href="/app" className="land-btn land-btn-pri">
                  open chromed <Icon name="arrowRight" size={16} />
                </Link>
                <a href="#features" className="land-btn land-btn-line">see what it does</a>
              </div>
              <p className="hero-note">
                Free to start. No card needed. <a href="#faq">Invite-only beta</a> — you need a CHRM- key from someone inside.
              </p>
            </div>
          </div>
          <SkylightCards />
          <HeroStage />
        </section>

        <section id="features" className="land-section">
          <TextPortrait />
          <div className="section-head">
            <h2>What chromed does</h2>
            <p>Every tool in one place. Pick what each bot can touch and set it up from chat or the dashboard.</p>
          </div>
          <div className="feature-grid">
            {FEATURES.map((f) => (
              <article className="feature-item" key={f.title}>
                <h3>{f.title}</h3>
                <p>{f.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="toolkit" className="land-section">
          <div className="section-head">
            <h2>The whole toolkit, one box.</h2>
            <p>Team mode, GitHub sync, approvals, and 21 tools. Every switch lives on the bot.</p>
          </div>
          <LandingTabs />
        </section>

        <section id="modes" className="land-section">
          <div className="section-head">
            <h2>Pick a mood.</h2>
            <p>Ten personalities, one click apart. Flip a bot from calm teacher to full chaos without changing a line of code.</p>
          </div>
          <div className="mode-grid">
            {MODES.map((m, i) => (
              <article className="mode-card" key={m.key}>
                <span className="mode-no">{String(i + 1).padStart(2, "0")}</span>
                <h3>{m.key}</h3>
                <p>{m.blurb}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="how" className="land-section">
          <div className="section-head">
            <h2>One box. Whole engine.</h2>
            <p>The chatbox is the command line for everything: slash commands, bot mentions, file drops, model overrides, and a stop button for when it gets too real.</p>
          </div>
          <div className="steps-grid">
            {STEPS.map((s, i) => (
              <article className="step-card" key={s.title}>
                <span className="step-num">{String(i + 1).padStart(2, "0")}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </article>
            ))}
          </div>
          <EnginePreview />
        </section>

        <section id="faq" className="land-section">
          <div className="section-head">
            <h2>Good to know.</h2>
            <p>What people ask before they open the app. Anything else, ask inside.</p>
          </div>
          <div className="faq-list">
            {FAQS.map((f) => (
              <details key={f.q} className="faq-item">
                <summary>
                  <span>{f.q}</span>
                  <span className="faq-plus" aria-hidden="true"><i /><i /></span>
                </summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="land-final">
          <div className="final-copy">
            <h2>What do you want to build?</h2>
            <p>Stop talking to a corporate mascot. Free forever, no tiers. Bring a repo, bring a grudge, bring a prompt.</p>
          </div>
          <div className="final-act">
            <Link href="/app" className="final-input">
              <span>Describe a bot, a fix, or a whole squad</span>
              <i><Icon name="arrowRight" size={16} /></i>
            </Link>
            <div className="final-chips">
              <Link href="/app">Start a team run</Link>
              <Link href="/app">Sync a repo</Link>
              <Link href="/app">Send an email</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="land-foot">
        <div className="foot-brand">
          <div className="land-foot-brand">
            <ChromedMark size={22} />
            <span>chromed</span>
            <span className="land-beta">beta</span>
          </div>
          <p>Free, unlimited AI with a real personality. Built by chrxmaticc.</p>
        </div>
        <div className="foot-col">
          <span>Product</span>
          <Link href="/app">Open app</Link>
          <a href="#features">What it does</a>
          <a href="#modes">Modes</a>
          <a href="#faq">FAQ</a>
        </div>
        <div className="foot-col">
          <span>Links</span>
          <a href="https://github.com/Chrxmaticc" target="_blank" rel="noreferrer">GitHub</a>
          <a href="#toolkit">Toolkit</a>
          <a href="/index.html">Old site</a>
        </div>
        <p className="land-foot-note">© 2026 chromed. Built by chrxmaticc.</p>
      </footer>
    </div>
  );
}
