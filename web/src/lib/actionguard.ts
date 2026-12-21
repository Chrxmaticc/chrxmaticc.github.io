// Catch replies that only promise an action ("let me edit the file", "i'll update it")
// or claim it is done when no tool ran, so the agent loop can push the model back
// into tool calling instead of ending the turn with words only.

const ACTION_VERBS =
  "edit|editing|write|writing|update|updating|create|creating|fix|fixing|run|running|check|checking|look|looking|read|reading|open|opening|pull|pulling|fetch|fetching|search|searching|commit|committing|push|pushing|apply|applying|change|changing|remove|removing|delete|deleting|add|adding|rename|renaming|build|building|install|installing|test|testing|make|making|do|doing|start|starting|grab|grabbing|load|loading|inspect|inspecting|scan|scanning|save|saving|patch|patching|set|setting|put|putting|drop|dropping|ship|shipping|try|trying|handle|handling|rewrite|rewriting|replace|replacing|move|moving|copy|copying|clone|cloning";

const PROMISE_RE = new RegExp(
  `\\b(?:i'?ll|i will|i'?m going to|i am going to|i'?m gonna|i am gonna|gonna|let me|i'?m about to|about to|now i'?ll|next,?\\s*i'?ll|let'?s|i'?m going)\\s+(?:just\\s+|quickly\\s+|go ahead and\\s+|first\\s+|try to\\s+)?(?:${ACTION_VERBS})\\b|\\b(?:i'?m on it|working on it|on it now|give me a (?:sec|second|moment)|one sec)\\b`,
  "i"
);

/** The user asked for a file/code change. */
const EDIT_ASK_RE =
  /\b(?:edit|change|update|fix|write|rewrite|create|add|delete|remove|rename|patch|replace|modify|commit|push|make|put)\b[\s\S]{0,80}\b(?:file|files|readme|code|repo|repository|page|site|css|html|js|jsx|ts|tsx|json|config|script|component|style|styles|function|route|bug|feature|folder)\b|\b(?:file|files|readme|repo|repository|code|bug|feature)\b[\s\S]{0,50}\b(?:edit|change|update|fix|write|rewrite|create|add|delete|remove|rename|patch|replace|modify|broke|broken|wrong)\b/i;

const CLAIM_DONE_RE =
  /\b(?:i'?ve|i have|i just|i already|already)\s+(?:just\s+)?(?:edited|updated|fixed|written|wrote|created|changed|added|removed|deleted|renamed|patched|replaced|committed|pushed|made|saved|rewritten)\b|\b(?:done|all set|finished)[.!,]/i;

/** True when a short reply announces a future action instead of calling a tool. */
export function looksLikeActionPromise(text: string): boolean {
  const t = String(text || "").trim();
  return t.length > 0 && t.length < 1400 && PROMISE_RE.test(t);
}

/** True when the user asked for a file or code change. */
export function looksLikeEditAsk(text: string): boolean {
  return EDIT_ASK_RE.test(String(text || ""));
}

/** True when a short reply claims the change is already done. */
export function looksLikeClaimDone(text: string): boolean {
  const t = String(text || "").trim();
  return t.length > 0 && t.length < 1400 && CLAIM_DONE_RE.test(t);
}

/** Tools that change something outside the chat. */
export const SIDE_EFFECT_TOOL_RE = /^(repo_write_file|repo_create_issue|send_email|remember)$/;

/** System note pushed back to the model when it narrated an action but made no tool call. */
export function actionNudge(opts: { tools: string[]; editTools: boolean; claimedDone: boolean }): string {
  const list = opts.tools.length ? opts.tools.join(", ") : "none";
  const how = opts.editTools
    ? "To edit files: call repo_read_file for the current file if you need it, then repo_write_file with repo, path, the full new content and a commit message (it waits for the user's approval unless auto-approve is on)."
    : "File writing (repo_write_file) is not enabled for this bot. Tell the user to tick repo_write_file in the bot's tools, then try again.";
  return (
    "system note (not a new request): " +
    (opts.claimedDone
      ? "you said it was done, but no tool changed anything yet."
      : "you said what you were going to do, but you made no tool call and nothing happened yet.") +
    ` Do not narrate or promise. Call the tool now in this same turn. Enabled tools: ${list}. ${how} If you truly need no tool, answer the user directly and do not promise a later action.`
  );
}
