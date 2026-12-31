"use client";

import { useState } from "react";
import { BotSigil, Icon, type IconName } from "./icons";

type TabKey = "team" | "github" | "approvals" | "tools";

const TABS: { key: TabKey; label: string; icon: IconName }[] = [
  { key: "team", label: "Team mode", icon: "users" },
  { key: "github", label: "GitHub sync", icon: "gitBranch" },
  { key: "approvals", label: "Approvals", icon: "shield" },
  { key: "tools", label: "Tools", icon: "terminal" },
];

const COPY: Record<TabKey, { eyebrow: string; title: string; text: string; points: string[] }> = {
  team: {
    eyebrow: "team mode",
    title: "One prompt. A whole squad.",
    text: "Run every bot on the same question, or let a planner split the job, hand each part to the right bot, and merge it back into one clean answer.",
    points: ["Up to six bots at once", "All at once or split + merge", "Switch strategy from the chat dock"],
  },
  github: {
    eyebrow: "github sync",
    title: "Your repo, in the loop.",
    text: "Bots list files, read code, follow commits, open issues, and ship changes. Connect a fine-grained token and pick the repos they can touch.",
    points: ["Fine-grained tokens only", "Read files and write commits", "Every commit can wait for approval"],
  },
  approvals: {
    eyebrow: "approvals",
    title: "You hold the trigger.",
    text: "Email and repo changes wait in Approvals until you press yes. Trust a bot? Flip auto-approve for email or repo writes in Settings.",
    points: ["Approve or deny each action", "Auto-approve per tool", "Full audit trail in Activity"],
  },
  tools: {
    eyebrow: "the toolkit",
    title: "Every tool, no leash.",
    text: "Tick the tools each bot can touch. Nothing else is reachable. Search the web, drive a browser, run code, make images, and more.",
    points: ["21 tools on tap", "Per-bot tool switches", "Sandboxed shell with a time limit"],
  },
};

function TeamMock() {
  return (
    <div className="tab-mock">
      <div className="mock-hd">
        <span className="mock-title"><Icon name="users" size={14} /> team run</span>
        <span className="mock-pill">split + merge</span>
      </div>
      <div className="mock-prompt">
        <span>you</span>
        <p>plan a launch page, write the copy, and check the links.</p>
      </div>
      <div className="mock-squad">
        <div className="mock-bot">
          <BotSigil name="planner" size={26} />
          <div><b>planner</b><small>split the job into 3 parts</small></div>
          <em>done</em>
        </div>
        <div className="mock-bot">
          <BotSigil name="builder" size={26} />
          <div><b>builder</b><small>built the page and hero</small></div>
          <em>done</em>
        </div>
        <div className="mock-bot">
          <BotSigil name="checker" size={26} />
          <div><b>checker</b><small>checked copy and links</small></div>
          <em>done</em>
        </div>
      </div>
      <div className="mock-merge">
        <span><Icon name="check" size={13} /> merged into one answer</span>
        <b>1 prompt · 3 bots · 0 waits</b>
      </div>
    </div>
  );
}

function GithubMock() {
  return (
    <div className="tab-mock">
      <div className="mock-hd">
        <span className="mock-title"><Icon name="github" size={14} /> chrxmaticc/site</span>
        <span className="mock-pill">main</span>
      </div>
      <div className="mock-commit">
        <div className="mock-commit-dot" />
        <div>
          <b>fix hero spacing on mobile</b>
          <small>chromed bot · 2 files changed · +24 −11</small>
        </div>
        <span className="mock-check"><Icon name="check" size={12} /> merged</span>
      </div>
      <div className="mock-files">
        <div><span className="mf-ico"><Icon name="file" size={13} /></span><b>src/app/page.tsx</b><em>+18</em><i>−4</i></div>
        <div><span className="mf-ico"><Icon name="file" size={13} /></span><b>src/app/landing.css</b><em>+6</em><i>−7</i></div>
      </div>
      <div className="mock-note"><Icon name="key" size={12} /> github_pat_•••••••••••• · contents + issues</div>
    </div>
  );
}

function ApprovalsMock() {
  return (
    <div className="tab-mock">
      <div className="mock-hd">
        <span className="mock-title"><Icon name="shield" size={14} /> waiting for you</span>
        <span className="mock-pill">2 pending</span>
      </div>
      <div className="mock-approval">
        <span className="ma-ico"><Icon name="mail" size={15} /></span>
        <div><b>send summary email</b><small>to you@site.com · draft ready</small></div>
        <span className="ma-btns"><i className="no">deny</i><i className="yes">approve</i></span>
      </div>
      <div className="mock-approval">
        <span className="ma-ico"><Icon name="gitBranch" size={15} /></span>
        <div><b>commit to main</b><small>readme.md · +18 −6</small></div>
        <span className="ma-btns"><i className="no">deny</i><i className="yes">approve</i></span>
      </div>
      <div className="mock-toggle-row">
        <div><b>auto-approve email</b><small>skip the queue when you trust it</small></div>
        <span className="mock-toggle"><i /></span>
      </div>
    </div>
  );
}

function ToolsMock() {
  const tools = [
    ["web_search", "globe"],
    ["repo_read_file", "file"],
    ["repo_write_file", "gitBranch"],
    ["send_email", "mail"],
    ["generate_image", "image"],
    ["run_terminal", "terminal"],
    ["run_code", "command"],
    ["remember", "brain"],
    ["delegate_task", "users"],
  ] as [string, IconName][];
  return (
    <div className="tab-mock">
      <div className="mock-hd">
        <span className="mock-title"><Icon name="terminal" size={14} /> tools for this bot</span>
        <span className="mock-pill">9 on</span>
      </div>
      <div className="mock-tools">
        {tools.map(([name, icon]) => (
          <span key={name}>
            <Icon name={icon} size={13} /> {name}
            <i><Icon name="check" size={11} /></i>
          </span>
        ))}
      </div>
      <div className="mock-note"><Icon name="shield" size={12} /> only ticked tools are reachable from chat</div>
    </div>
  );
}

const MOCKS: Record<TabKey, React.ReactNode> = {
  team: <TeamMock />,
  github: <GithubMock />,
  approvals: <ApprovalsMock />,
  tools: <ToolsMock />,
};

export function LandingTabs() {
  const [tab, setTab] = useState<TabKey>("team");
  const copy = COPY[tab];
  return (
    <div className="toolkit-card">
      <div className="toolkit-tabs" role="tablist" aria-label="Product features">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={tab === t.key ? "on" : ""}
            onClick={() => setTab(t.key)}
          >
            <Icon name={t.icon} size={15} />
            {t.label}
          </button>
        ))}
      </div>
      <div className="toolkit-panel" role="tabpanel">
        <div className="toolkit-copy">
          <span className="toolkit-eyebrow">{copy.eyebrow}</span>
          <h3>{copy.title}</h3>
          <p>{copy.text}</p>
          <ul>
            {copy.points.map((pt) => (
              <li key={pt}><span><Icon name="check" size={12} /></span>{pt}</li>
            ))}
          </ul>
        </div>
        <div className="toolkit-visual">{MOCKS[tab]}</div>
      </div>
    </div>
  );
}
