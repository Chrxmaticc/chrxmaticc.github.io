import type { Metadata } from "next";
import Link from "next/link";
import { BotSigil, ChromedMark, Icon, type IconName } from "./icons";
import { EnginePreview, HeroStage } from "./landing-art";
import { LandingTabs } from "./landing-tabs";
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

const STRIP = [
  "team mode",
  "github sync",
  "email + approvals",
  "web search",
  "image generation",
  "browser control",
  "memory that sticks",
  "cron jobs",
  "10 modes",
  "zero tiers",
];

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

const TOOL_GROUPS: { icon: IconName; title: string; text: string }[] = [
  { icon: "users", title: "Team mode", text: "Up to six bots work at once, then merge into one answer." },
  { icon: "gitBranch", title: "GitHub sync", text: "Read files, follow commits, open issues, and ship changes." },
  { icon: "shield", title: "Approvals", text: "Email and repo changes wait for your OK. Or auto-approve them." },
  { icon: "globe", title: "Web search", text: "Pull fresh facts and sources right into the chat." },
  { icon: "terminal", title: "Browser + shell", text: "Drive a real browser or run code in a private sandbox." },
  { icon: "image", title: "Image generation", text: "Make visuals from a prompt without leaving the chat." },
  { icon: "brain", title: "Memory", text: "Facts stick across chats, so you repeat less." },
  { icon: "clock", title: "Scheduled jobs", text: "Give a bot a standing job. Cron wakes it up on time." },
];

const STEPS: { icon: IconName; title: string; text: string }[] = [
  { icon: "bot", title: "Build your bots", text: "Name them, pick a mode and model, and tick the tools each one can use." },
  { icon: "command", title: "Drive the chatbox", text: "Type / for commands, @ for bots, drop files in, and switch strategy from the dock." },
  { icon: "layers", title: "Let them run", text: "The squad plans, searches, reads, writes, and merges while tool calls land in real time." },
  { icon: "shield", title: "Approve or automate", text: "Press approve on email and commits, or flip auto-approve in Settings." },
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
];

export default function LandingPage() {
  return (
    <div className="land">
      <header className="land-nav-wrap">
        <div className="land-nav">
          <Link href="/" className="land-brand" aria-label="chromed home">
            <ChromedMark size={34} />
            <span className="land-brand-name">chromed</span>
            <span className="land-beta">beta</span>
          </Link>
          <nav className="land-links" aria-label="Main">
            <a href="#toolkit">toolkit</a>
            <a href="#modes">modes</a>
            <a href="#how">how it works</a>
            <a href="#faq">faq</a>
          </nav>
          <div className="land-nav-actions">
            <a className="land-ghost-icon" href="https://github.com/Chrxmaticc" target="_blank" rel="noreferrer" aria-label="GitHub">
              <Icon name="github" size={17} />
            </a>
            <Link href="/app" className="land-btn land-btn-pri land-btn-sm">
              open app <Icon name="arrowRight" size={15} />
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className="land-hero">
          <div className="hero-copy">
            <div className="hero-pill">
              <span className="hero-pill-dot" /> invite-only beta
              <span className="hero-pill-sep" /> free forever
              <span className="hero-pill-sep" /> no tiers
            </div>
            <h1>
              <span className="hero-line">Make chromed</span>
              <span className="grad">your own.</span>
            </h1>
            <p className="hero-sub">
              One prompt runs a squad of bots. They read your repo, ship commits, send email, search the web, and make images.
              chromed talks like a real one and never asks you to upgrade.
            </p>
            <div className="hero-cta">
              <Link href="/app" className="land-btn land-btn-pri land-btn-lg">
                open chromed <Icon name="arrowRight" size={18} />
              </Link>
              <a href="#toolkit" className="land-btn land-btn-ghost land-btn-lg">
                see what it does <Icon name="chevronDown" size={17} />
              </a>
            </div>
            <p className="hero-note">Free. Set up in about a minute.</p>
            <div className="hero-proof">
              <div className="proof-avatars" aria-hidden="true">
                <BotSigil name="scout" size={34} />
                <BotSigil name="fixer" size={34} />
                <BotSigil name="mailer" size={34} />
                <BotSigil name="planner" size={34} />
              </div>
              <div className="proof-copy">
                <b>10 modes · 6 bots · 21 tools</b>
                <span>0 tiers. ever.</span>
              </div>
            </div>
          </div>
          <div className="hero-visual">
            <HeroStage />
          </div>
        </section>

        <section className="land-strip" aria-label="What chromed can do">
          <div className="strip-fade l" aria-hidden="true" />
          <div className="strip-marquee">
            <div className="strip-track">
              {[0, 1].map((copy) => (
                <div className="strip-set" key={copy} aria-hidden={copy === 1 ? "true" : undefined}>
                  {STRIP.map((item) => (
                    <span className="strip-item" key={item + copy}>
                      <i aria-hidden="true" />
                      {item}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div className="strip-fade r" aria-hidden="true" />
        </section>

        <section id="toolkit" className="land-section">
          <div className="section-head">
            <span className="section-label">the toolkit</span>
            <h2>
              Less setup.
              <br />
              <span className="grad">More to make your own.</span>
            </h2>
            <p>
              Everyday tools in one place. Pick what each bot needs and set it up from chat or the dashboard.
            </p>
          </div>
          <LandingTabs />

          <div className="toolkit-more">
            <div className="toolkit-more-hd">
              <h3>And the rest of the tool kit</h3>
              <p>Every tool has a switch. Turn on what you need.</p>
            </div>
            <div className="toolkit-more-grid">
              {TOOL_GROUPS.map((t) => (
                <article className="more-card" key={t.title}>
                  <span className="more-ico"><Icon name={t.icon} size={17} /></span>
                  <div>
                    <h4>{t.title}</h4>
                    <p>{t.text}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="modes" className="land-section">
          <div className="section-head">
            <span className="section-label">modes</span>
            <h2>
              Pick a mood.
              <br />
              <span className="grad">Regret nothing.</span>
            </h2>
            <p>
              Ten personalities, one click apart. Flip a bot from calm teacher to full chaos without changing a line of code.
            </p>
          </div>
          <div className="mode-grid">
            {MODES.map((m, i) => (
              <article className="mode-card" key={m.key}>
                <div className="mode-top">
                  <span className="mode-no">{String(i + 1).padStart(2, "0")}</span>
                  <span className="mode-spark" aria-hidden="true"><i /><i /><i /></span>
                </div>
                <h3>{m.key}</h3>
                <p>{m.blurb}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="how" className="land-section">
          <div className="section-head">
            <span className="section-label">from prompt to done</span>
            <h2>
              One box.
              <br />
              <span className="grad">Whole engine.</span>
            </h2>
            <p>
              The chatbox is the command line for everything: slash commands, bot mentions, file drops, model overrides, and a stop button for when it gets too real.
            </p>
          </div>

          <div className="steps-grid">
            {STEPS.map((s, i) => (
              <article className="step-card" key={s.title}>
                <div className="step-top">
                  <span className="step-num">{String(i + 1).padStart(2, "0")}</span>
                  <span className="step-ico"><Icon name={s.icon} size={18} /></span>
                </div>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </article>
            ))}
          </div>

          <div className="engine-wrap">
            <div className="engine-glow" aria-hidden="true" />
            <EnginePreview />
          </div>
        </section>

        <section id="faq" className="land-section section-narrow">
          <div className="section-head">
            <span className="section-label">questions</span>
            <h2>
              Good to know
              <br />
              <span className="grad">before you jump in.</span>
            </h2>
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
          <div className="final-card">
            <div className="final-glow fg1" aria-hidden="true" />
            <div className="final-glow fg2" aria-hidden="true" />
            <svg className="final-rings" viewBox="0 0 900 500" aria-hidden="true">
              <circle cx="450" cy="250" r="170" fill="none" stroke="rgba(255,255,255,.12)" />
              <circle cx="450" cy="250" r="250" fill="none" stroke="rgba(255,255,255,.07)" strokeDasharray="3 10" />
              <circle cx="450" cy="250" r="330" fill="none" stroke="rgba(255,255,255,.045)" />
            </svg>
            <div className="final-content">
              <ChromedMark size={54} />
              <span className="section-label">your move</span>
              <h2>
                Stop talking to a
                <br />
                <span className="grad">corporate mascot.</span>
              </h2>
              <p>Free. Unlimited. No tiers. Bring a repo, bring a grudge, bring a prompt.</p>
              <div className="hero-cta center">
                <Link href="/app" className="land-btn land-btn-pri land-btn-lg">
                  open chromed <Icon name="arrowRight" size={18} />
                </Link>
                <a href="https://github.com/Chrxmaticc" target="_blank" rel="noreferrer" className="land-btn land-btn-ghost land-btn-lg">
                  <Icon name="github" size={17} /> github
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="land-foot">
        <div className="land-foot-brand">
          <ChromedMark size={26} />
          <span>chromed</span>
          <span className="land-beta">beta</span>
        </div>
        <div className="land-foot-links">
          <Link href="/app">open app</Link>
          <a href="/index.html">old site</a>
          <a href="https://github.com/Chrxmaticc" target="_blank" rel="noreferrer">github</a>
        </div>
        <span className="land-foot-note">built by chrxmaticc</span>
      </footer>
    </div>
  );
}
