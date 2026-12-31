import { BotSigil, ChromedMark, Icon } from "./icons";

/** Flat product window for the hero. All static; no loops or hover tricks. */
export function HeroStage() {
  return (
    <div className="hero-window" aria-label="chromed workspace preview">
      <div className="hw-bar">
        <span className="hw-brand">
          <ChromedMark size={20} />
          chromed
        </span>
        <span className="hw-pill">team mode</span>
        <span className="hw-live"><i /> live</span>
        <span className="hw-bar-right">
          <span className="hw-repo">chrxmaticc/site</span>
          <Icon name="search" size={15} />
          <Icon name="sliders" size={15} />
        </span>
      </div>
      <div className="hw-body">
        <div className="hw-chat">
          <div className="hw-user">
            <span className="hw-k">you</span>
            <p>audit my repo, fix the readme, and email me the diff.</p>
          </div>

          <div className="hw-plan">
            <div className="hw-plan-hd">
              <span>plan</span>
              <span>3 bots picked</span>
            </div>
            <div className="hw-bot done">
              <BotSigil name="scout" size={24} />
              <b>scout</b>
              <span>read the repo, found 4 issues</span>
              <em>done</em>
            </div>
            <div className="hw-bot done">
              <BotSigil name="fixer" size={24} />
              <b>fixer</b>
              <span>rewrote readme.md</span>
              <em>done</em>
            </div>
            <div className="hw-bot active">
              <BotSigil name="mailer" size={24} />
              <b>mailer</b>
              <span>drafted the summary email</span>
              <em>working</em>
            </div>
          </div>

          <div className="hw-answer">
            <div className="hw-answer-hd">
              <ChromedMark size={18} />
              <b>chromed</b>
              <span>just now</span>
            </div>
            <p>done. readme fixed, two commits staged. the email is waiting for your ok.</p>
            <div className="hw-tools">
              <span><Icon name="gitBranch" size={12} /> readme.md</span>
              <span><Icon name="mail" size={12} /> email draft</span>
              <span><Icon name="shield" size={12} /> approval</span>
            </div>
          </div>

          <div className="hw-input">
            <span>message chromed…</span>
            <i><Icon name="arrowUp" size={13} /></i>
          </div>
        </div>

        <div className="hw-side">
          <div className="hw-side-hd">approvals</div>
          <div className="hw-card">
            <span className="hw-card-ic"><Icon name="gitBranch" size={15} /></span>
            <div>
              <b>commit readme.md</b>
              <small>+18 −6 · waiting for your ok</small>
            </div>
            <span className="hw-yes">approve</span>
          </div>
          <div className="hw-card">
            <span className="hw-card-ic"><Icon name="mail" size={15} /></span>
            <div>
              <b>summary email</b>
              <small>draft ready for you</small>
            </div>
            <span className="hw-yes">approve</span>
          </div>

          <div className="hw-side-hd">diff</div>
          <div className="hw-diff">
            <div className="hw-diff-hd">
              <span><Icon name="file" size={13} /> readme.md</span>
              <span className="add">+18</span>
              <span className="del">−6</span>
            </div>
            <p><span className="ln">12</span><span className="tx">## chromed</span></p>
            <p><span className="ln">13</span><span className="tx del">- old intro line</span></p>
            <p><span className="ln">13</span><span className="tx add">+ run a squad of bots</span></p>
            <p><span className="ln">14</span><span className="tx add">+ sync with GitHub</span></p>
          </div>
        </div>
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
          <ChromedMark size={20} />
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
