"use client";

// Chat pieces: pick menus, tool steps, images, the message view and the team panel.

import React, { useEffect, useRef, useState } from "react";
import { Markdown } from "../md";
import { BotSigil, Icon, type IconName } from "../icons";
import { api, copyToClipboard, type Bot, type ChatMsg, type RepoEdit, type Step, type SubResult } from "./shared";
import { SpotifyEmbedCard, findSpotifyPick } from "./spotify-player";
import type { SubBotView } from "@/lib/plugin-meta";

/* ── pick menu ────────────────────────────────────────── */

export function Pick({
  icon,
  label,
  title,
  value,
  options,
  onChange,
}: {
  icon?: IconName;
  label: string;
  title?: string;
  value: string;
  options: { value: string; label: string; blurb?: string }[];
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="pick" ref={ref}>
      <button type="button" className={`pick-btn ${open ? "open" : ""}`} onClick={() => setOpen((o) => !o)} title={title} aria-haspopup="listbox" aria-expanded={open}>
        {icon && <Icon name={icon} size={14} />}
        <span className="pick-label">{label}</span>
        <Icon name="chevronDown" size={13} className="pick-caret" />
      </button>
      {open && (
        <div className="pick-pop" role="listbox">
          {options.map((o) => (
            <button
              type="button"
              key={o.value}
              role="option"
              aria-selected={o.value === value}
              className={`pick-opt ${o.value === value ? "on" : ""}`}
              onClick={() => {
                onChange(o.value);
                setOpen(false);
              }}
            >
              <span className="po-txt">
                <b>{o.label}</b>
                {o.blurb ? <small>{o.blurb}</small> : null}
              </span>
              {o.value === value && <Icon name="check" size={14} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── chat message ─────────────────────────────────────── */

export function Steps({ steps, open, live }: { steps: Step[]; open?: boolean; live?: boolean }) {
  if (!steps?.length) return null;
  return (
    <details className="steps" open={open || undefined}>
      <summary>
        <Icon name="terminal" size={13} /> {live ? `running ${steps.length} tool call${steps.length > 1 ? "s" : ""}` : `${steps.length} tool call${steps.length > 1 ? "s" : ""}`}
      </summary>
      <ol>
        {steps.map((s, i) => (
          <li key={i}>
            <code>{s.tool}</code> {s.args && s.args !== "{}" ? <span className="dim">({s.args.slice(0, 400)})</span> : null}
            {s.result ? (
              <pre>{s.result.slice(0, 400)}</pre>
            ) : live ? (
              <pre className="dim">running…</pre>
            ) : null}
          </li>
        ))}
      </ol>
    </details>
  );
}

/** Auto-approved repo edit: old vs new lines in chat, with a one-click revert. */
function DiffCard({ e }: { e: RepoEdit }) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");
  async function revert() {
    if (busy || done || !e.revertId) return;
    setBusy(true);
    setErr("");
    try {
      await api("/api/repo/revert", { method: "POST", body: JSON.stringify({ id: e.revertId }) });
      setDone(true);
    } catch (ex: any) {
      setErr(ex?.message || "revert failed");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={`diff-card ${done ? "reverted" : ""}`}>
      <div className="diff-head">
        <span className="tag">{e.created ? "new file" : "auto-committed"}</span>
        <b className="diff-path" title={e.path}>{e.path}</b>
        <span className="diff-stat add">+{e.added}</span>
        <span className="diff-stat del">-{e.removed}</span>
        {e.url ? <a className="diff-link" href={e.url} target="_blank" rel="noreferrer">commit</a> : null}
        <button type="button" className="btn sm diff-revert" onClick={revert} disabled={busy || done || !e.revertId} title="commit the old content back">
          <Icon name={done ? "check" : "refresh"} size={13} /> {done ? "reverted" : busy ? "reverting…" : "revert"}
        </button>
      </div>
      {e.diff && e.diff.length > 0 && (
        <pre className="diff-view">
          {e.diff.map((d, i) => (
            <span key={i} className={`dl ${d.t === "+" ? "add" : d.t === "-" ? "del" : "ctx"}`}>
              {d.t === " " ? "  " : d.t + " "}
              {d.n}
              {"\n"}
            </span>
          ))}
        </pre>
      )}
      {e.more ? <div className="diff-more dim">… {e.more} more changed lines</div> : null}
      {done && <div className="diff-note">reverted — the old content is committed back.</div>}
      {err && <div className="diff-note err"><Icon name="alert" size={12} /> {err}</div>}
    </div>
  );
}

export function EditDiffs({ edits }: { edits?: RepoEdit[] }) {
  if (!edits?.length) return null;
  return (
    <div className="edits">
      {edits.map((e, i) => (
        <DiffCard key={e.revertId || `${e.path}-${i}`} e={e} />
      ))}
    </div>
  );
}

/** What the model is thinking: live while it works, collapsible after. */
export function ThinkingBlock({ text, live }: { text?: string; live?: boolean }) {
  if (!text?.trim()) return null;
  return (
    <details className="think" open={live || undefined}>
      <summary>
        <Icon name="cpu" size={13} /> {live ? "what it's thinking right now" : "what it thought"}
      </summary>
      <pre>{text}</pre>
    </details>
  );
}

export function Images({ images }: { images?: string[] }) {
  if (!images?.length) return null;
  return (
    <div className="imgs">
      {images.map((u, i) => (
        <a key={i} href={u} target="_blank" rel="noreferrer"><img src={u} alt="generated" loading="lazy" /></a>
      ))}
    </div>
  );
}

/** Temporary helper bots spawned by the temp sub-bots plugin. */
export function SubBotList({ list }: { list?: SubBotView[] }) {
  if (!list?.length) return null;
  return (
    <div className="sub-bots">
      {list.map((s) => {
        const running = s.status === "running";
        const bad = s.status === "error";
        return (
          <details key={s.id} className="sub-bot" open={!running}>
            <summary className="h">
              <span className="sb-av">{bad ? <Icon name="alert" size={14} /> : <BotSigil name={s.name} size={22} />}</span>
              <span className="sb-name">{s.name || "helper"}</span>
              {running ? <span className="tag">working</span> : bad ? <span className="tag">failed</span> : <span className="tag">temp</span>}
              {s.model ? <span className="tag">{s.model.split("/").pop()}</span> : null}
              {s.task ? <span className="task" title={s.task}><i>—</i> {s.task}</span> : <span className="task" />}
            </summary>
            <div className="bd">
              {running ? (
                <span className="dim"><span className="thinking"><i /><i /><i /></span> helper is working on its part…</span>
              ) : bad ? (
                <span className="err"><Icon name="alert" size={13} /> {s.error || "helper failed"}</span>
              ) : (
                <Markdown text={s.reply || ""} />
              )}
              {s.steps && s.steps.length > 0 ? <Steps steps={s.steps} /> : null}
            </div>
          </details>
        );
      })}
    </div>
  );
}

/** Clickable next prompts from the follow-up chips plugin. */
export function SuggestionChips({ items, onPick }: { items?: string[]; onPick?: (text: string) => void }) {
  if (!items?.length) return null;
  return (
    <div className="suggest-row">
      {items.map((s) => (
        <button key={s} type="button" className="suggest-chip" disabled={!onPick} onClick={() => onPick?.(s)} title="Send this follow-up">
          {s} <Icon name="arrowUp" size={12} />
        </button>
      ))}
    </div>
  );
}

/* Thumbs up trains the AI (it reuses the liked answer and learns the style).
   Thumbs down asks for a short note about what was wrong. */
function FeedbackBar({
  prompt,
  botId,
  botName,
  reply,
  model,
}: {
  prompt?: string;
  botId?: string;
  botName?: string;
  reply: string;
  model?: string;
}) {
  const [sent, setSent] = useState<"up" | "down" | "">("");
  const [openDown, setOpenDown] = useState(false);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (!prompt) return null;

  async function sendUp() {
    if (busy || sent) return;
    setBusy(true);
    setErr("");
    try {
      await api("/api/feedback", {
        method: "POST",
        body: JSON.stringify({ botId, botName, prompt, reply, rating: "up", model }),
      });
      setSent("up");
      setOpenDown(false);
    } catch (e: any) {
      setErr(e.message || "could not save");
    } finally {
      setBusy(false);
    }
  }

  function pickDown() {
    if (sent) return;
    setOpenDown((o) => !o);
    setErr("");
  }

  async function sendDown(e: React.FormEvent) {
    e.preventDefault();
    if (busy || sent) return;
    if (!comment.trim()) {
      setErr("write what was wrong first");
      return;
    }
    setBusy(true);
    setErr("");
    try {
      await api("/api/feedback", {
        method: "POST",
        body: JSON.stringify({ botId, botName, prompt, reply, rating: "down", comment, model }),
      });
      setSent("down");
      setOpenDown(false);
    } catch (e: any) {
      setErr(e.message || "could not save");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="feedback">
      <button
        type="button"
        className={`fb-btn ${sent === "up" ? "on" : ""}`}
        onClick={sendUp}
        disabled={busy || Boolean(sent)}
        title="Good answer. This trains the AI."
        aria-label="Thumbs up"
        aria-pressed={sent === "up"}
      >
        <Icon name="thumbsUp" size={14} /> <span>good</span>
      </button>
      <button
        type="button"
        className={`fb-btn ${openDown || sent === "down" ? "on" : ""}`}
        onClick={pickDown}
        disabled={busy || Boolean(sent)}
        title="Bad answer. Tell it what went wrong."
        aria-label="Thumbs down"
        aria-pressed={sent === "down"}
      >
        <Icon name="thumbsDown" size={14} /> <span>bad</span>
      </button>
      {sent === "up" && <span className="fb-note">saved. it learns from this and reuses it next time.</span>}
      {sent === "down" && <span className="fb-note">saved. it will avoid this next time.</span>}
      {openDown && !sent && (
        <form className="fb-form" onSubmit={sendDown}>
          <input
            className="inp"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="what was wrong? what should it do instead?"
            autoFocus
            maxLength={600}
            aria-label="Feedback for the bad answer"
          />
          <button className="btn pri sm" disabled={busy || !comment.trim()} type="submit">
            {busy ? "saving…" : "send feedback"}
          </button>
        </form>
      )}
      {err && <span className="fb-err">{err}</span>}
    </div>
  );
}

export function MessageView({
  m,
  elapsed,
  canRegenerate,
  onRegenerate,
  onAsk,
}: {
  m: ChatMsg;
  elapsed: number;
  canRegenerate?: boolean;
  onRegenerate?: () => void;
  /** Send a suggestion chip as the next user message. */
  onAsk?: (text: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const spotifyPick = m.kind === "bot" ? findSpotifyPick(m.steps) : null;

  async function copy() {
    const ok = await copyToClipboard(m.text || "");
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    }
  }

  if (m.kind === "user") {
    return (
      <div className="msg user">
        <div className="bub">
          {m.text}
          {m.files && m.files.length > 0 && (
            <div className="files">
              {m.files.map((f) => (
                <span className="file-tag" key={f}><Icon name="file" size={12} /> {f}</span>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (m.kind === "team") {
    const running = Boolean(m.pending);
    return (
      <div className="msg bot">
        <div className="av"><Icon name="users" size={17} /></div>
        <div className="col">
          <div className="who">
            <span>team</span>
            {m.results && m.results.length > 0 && !running && <span className="mdl">{m.results.length} bot{m.results.length > 1 ? "s" : ""}</span>}
          </div>
          {running ? (
            <div className="bub">
              <span className="thinking"><i /><i /><i /></span>
              <span className="dim thinking-txt">the bots are all working on it{elapsed > 0.3 ? ` · ${elapsed.toFixed(1)}s` : "…"}</span>
            </div>
          ) : (
            <>
              {m.text && (
                <div className="bub">
                  <Markdown text={m.text} />
                </div>
              )}
              {m.text && (
                <div className="msg-actions">
                  <button type="button" className="icon-btn" onClick={copy} title="Copy reply">
                    <Icon name={copied ? "check" : "copy"} size={14} /> <span>{copied ? "copied" : "copy"}</span>
                  </button>
                  {canRegenerate && onRegenerate && (
                    <button type="button" className="icon-btn" onClick={onRegenerate} title="Run this prompt again">
                      <Icon name="refresh" size={14} /> <span>retry</span>
                    </button>
                  )}
                </div>
              )}
              {m.text && m.prompt && (
                <FeedbackBar prompt={m.prompt} botName="team" reply={m.text} model={m.model} />
              )}
              {m.results && m.results.length > 0 && (
                <div className="sub-bots">
                  {m.results.map((r, i) => (
                    <details key={i} className="sub-bot" open={!r.error}>
                      <summary className="h">
                        <span className="sb-av">{r.error ? <Icon name="alert" size={14} /> : <BotSigil name={r.name} size={22} />}</span>
                        <span className="sb-name">{r.name || "bot"}</span>
                        {r.model ? <span className="tag">{r.model.split("/").pop()}</span> : null}
                        {r.task ? <span className="task" title={r.task}><i>—</i> {r.task}</span> : <span className="task" />}
                      </summary>
                      <div className="bd">
                        <Markdown text={r.reply || ""} />
                        {(() => {
                          const p = findSpotifyPick(r.steps);
                          return p ? <SpotifyEmbedCard pick={p} /> : null;
                        })()}
                        <Images images={r.images} />
                        <Steps steps={r.steps || []} />
                      </div>
                    </details>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  // single bot message
  return (
    <div className="msg bot">
      <BotSigil name={m.botName} size={32} className="msg-sigil" />
      <div className="col">
        <div className="who">
          <span>{m.botName || "chromed"}</span>
          {m.model && <span className="mdl">{m.model.split("/").pop()}</span>}
        </div>
        {m.pending ? (
          <div>
            <ThinkingBlock text={m.thinking} live />
            {m.text ? (
              <div className="bub">
                <Markdown text={m.text} />
              </div>
            ) : null}
            {m.steps && m.steps.length > 0 ? <Steps steps={m.steps} open live /> : null}
            {m.edits && m.edits.length > 0 ? <EditDiffs edits={m.edits} /> : null}
            {m.subBots && m.subBots.length > 0 ? <SubBotList list={m.subBots} /> : null}
            {spotifyPick ? <SpotifyEmbedCard pick={spotifyPick} /> : null}
            {!m.text && !m.thinking && !(m.steps && m.steps.length) && !(m.subBots && m.subBots.length) && !spotifyPick ? (
              <div className="bub">
                <span className="thinking"><i /><i /><i /></span>
                <span className="dim thinking-txt">thinking{elapsed > 0.3 ? ` · ${elapsed.toFixed(1)}s` : "…"}</span>
              </div>
            ) : (
              <div className="live-running">
                <span className="thinking"><i /><i /><i /></span>
                <span className="dim thinking-txt">working{elapsed > 0.3 ? ` · ${elapsed.toFixed(1)}s` : "…"}</span>
              </div>
            )}
          </div>
        ) : (
          <>
            <ThinkingBlock text={m.thinking} />
            <div className="bub" style={m.error ? { color: "var(--text)" } : undefined}>
              {m.error && <span className="err-badge"><Icon name="alert" size={13} /> error</span>}
              <Markdown text={m.text} />
            </div>
          </>
        )}
        {spotifyPick && !m.error && <SpotifyEmbedCard pick={spotifyPick} />}
        {!m.pending && <Images images={m.images} />}
        {!m.pending && <Steps steps={m.steps || []} />}
        {!m.pending && <EditDiffs edits={m.edits} />}
        {!m.pending && <SubBotList list={m.subBots} />}
        {!m.pending && <SuggestionChips items={m.suggestions} onPick={onAsk} />}
        {!m.pending && (m.text || m.images?.length) && (
          <div className="msg-actions">
            {m.text && (
              <button type="button" className="icon-btn" onClick={copy} title="Copy reply">
                <Icon name={copied ? "check" : "copy"} size={14} /> <span>{copied ? "copied" : "copy"}</span>
              </button>
            )}
            {canRegenerate && onRegenerate && (
              <button type="button" className="icon-btn" onClick={onRegenerate} title="Run this prompt again">
                <Icon name="refresh" size={14} /> <span>retry</span>
              </button>
            )}
          </div>
        )}
        {!m.pending && !m.error && m.text && m.prompt && (
          <FeedbackBar prompt={m.prompt} botId={m.botId} botName={m.botName} reply={m.text} model={m.model} />
        )}
      </div>
    </div>
  );
}

/* ── team panel ───────────────────────────────────────── */

export function TeamPanel({ bots }: { bots: Bot[] }) {
  const [prompt, setPrompt] = useState("");
  const [strategy, setStrategy] = useState<"parallel" | "team">("team");
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<SubResult[]>([]);
  const [final, setFinal] = useState("");
  const [err, setErr] = useState("");
  const enabled = bots.filter((b) => b.enabled !== false);

  async function go(e: React.FormEvent) {
    e.preventDefault();
    if (!prompt.trim() || busy) return;
    setBusy(true);
    setErr("");
    setResults([]);
    setFinal("");
    try {
      const r = await api("/api/team/run", { method: "POST", body: JSON.stringify({ prompt, strategy }) });
      setResults(r.results || []);
      setFinal(r.final || "");
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <form className="card" onSubmit={go}>
        <h3><Icon name="users" size={17} /> run the team</h3>
        <div className="desc">{enabled.length} bot{enabled.length === 1 ? "" : "s"} enabled. they all work at once.</div>
        <textarea className="inp" rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="e.g. look at my repo, find the bugs, and draft a release email" />
        <div className="rowflex" style={{ marginTop: 12 }}>
          <label className={`chk ${strategy === "team" ? "on" : ""}`}><input type="radio" checked={strategy === "team"} onChange={() => setStrategy("team")} /> split + merge (planner assigns bots)</label>
          <label className={`chk ${strategy === "parallel" ? "on" : ""}`}><input type="radio" checked={strategy === "parallel"} onChange={() => setStrategy("parallel")} /> everyone answers the same prompt</label>
          <button className="btn pri" style={{ marginLeft: "auto" }} disabled={busy || !prompt.trim() || !enabled.length}>
            {busy ? "working…" : "run team"} {!busy && <Icon name="arrowRight" size={15} />}
          </button>
        </div>
      </form>
      {err && <div className="card"><span className="err"><Icon name="alert" size={14} /> {err}</span></div>}
      {busy && <div className="card"><span className="thinking"><i /><i /><i /></span> <span className="dim thinking-txt">the team is working…</span></div>}
      {final && (
        <div className="card">
          <h3><Icon name="layers" size={17} /> merged answer</h3>
          <div className="bub"><Markdown text={final} /></div>
        </div>
      )}
      {results.map((r, i) => (
        <div className="card" key={i}>
          <h3>
            {r.error ? <Icon name="alert" size={16} /> : <BotSigil name={r.name} size={22} />}
            {r.name} {r.model && <span className="tag">{r.model.split("/").pop()}</span>}
          </h3>
          <div className="bub"><Markdown text={r.reply || ""} /></div>
          <Images images={r.images} />
          <Steps steps={r.steps || []} />
        </div>
      ))}
    </>
  );
}

/* ── bots panel ───────────────────────────────────────── */
