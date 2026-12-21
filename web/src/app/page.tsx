import type { Metadata } from "next";
import Link from "next/link";
import { ChromedMark, Icon } from "./icons";
import { HeroCore, SquadGraph } from "./landing-art";
import "./landing.css";

const META_DESC = "chromed is a free, unlimited ai with a real personality. run a squad of bots at once, sync with GitHub, send email, search the web, make images. invite-only beta, no tiers.";

export const metadata: Metadata = {
  title: "chromed — ai without a leash",
  description: META_DESC,
  openGraph: {
    title: "chromed — ai without a leash",
    description: META_DESC,
    siteName: "chromed",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: "chromed — ai without a leash",
    description: META_DESC,
  },
};

const MARQUEE = [
  "unlimited messages",
  "team mode",
  "fine-grained github pat",
  "email + approvals",
  "kilo free models",
  "10 unhinged modes",
  "web search",
  "image generation",
  "memory that sticks",
  "cron jobs",
  "zero tiers",
];

const MODES = [
  { key: "unfiltered", blurb: "calm, academic, discusses anything" },
  { key: "insane", blurb: "unhinged, chaotic, 1000% energy" },
  { key: "comedian", blurb: "savage, quick-witted, roasts 100%" },
  { key: "silent", blurb: "1-10 words max, blunt" },
  { key: "paranoid", blurb: "they are watching. everything is connected." },
  { key: "depressed", blurb: "melodramatically sad, still knows stuff" },
  { key: "disappointed", blurb: "not mad. just disappointed. loudly." },
  { key: "teacher", blurb: "calm, patient, step by step" },
  { key: "vibe", blurb: "laid back, chill, just here to exist" },
  { key: "suspicious", blurb: "trust nobody, interrogate first" },
];

const TOOLS = [
  "web_search",
  "fetch_url",
  "clone_website",
  "find_site_repo",
  "http_request",
  "generate_image",
  "run_terminal",
  "run_code",
  "calculator",
  "spotify",
  "discord",
  "repo_tree",
  "repo_read_file",
  "repo_write_file",
  "repo_list_commits",
  "repo_issues",
  "repo_create_issue",
  "send_email",
  "list_email",
  "remember",
  "delegate_task",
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

const MODE_ROW_A = ["insane", "suspicious", "comedian", "unfiltered", "vibe"];
const MODE_ROW_B = ["paranoid", "disappointed", "teacher", "silent", "depressed"];

function ModeMarquee({ items, reverse = false }: { items: string[]; reverse?: boolean }) {
  const half = [...items, ...items];
  return (
    <div className={`land-mode-marquee ${reverse ? "rev" : ""}`} aria-hidden="true">
      <div className="land-mode-track">
        {half.concat(half).map((m, i) => (
          <span key={i} className={`land-mode-word ${i % 2 ? "outline" : ""}`}>
            {m}
            <svg viewBox="0 0 20 20" className="land-mode-star" aria-hidden="true">
              <path d="M10 1l2.2 6.8L19 10l-6.8 2.2L10 19l-2.2-6.8L1 10l6.8-2.2L10 1z" fill="currentColor" />
            </svg>
          </span>
        ))}
      </div>
    </div>
  );
}

export default function LandingPage() {
  return (
    <div className="land">
      {/* ── nav ─────────────────────────────────────────── */}
      <header className="land-nav">
        <Link href="/" className="land-brand" aria-label="chromed home">
          <ChromedMark size={34} />
          <span className="land-brand-name">chromed</span>
          <span className="land-brand-tag">beta</span>
        </Link>
        <nav className="land-links" aria-label="Main">
          <a href="#features">features</a>
          <a href="#modes">modes</a>
          <a href="#pipeline">pipeline</a>
          <a href="#faq">faq</a>
        </nav>
        <Link href="/app" className="land-btn land-btn-solid land-btn-sm">
          open app <Icon name="arrowRight" size={15} />
        </Link>
      </header>

      {/* ── hero ────────────────────────────────────────── */}
      <section className="land-hero">
        <div className="land-hero-copy">
          <div className="land-eyebrow">
            <span className="land-pulse" /> invite-only beta · free forever · no tiers · no limits
          </div>
          <h1>
            an ai with a<br />
            <em>personality</em> problem.
          </h1>
          <p className="land-hero-sub">
            chromed talks like a real one, thinks in parallel, commits to your github, writes email, and never asks you to upgrade.
            one prompt can run a whole squad of bots at the same time.
          </p>
          <div className="land-cta">
            <Link href="/app" className="land-btn land-btn-solid land-btn-lg">
              launch chromed <Icon name="arrowRight" size={18} />
            </Link>
            <a href="#features" className="land-btn land-btn-ghost land-btn-lg">
              see the chaos <Icon name="chevronDown" size={17} />
            </a>
          </div>
          <div className="land-stats">
            <div><b>10</b><span>unhinged modes</span></div>
            <div><b>06</b><span>bots in parallel</span></div>
            <div><b>21</b><span>tools on tap</span></div>
            <div><b>00</b><span>tiers. ever.</span></div>
          </div>
        </div>
        <div className="land-hero-art">
          <HeroCore />
        </div>
      </section>

      {/* ── marquee ─────────────────────────────────────── */}
      <div className="land-marquee" aria-hidden="true">
        <div className="land-marquee-track">
          {[0, 1].map((dup) => (
            <div className="land-marquee-half" key={dup}>
              {MARQUEE.map((m) => (
                <span className="land-marquee-item" key={m}>
                  {m}
                  <svg viewBox="0 0 12 12" className="land-diamond" aria-hidden="true">
                    <rect x="6" y="0.6" width="7.6" height="7.6" transform="rotate(45 6 4.4)" fill="none" stroke="currentColor" strokeWidth="1.2" />
                  </svg>
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* ── features ────────────────────────────────────── */}
      <section id="features" className="land-section">
        <div className="land-kicker">01 — what it does</div>
        <h2 className="land-h2">
          built like a product.
          <br />
          talks like a <em>menace.</em>
        </h2>
        <p className="land-sub">
          not another polite chatbot with a blue gradient. chromed is a full workspace: a squad of bots, real tools, real approvals,
          and a voice you will either love or fear.
        </p>

        <div className="land-bento">
          <article className="land-card span-4">
            <div className="land-team">
              <div>
                <div className="land-ico"><Icon name="users" size={20} /></div>
                <h3>team mode.</h3>
                <p>
                  one prompt, six bots, zero waiting in line. run every bot on the same question, or let a planner split the job,
                  assign each part to the right bot, and merge it back into one answer.
                </p>
                <div className="land-chips">
                  <span className="land-chip">single bot</span>
                  <span className="land-chip">all at once</span>
                  <span className="land-chip">split + merge</span>
                </div>
              </div>
              <SquadGraph />
            </div>
          </article>

          <article className="land-card span-2">
            <div className="land-ico"><Icon name="zap" size={20} /></div>
            <h3>10 personalities.</h3>
            <p>flip one bot from teacher to unhinged without changing a line of code.</p>
            <div className="land-chips">
              {MODES.map((m) => (
                <span className="land-chip" key={m.key}>{m.key}</span>
              ))}
            </div>
          </article>

          <article className="land-card span-2">
            <div className="land-ico"><Icon name="gitBranch" size={20} /></div>
            <h3>github sync.</h3>
            <p>bots read your files, follow commits, open issues, and ship changes. fine-grained personal access tokens only.</p>
            <svg viewBox="0 0 260 96" className="land-mini-svg land-commit-svg" aria-hidden="true">
              <g stroke="rgba(255,255,255,0.18)" strokeWidth="1">
                <path d="M8 26h244M8 62h244" strokeDasharray="2 6" />
              </g>
              <path d="M18 62h224" stroke="#fafafa" strokeWidth="2" strokeDasharray="6 6" className="sg-dash" />
              <path d="M70 62 C 92 62, 92 26, 118 26 L 200 26" fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="1.6" strokeDasharray="5 5" className="sg-dash" />
              {[18, 70, 118, 164, 228].map((x, i) => (
                <circle key={x} cx={x} cy={62} r="6" fill="#080808" stroke="#fafafa" strokeWidth="1.8" className="sg-node" style={{ animationDelay: `${i * 0.25}s` }} />
              ))}
              {[118, 164, 200].map((x, i) => (
                <circle key={x} cx={x} cy={26} r="5" fill="#fafafa" className="sg-node" style={{ animationDelay: `${i * 0.3}s` }} />
              ))}
              <text x="18" y="88" fontSize="9" fill="rgba(255,255,255,0.5)" fontFamily="'JetBrains Mono', monospace">
                github_pat_••••••••••••
              </text>
            </svg>
            <div className="land-note">
              <Icon name="key" size={13} /> classic ghp_ tokens are rejected
            </div>
          </article>

          <article className="land-card span-2">
            <div className="land-ico"><Icon name="shield" size={20} /></div>
            <h3>you hold the trigger.</h3>
            <p>email and repo changes wait for your OK in Approvals. trust your bots? flip auto-approve in Settings.</p>
            <svg viewBox="0 0 260 116" className="land-mini-svg" aria-hidden="true">
              <rect x="1" y="1" width="258" height="50" rx="14" fill="rgba(255,255,255,0.03)" stroke="rgba(255,255,255,0.14)" />
              <text x="16" y="31" fontSize="10.5" fill="rgba(255,255,255,0.8)" fontFamily="'JetBrains Mono', monospace">
                ASK ME FIRST
              </text>
              <rect x="176" y="12" width="54" height="28" rx="14" fill="none" stroke="rgba(255,255,255,0.4)" />
              <circle cx="190" cy="26" r="9" fill="#8a8a8a" />
              <rect x="1" y="64" width="258" height="50" rx="14" fill="#fafafa" />
              <text x="16" y="94" fontSize="10.5" fill="#050505" fontWeight="700" fontFamily="'JetBrains Mono', monospace">
                AUTO-APPROVE
              </text>
              <rect x="176" y="75" width="54" height="28" rx="14" fill="#050505" />
              <circle cx="216" cy="89" r="9" fill="#fafafa" />
            </svg>
          </article>

          <article className="land-card span-2">
            <div className="land-ico"><Icon name="cpu" size={20} /></div>
            <h3>smart on kilo.</h3>
            <p>free kilo models go first. auto reads the prompt and picks the right brain for the job.</p>
            <div className="land-rows">
              <div><span>genius</span><i /></div>
              <div><span>thinker</span><i /></div>
              <div><span>speedster</span><i /></div>
              <div><span>creative</span><i /></div>
              <div><span>efficient</span><i /></div>
            </div>
            <div className="land-chips">
              <span className="land-chip">kilo</span>
              <span className="land-chip">openrouter</span>
              <span className="land-chip">groq</span>
              <span className="land-chip">navy</span>
              <span className="land-chip">openai</span>
            </div>
          </article>

          <article className="land-card span-3">
            <div className="land-ico"><Icon name="terminal" size={20} /></div>
            <h3>every tool, no leash.</h3>
            <p>tick the tools each bot is allowed to touch. nothing else is reachable.</p>
            <div className="land-chips">
              {TOOLS.map((t) => (
                <span className="land-chip" key={t}>{t}</span>
              ))}
            </div>
          </article>

          <article className="land-card span-3">
            <div className="land-ico"><Icon name="clock" size={20} /></div>
            <h3>it remembers. it shows up.</h3>
            <p>facts stick across chats. give a bot a standing job and cron wakes it up hourly, daily, or weekly.</p>
            <svg viewBox="0 0 320 74" className="land-mini-svg land-bars" aria-hidden="true">
              {[18, 34, 22, 48, 30, 58, 26, 44, 64, 36, 52, 28, 60, 40, 24, 50, 32, 66, 38, 54, 20, 46, 30, 56].map((h, i) => (
                <rect
                  key={i}
                  x={i * 13 + 2}
                  y={68 - h}
                  width="7"
                  height={h}
                  rx="2"
                  fill={i % 5 === 3 ? "#fafafa" : "rgba(255,255,255,0.28)"}
                  className="land-bar"
                  style={{ animationDelay: `${i * 0.07}s` }}
                />
              ))}
            </svg>
            <div className="land-chips">
              <span className="land-chip">remember</span>
              <span className="land-chip">delegate_task</span>
              <span className="land-chip">cron</span>
              <span className="land-chip">scheduled jobs</span>
            </div>
          </article>
        </div>
      </section>

      {/* ── modes ───────────────────────────────────────── */}
      <section id="modes" className="land-modes-section">
        <div className="land-section land-modes-head">
          <div className="land-kicker">02 — ten ways to lose your mind</div>
          <h2 className="land-h2">
            pick a mode.
            <br />
            <em>regret nothing.</em>
          </h2>
        </div>
        <ModeMarquee items={MODE_ROW_A} />
        <ModeMarquee items={MODE_ROW_B} reverse />
        <div className="land-section land-modes-grid-wrap">
          <div className="land-mode-grid">
            {MODES.map((m, i) => (
              <div className="land-mode-cell" key={m.key}>
                <span className="land-mode-num">{String(i + 1).padStart(2, "0")}</span>
                <b>{m.key}</b>
                <p>{m.blurb}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── pipeline ────────────────────────────────────── */}
      <section id="pipeline" className="land-section">
        <div className="land-kicker">03 — from prompt to done</div>
        <h2 className="land-h2">
          one box.
          <br />
          <em>whole engine.</em>
        </h2>
        <p className="land-sub">
          the chatbox is the command line for everything. slash commands, bot mentions, file drops, model overrides, and a stop
          button for when it gets too real.
        </p>

        <div className="land-steps">
          <div className="land-step">
            <span className="land-step-num">01</span>
            <div className="land-ico"><Icon name="bot" size={18} /></div>
            <h3>build your bots</h3>
            <p>name them, pick a mode and model, tick their tools, attach a repo and a standing job.</p>
          </div>
          <div className="land-step">
            <span className="land-step-num">02</span>
            <div className="land-ico"><Icon name="command" size={18} /></div>
            <h3>drive the chatbox</h3>
            <p>type / for commands, @ for bots, drop files in, switch strategies from the dock. enter sends.</p>
          </div>
          <div className="land-step">
            <span className="land-step-num">03</span>
            <div className="land-ico"><Icon name="layers" size={18} /></div>
            <h3>let them run</h3>
            <p>the squad plans, searches, reads, writes, and merges while you watch tool calls land in real time.</p>
          </div>
          <div className="land-step">
            <span className="land-step-num">04</span>
            <div className="land-ico"><Icon name="shield" size={18} /></div>
            <h3>approve or automate</h3>
            <p>press approve on email and commits, or flip auto-approve in settings and let them cook.</p>
          </div>
        </div>

        <div className="land-term" role="img" aria-label="Example chromed session">
          <div className="land-term-bar">
            <span className="land-term-dots"><i /><i /><i /></span>
            <span>chromed / team mode</span>
            <span className="land-term-live"><i /> live</span>
          </div>
          <div className="land-term-body">
            <div className="land-term-row">
              <span className="land-term-k">you</span>
              <span>find the bugs in my repo, fix the readme, and email me the summary</span>
            </div>
            <div className="land-term-row dim">
              <span className="land-term-k">plan</span>
              <span>3 bots picked. splitting the job and running them at the same time.</span>
            </div>
            <div className="land-term-row dim">
              <span className="land-term-k">tools</span>
              <span>repo_tree · repo_read_file · web_search · repo_write_file · send_email</span>
            </div>
            <div className="land-term-row">
              <span className="land-term-k">status</span>
              <span>2 fixes staged for approval · email draft waiting for your OK</span>
            </div>
            <div className="land-term-row">
              <span className="land-term-k">chromed</span>
              <span>found the bug. it was you. fix is ready, check approvals.</span>
            </div>
          </div>
        </div>
      </section>

      {/* ── faq ─────────────────────────────────────────── */}
      <section id="faq" className="land-section">
        <div className="land-kicker">04 — questions</div>
        <h2 className="land-h2">
          fine. <em>ask away.</em>
        </h2>
        <div className="land-faq">
          {FAQS.map((f) => (
            <details key={f.q} className="land-faq-item">
              <summary>
                <span>{f.q}</span>
                <svg viewBox="0 0 20 20" className="land-faq-plus" aria-hidden="true">
                  <path d="M10 3v14M3 10h14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </summary>
              <p>{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* ── final cta ───────────────────────────────────── */}
      <section className="land-final">
        <svg className="land-final-rings" viewBox="0 0 800 800" aria-hidden="true">
          <circle cx="400" cy="400" r="180" fill="none" stroke="rgba(255,255,255,0.18)" />
          <circle cx="400" cy="400" r="270" fill="none" stroke="rgba(255,255,255,0.11)" strokeDasharray="4 10" />
          <circle cx="400" cy="400" r="360" fill="none" stroke="rgba(255,255,255,0.07)" />
          <circle cx="400" cy="400" r="398" fill="none" stroke="rgba(255,255,255,0.05)" strokeDasharray="2 14" />
        </svg>
        <div className="land-kicker center">05 — your move</div>
        <h2 className="land-final-h">
          stop talking to a
          <br />
          <em>corporate mascot.</em>
        </h2>
        <p className="land-sub center">free. unlimited. no tiers. beta. bring a repo, bring a grudge, bring a prompt.</p>
        <div className="land-cta center">
          <Link href="/app" className="land-btn land-btn-solid land-btn-lg">
            launch chromed <Icon name="arrowRight" size={18} />
          </Link>
          <a href="https://github.com/Chrxmaticc" target="_blank" rel="noreferrer" className="land-btn land-btn-ghost land-btn-lg">
            <Icon name="github" size={17} /> github
          </a>
        </div>
      </section>

      {/* ── footer ──────────────────────────────────────── */}
      <footer className="land-foot">
        <div className="land-foot-brand">
          <ChromedMark size={26} />
          <span>chromed</span>
          <span className="land-brand-tag">beta</span>
        </div>
        <div className="land-foot-links">
          <Link href="/app">open app</Link>
          <a href="/index.html">old site</a>
          <a href="https://github.com/Chrxmaticc" target="_blank" rel="noreferrer">github</a>
        </div>
        <span className="land-foot-note">strict monochrome · svg only · built by chrxmaticc</span>
      </footer>
    </div>
  );
}
