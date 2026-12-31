import { BotSigil, ChromedMark, Icon } from "./icons";

/** Glowing product stage for the hero. All static; no loops or hover tricks. */
export function HeroStage() {
  return (
    <div className="hero-stage" aria-label="chromed workspace preview">
      <div className="stage-aura a1" aria-hidden="true" />
      <div className="stage-aura a2" aria-hidden="true" />
      <svg className="stage-lines" viewBox="0 0 600 600" aria-hidden="true">
        <defs>
          <linearGradient id="lg1" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffe6a3" stopOpacity=".95" />
            <stop offset=".55" stopColor="#f5c453" stopOpacity=".55" />
            <stop offset="1" stopColor="#b8861f" stopOpacity="0" />
          </linearGradient>
        </defs>
        <circle cx="420" cy="260" r="190" fill="none" stroke="url(#lg1)" strokeOpacity=".34" />
        <circle cx="420" cy="260" r="255" fill="none" stroke="url(#lg1)" strokeOpacity=".2" strokeDasharray="2 9" />
        <circle cx="420" cy="260" r="320" fill="none" stroke="url(#lg1)" strokeOpacity=".1" />
      </svg>

      <div className="stage-window">
        <div className="win-bar">
          <span className="win-brand">
            <ChromedMark size={22} />
            chromed
          </span>
          <span className="win-tag">team mode</span>
          <span className="win-live"><i /> live</span>
          <span className="win-bar-icons" aria-hidden="true">
            <Icon name="search" size={14} />
            <Icon name="sliders" size={14} />
          </span>
        </div>
        <div className="win-body">
          <div className="win-user">
            <span className="win-user-label">you</span>
            <p>audit my repo, fix the readme, and email me the diff.</p>
          </div>

          <div className="win-plan">
            <div className="win-plan-hd">
              <span><Icon name="layers" size={13} /> plan</span>
              <span>3 bots picked</span>
            </div>
            <div className="win-bot-row done">
              <BotSigil name="scout" size={24} />
              <b>scout</b>
              <span>read the repo, found 4 issues</span>
              <em>done</em>
            </div>
            <div className="win-bot-row done">
              <BotSigil name="fixer" size={24} />
              <b>fixer</b>
              <span>rewrote readme.md</span>
              <em>done</em>
            </div>
            <div className="win-bot-row active">
              <BotSigil name="mailer" size={24} />
              <b>mailer</b>
              <span>drafted the summary email</span>
              <em>working</em>
            </div>
          </div>

          <div className="win-answer">
            <div className="win-answer-hd">
              <ChromedMark size={18} />
              <b>chromed</b>
              <span>just now</span>
            </div>
            <p>done. readme fixed, two commits staged. the email is waiting for your ok.</p>
            <div className="win-tools">
              <span><Icon name="gitBranch" size={12} /> readme.md</span>
              <span><Icon name="mail" size={12} /> email draft</span>
              <span><Icon name="shield" size={12} /> approval</span>
            </div>
          </div>

          <div className="win-input">
            <span>message chromed…</span>
            <i><Icon name="arrowUp" size={13} /></i>
          </div>
        </div>
      </div>

      <div className="stage-float fc-squad">
        <div className="fc-avatars">
          <BotSigil name="scout" size={22} />
          <BotSigil name="fixer" size={22} />
          <BotSigil name="mailer" size={22} />
        </div>
        <div>
          <b>squad online</b>
          <small>6 bots, one prompt</small>
        </div>
      </div>

      <div className="stage-float fc-approval">
        <span className="fc-ic"><Icon name="shield" size={15} /></span>
        <div>
          <b>commit ready</b>
          <small>waiting for your ok</small>
        </div>
        <span className="fc-btn">approve</span>
      </div>

      <div className="stage-float fc-mode">
        <Icon name="zap" size={13} /> mode: insane
      </div>
    </div>
  );
}

/** Wide chat window for the "one box, whole engine" section. */
export function EnginePreview() {
  return (
    <div className="engine" aria-label="Example chromed team session">
      <div className="engine-top">
        <span className="engine-brand">
          <ChromedMark size={22} />
          chromed
        </span>
        <span className="engine-chip">team mode</span>
        <span className="engine-live"><i /> live</span>
        <span className="engine-top-right">3 bots · 21 tools</span>
      </div>
      <div className="engine-body">
        <div className="eng-row">
          <span className="eng-k">you</span>
          <p>find the bugs in my repo, fix the readme, and email me the summary</p>
        </div>
        <div className="eng-row dim">
          <span className="eng-k">plan</span>
          <p>3 bots picked. splitting the job and running them at the same time.</p>
        </div>
        <div className="eng-tools" aria-hidden="true">
          <span>repo_tree</span>
          <span>repo_read_file</span>
          <span>web_search</span>
          <span>repo_write_file</span>
          <span>send_email</span>
        </div>
        <div className="eng-row">
          <span className="eng-k">chromed</span>
          <p>found the bug. it was you. fix is ready, check approvals.</p>
        </div>
        <div className="eng-approvals">
          <div>
            <span className="eng-ok"><Icon name="gitBranch" size={14} /></span>
            <div>
              <b>readme.md</b>
              <small>commit staged · +18 −6</small>
            </div>
            <span className="eng-mini">review</span>
          </div>
          <div>
            <span className="eng-ok"><Icon name="mail" size={14} /></span>
            <div>
              <b>summary email</b>
              <small>draft ready for you</small>
            </div>
            <span className="eng-mini">open</span>
          </div>
        </div>
      </div>
      <div className="engine-input">
        <span>message chromed…</span>
        <i><Icon name="arrowUp" size={13} /></i>
      </div>
    </div>
  );
}
