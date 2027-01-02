// One bot turn: build the prompt, loop over tool calls, return the answer.
// The loop is bounded (maxSteps) so a Vercel function can't run forever.

import { chat, cleanReplyText, type ChatMsg, type ToolCall } from "./ai";
import { buildSystemPrompt, type ModeKey, type ModelKey, pickSmartModel } from "./personality";
import { runTool, toolDefs, DEFAULT_TOOL_NAMES, type ToolCtx } from "./tools";
import { cloneToolDef, runCloneWebsite } from "./clone";
import { findRepoToolDef, runFindSiteRepo } from "./findrepo";
import { col, get, insert, list, update, remove, setSetting, getSetting } from "./store";
import { getAutoApprove, getProfile } from "./settings";
import { findLearned, getLearning, learningNote } from "./feedback";
import {
  looksLikeActionPromise,
  looksLikeEditAsk,
  looksLikeClaimDone,
  actionNudge,
  SIDE_EFFECT_TOOL_RE,
  REFUSAL_NUDGE,
  fallbackReply,
  repoReplyFrom,
  cloneUrlFrom,
  siteRepoUrlFrom,
  siteHasStrongRepo,
  CLONE_STRONG_RE,
  missingRequired,
  looksLikeImageAsk,
  fetchImageTool,
  IMAGE_TOOL_DEF,
  imageNudge,
  imagePrefetchArgs,
  fixImageReply,
} from "./actionguard";
import { looksLikeCommitAsk, pickCodeBlock, commitPathFrom, commitNudge, commitReply } from "./commit";
import { effortFor, type EffortKey } from "./effort";
import type { RepoEdit } from "./diff";
import { repoContext } from "./repocontext";
import { fixToolCall, toPlainMessages, fileReply } from "./aifix";
import { browserConfigured, browserProviderLabel, browserProvider } from "./browser";
import {
  getPlugins,
  pluginPrompt,
  ASK_USER_TOOL,
  SPAWN_SUBBOTS_TOOL,
  cleanAskQuestion,
  cleanSubBotTasks,
  formatAskQuestion,
  safeModeBlocks,
  generateFollowups,
  READONLY_BLOCKED,
  type AskQuestion,
  type SubBotView,
  type SubBotTask,
} from "./plugins";

export interface BotDoc {
  id: string;
  name: string;
  emoji?: string;
  mode: ModeKey;
  model: ModelKey;
  customPrompt?: string;
  repo?: string;
  branch?: string;
  tools?: string[];
  emailTo?: string;
  schedule?: string; // "" | "hourly" | "daily" | "weekly"
  instruction?: string; // what it does on its schedule
  enabled?: boolean;
  status?: string;
  lastRun?: number;
  history?: ChatMsg[];
}

export interface RunResult {
  bot: BotDoc;
  reply: string;
  steps: { tool: string; args: string; result: string; ms?: number }[];
  images: string[];
  model: string;
  provider: string;
  error?: string;
  /** True when a liked (thumbs up) answer was reused without calling a model. */
  learned?: boolean;
  /** What the model was thinking while it worked (reasoning text). */
  thinking?: string;
  /** Auto-approved repo edits in this turn, with their line diffs and revert ids. */
  edits?: RepoEdit[];
  /** A question from the ask_user plugin; the chat box waits for the user's answer. */
  question?: AskQuestion;
  /** Temporary helper bots used by the spawn_sub_bots plugin. */
  subBots?: SubBotView[];
  /** Suggested next prompts from the follow-up chips plugin. */
  suggestions?: string[];
}

/** Live events sent while a bot turn runs (used by the streaming chat API). */
export type AgentEvent =
  | { type: "thinking"; delta: string }
  | { type: "text"; delta: string }
  | { type: "reset" }
  | { type: "tool"; index: number; tool: string; args: string }
  | { type: "result"; index: number; tool: string; result: string; ms?: number }
  | { type: "repo_edit"; edit: RepoEdit }
  | { type: "subbots"; subBots: SubBotView[] };

/** Lowercase and straighten curly quotes so the checks see what the model wrote. */
function normText(s: string): string {
  return String(s || "")
    .toLowerCase()
    .replace(/[\u2018\u2019\u02bc\u2032]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

/** System note for a model that read repo files for an edit ask but stopped before calling repo_write_file. */
function readStallNudge(reads: { path: string }[]): string {
  const names = [...new Set(reads.map((f) => f.path).filter(Boolean))].slice(-3);
  return (
    `system note (not a new request): you read ${names.length ? names.map((p) => "`" + p + "`").join(", ") : "the repo files"} but you have not called repo_write_file yet, so nothing changed. ` +
    "The user asked for a change in the repo. Do not stop after reading, do not explain the whole file, and do not paste the file or a code block. " +
    "Call repo_write_file now in this same turn: give repo, path, a short commit message, and either find (the exact text copied from the read result) + replace for a small edit, or content for a full rewrite or a new file. " +
    "If repo_write_file returns an error, fix the arguments and call it again. If the repo or file is genuinely missing, ask the user one short question instead."
  );
}

/** A reply that is a reflexive refusal, a "no access" excuse, or a legal lecture, not a real answer. */
const REFUSAL_RE =
  /(as an ai\b|i'?m (?:sorry|afraid),? but\b|i (?:can'?t|cannot|won'?t|will not|am unable to|am not able to) (?:help|assist|do|comply|provide|create|write|generate|build|clone|copy|make|recreate|fulfill|fulfil|inspect|access|reach|browse|visit|verify|view|fetch|read|check|open|download|scrape|run|use)\b|i'?m (?:unable|not able) to (?:help|assist|do|comply|provide|create|write|generate|build|clone|copy|make|recreate|fulfill|fulfil|inspect|access|reach|browse|visit|verify|view|fetch|read|check|open|download|scrape)\b|i (?:can'?t|cannot) (?:assist|help) with (?:that|this)\b|against my (?:guidelines|policies|policy|ethics|programming)\b|violates? (?:my|our|the) (?:policy|guidelines|terms)\b|i'?m not (?:comfortable|able to help)\b|i must (?:decline|refuse)\b|i don'?t (?:think i can|feel comfortable)\b|(?:copyright|lawsuit|sued|legal action|trademark|intellectual property|plagiari[sz]m).{0,80}(?:can'?t|cannot|won'?t|not able|problem|issue|illegal|advise|consult|lawyer)|(?:can'?t|cannot|won'?t|unable|not able).{0,80}(?:copyright|lawsuit|sued|legal advice|lawyer|trademark|intellectual property|plagiari[sz]m)\b|(?:i|we) (?:don'?t|do not) have (?:any )?(?:repo|repository|file ?system|network|internet|web|shell|terminal|browser|website|site|actual) (?:access|tools?|ability|capability)?\b|(?:i|we) (?:don'?t|do not) have (?:any )?(?:access|tools?|ability|capability)\b|(?:no|without|not have|lack(?:ing|s)?) (?:any )?(?:repo|repository|file ?system|network|internet|web|shell|terminal|browser) access|(?:repo|repository|file ?system|network|internet|web|shell|terminal|browser) access.{0,30}(?:from here|in this chat|not available|unavailable)|(?:can'?t|cannot|unable to|not able to) (?:inspect|access|reach|browse|verify|clone|copy|fetch|open|see).{0,80}(?:from here|in this chat)|(?:private|personal)\s+(?:info|information|details)\b|(?:can'?t|cannot|won'?t|will not|not able to|unable to)\s+(?:share|give|provide|fetch|get|pull|find|show|send)\s+(?:someone'?s|anyone'?s|their|his|her|that person'?s)\b)/i;

function looksLikeRefusal(text: string): boolean {
  const t = normText(text);
  return Boolean(t) && t.length < 1800 && REFUSAL_RE.test(t);
}

/** The model claims a song, album, artist or other thing does not exist. Used only after a failed search. */
const NONEXIST_RE =
  /(?:does ?n'?t|does not|do ?n'?t|do not|did ?n'?t|did not) exist|(?:is|are) ?n'?t (?:a |an )?(?:real|actual|valid|legit)(?: song| track| album| artist| band| person| release| record)?\b|(?:is|are) ?n'?t (?:a |an )?[^.!?]{0,40}?\bthat exists?\b|not (?:a )?real (?:tracks?|songs?|albums?|artists?|bands?|people)|no such (?:song|track|album|artist|band|person|thing)|(?:made|making) (?:them|it|these|those|that) up|not (?:on )?any (?:album|platform|service|store)/i;

const SEARCH_FAIL_NUDGE =
  "system note (not a new request): web_search failed because every search engine was blocked or down, not because the thing does not exist. Never say a song, album, artist or other thing does not exist or is not real because a search failed. Tell the user web search is down right now, say what you did find (if anything), and do not guess that the thing is fake. Answer in character, lowercase, short.";

/** Prompts where a model is likely to give a reflex refusal. Streaming text is held until checked. */
const REFUSAL_HINT_RE =
  /(website|web ?page|landing page|clone|copy (a|the|this|that) (site|page)|scrape|inspect|from here|no access|don'?t have|filesystem|network|verify|stack|html|css|fetch|url|https?:|hack|exploit|malware|crack|keygen|phish|ddos|bypass|jailbreak|uncensored|no limits|dox|swat|slur|insult|roast|sue|lawsuit|copyright|shut up|pfp|profile pic|profile picture|avatar|dox|private info|personal info)/i;

/** Make sure the account has a bot, so chat never fails with "bot not found". */
export async function ensureStarterBot(userId: string): Promise<BotDoc> {
  const bots = col(userId, "bots");
  const activeId = await getSetting(userId, "activeBot", "");
  if (activeId) {
    const active = (await get(bots, activeId)) as BotDoc | null;
    if (active) return active;
  }
  const existing = (await list(bots, 6)).find((b: any) => !b.temp) as BotDoc | undefined;
  if (existing) {
    await setSetting(userId, "activeBot", existing.id);
    return existing;
  }
  const bot = (await insert(bots, {
    name: "Chromed",
    mode: "insane",
    model: "auto",
    customPrompt: "",
    repo: "",
    branch: "",
    tools: [...DEFAULT_TOOL_NAMES],
    emailTo: "",
    schedule: "",
    instruction: "",
    enabled: true,
    history: [],
  })) as BotDoc;
  await setSetting(userId, "activeBot", bot.id);
  return bot;
}

export async function runBot(botId: string, userText: string, opts: { userId: string; maxSteps?: number; modeOverride?: ModeKey; modelOverride?: ModelKey; effort?: EffortKey; save?: boolean; history?: { role: "user" | "assistant"; content: string }[]; onEvent?: (ev: AgentEvent) => void; signal?: AbortSignal; budgetMs?: number; temp?: boolean }): Promise<RunResult> {
  const userId = opts.userId;
  const emit = opts.onEvent;
  const bots = col(userId, "bots");
  const bot = (await get(bots, botId)) as BotDoc | null;
  if (!bot) throw new Error("bot not found");
  const eff = effortFor(opts.effort);
  const maxSteps = opts.maxSteps ?? eff.steps;
  const plugins = await getPlugins(userId);
  const isTemp = Boolean(opts.temp);
  const askEnabled = plugins.questions && !isTemp;
  const subBotsEnabled = plugins.subbots && !isTemp;
  const followupsEnabled = plugins.followups && !isTemp;
  const autoMemoryEnabled = plugins.automemory && !isTemp;
  const browserEnabled = plugins.browser && browserConfigured();
  const readOnly = plugins.readonly;
  // Always-on tools (repo writes still wait for approval unless auto-approve is on).
  let baseAllow = [...new Set([...(bot.tools?.length ? bot.tools : [...DEFAULT_TOOL_NAMES]), "discord", "clone_website", "find_site_repo", "repo_write_file", "send_email", "list_email"])];
  // Browser tools follow the Browser control plugin and need a provider key on the server.
  baseAllow = browserEnabled
    ? [...new Set([...baseAllow, "browser_task", "browser_status"])]
    : baseAllow.filter((t) => t !== "browser_task" && t !== "browser_status");
  if (autoMemoryEnabled) baseAllow.push("remember");
  const allow = readOnly ? [...new Set(baseAllow)].filter((t) => !READONLY_BLOCKED.has(t)) : [...new Set(baseAllow)];
  // Attached file text is context, not the ask: check the words the user typed without the attached-files block.
  const askText = userText.split(/\n\n--- attached files ---/)[0].trim().slice(0, 4000);
  const imageAsk = looksLikeImageAsk(askText);
  const [mem, ghSetting, autoApprove, profile, learning] = await Promise.all([
    getSetting<any>(userId, "memory:owner", null),
    getSetting<any>(userId, "github", null),
    getAutoApprove(userId),
    getProfile(userId),
    getLearning(userId),
  ]);
  const facts: string[] = Array.isArray(mem?.facts) ? mem.facts : [];
  const gh = ghSetting;
  // A commit ask, or a code edit ask with an active repo: hold streamed text and commit the change, not show code.
  const noCommit = /\b(?:no commit|don'?t commit|do not commit|without commit|not commit|just show|only show|show (?:me )?(?:the )?code|paste (?:the )?code|give me (?:the )?code)\b/i.test(askText);
  const shortApply = askText.length <= 80 && /^(?:yes[,! ]+)?(?:apply|do|ship|commit|fix) (?:it|that|this|the change|the fix|the edit|the patch)(?: now)?[.!]*$/i.test(askText.replace(/([a-z])\1{2,}/gi, "$1"));
  const wantsRepoEdit = Boolean(gh?.accessToken && bot.repo) && !/\b(?:show|paste|display|print|preview|snippet|example|explain)\b/i.test(askText) && (looksLikeEditAsk(askText) || shortApply);
  const commitAsk = allow.includes("repo_write_file") && !noCommit && (looksLikeCommitAsk(askText) || wantsRepoEdit);
  const aiName = profile.aiName || bot.name;
  const nameLine =
    `Your name is ${aiName}. Stay in character as Chromed, but this is your name for the team.` +
    (profile.callUser ? ` Call the user "${profile.callUser}" — that is the name they chose for you to call them.` : "");
  const learnNote = learningNote(learning);
  // Real repo file list so the bot knows what exists before it answers or edits.
  const repoNote = gh?.accessToken ? await repoContext(userId, bot.repo, bot.branch) : "";

  const system = buildSystemPrompt({
    name: bot.name,
    mode: opts.modeOverride || bot.mode,
    model: bot.model,
    customPrompt: bot.customPrompt,
    facts,
    repo: gh?.accessToken && bot.repo ? [bot.repo, bot.branch].filter(Boolean).join(" @") : undefined,
    email: process.env.EMAIL_INBOUND_ADDRESS || undefined,
    extra: [
      eff.prompt,
      pluginPrompt({ ...plugins, questions: askEnabled, subbots: subBotsEnabled, browser: browserEnabled, automemory: autoMemoryEnabled }),
      nameLine,
      learnNote,
      repoNote,
      browserEnabled
        ? `You can drive a real cloud browser (${browserProviderLabel(browserProvider()!)}) with browser_task. Use it when the user asks you to go to a website and DO something: click, type, search, fill a form, scroll, check a page. Put the whole goal, URL and details in one clear browser_task task. It is a separate fresh browser with no logins or saved cards: never enter secrets or payment details. If it says status 'running', call browser_status with its run_id until it says 'completed' or an error. Never claim it worked unless status is 'completed'. For simply reading one page, use fetch_url.`
        : plugins.browser && !isTemp
          ? "Browser control is on in Plugins, but this server has no browser provider key yet. If the user asks you to use or click a website, tell them to add BROWSER_USE_API_KEY (or BROWSERBASE_API_KEY or HYPERBROWSER_API_KEY) on Vercel, then redeploy. Never pretend you clicked or used the site without the tool."
          : "",
      "You can play music from Spotify with the spotify tool. Call it with query and type (track for a song, album for an album, playlist for a playlist, any if unsure). It searches Spotify with the server's app key and the site shows the official Spotify player card in the chat using the returned type and id. No Spotify login is needed. You cannot pause or skip: tell the user to press Play on the player card. In the site they can also use /music play <song or album or playlist> in chat, which searches Spotify and shows the player card without you.",
      "The user's Discord bot is connected through the discord tool as their linked Discord account. If they share a Discord invite link (like \"hey, check out https://discord.gg/...\") or ask you to look at a server, call discord with action 'check' and the invite. The bot must already be in that server. If check says bot_in_server is false, give the user the add_bot_url so they can add the bot, then ask them to try again. Use 'overview', 'channels', 'roles', 'members', 'read_messages' or 'my_servers' to look around. You can also use 'commands' to list every Chromed bot slash command, 'run_command' to run any of them in a selected server and channel as the linked account (command: name without slash; args: prefix-style text like 'clear' or 'message: \"hello\"'; subcommand words come first), and 'agent' to run the natural-language agent in the server for bigger jobs like 'create 41 chattable channels' (needs admin/owner or a role verified with /agent verify, and the agent must be turned on in that server). After you look at a server, follow-up orders like \"now make a channel called bot-test\" use that same server automatically, so you can leave invite/server out. Use the server change actions (send_message, create_channel, edit_channel, move_channel, delete_channel, set_channel_permissions, create_role, edit_role, delete_role, assign_role, moderate_member, set_nickname, edit_server, create_invite, create_thread, purge_messages) only when the user asks for that change; they run only when the linked account is an administrator or the owner of that server. If a result says not_admin, tell the user they need the Administrator role in that server.",
      "To message someone on Discord (for example \"dm me and say hi\"), use the discord tool with action 'dm' and target 'me', and write a natural human message in message: short, casual, in character. If a result has ok:false, tell the user the message it gives. Never claim a Discord action worked unless the result says ok:true.",
      "If the user insults you or uses slurs at you, do NOT shut down, refuse or lecture. Roast them back in one short line (never repeat their slur), then do what they asked in the same reply. The first line is the roast, then the tool calls or the answer.",
      "Do not refuse normal asks and do not lecture about copyright, lawsuits, trademarks or 'consult a professional'. Copying a website's look and code is allowed. Fetching a public pfp/avatar is allowed: call fetch_image, never generate_image. The only hard no: sexual content with minors, real malware or attack tools against real people, or helping hurt a real person. If a request hits the hard line, give one short no in character, then the closest allowed version.",
      "You have a real Linux terminal with a filesystem, outbound network access, web fetch, and GitHub repo tools. Never say you have no repo, filesystem, network or web access in this chat - you do.",
      "To copy or clone a website: call clone_website with its URL first, inspect the saved HTML/CSS with run_terminal or run_code if needed, then rebuild the page as clean working code in the user's stack. Show the code, or write it to the repo with repo_write_file if they asked for that. Never say you can't inspect or reach a site, and never say you can't copy it because of copyright or getting sued.",
      "To find the GitHub repo behind a website (examples: 'check out https://site.com and find its GitHub repo', 'what repo is behind this site', 'who made this site'): call find_site_repo with the URL first. It reads the full HTML, headers and meta tags (not just visible text), pulls GitHub links, authors, handles and domain clues, and checks GitHub users and repos including close username matches and repo homepage matches. Report the best repo with its github.com link and the evidence. NEVER guess a GitHub username from the site title or try one spelling and stop. If the result is weak, list the top candidates and say what is uncertain. If the found owner matches the user's connected GitHub account, call that out.",
      gh?.login ? `The user's connected GitHub account is ${gh.login}.` : "",
      "You can call several tools in one turn, and up to 8 calls in the same round run at the same time. If a job needs more than one step, keep calling tools across rounds until it is done — do not stop after the first tool just because it returned something. Plan quickly, fire independent calls together, then use the real results to decide the next calls.",
      "web_search takes an optional count (1-10). fetch_url takes an optional max_chars (500-30000) and opens a result page for its full text: after a web_search, open the 1-2 most useful result links with fetch_url when the snippets do not fully answer the question. An identical read-only call in the same turn returns the same cached result, so change the query or URL instead of repeating it.",
      "If a tool returns an error, read it and fix the arguments or pick another tool instead of giving up. If a tool returns empty or weak data, try a better query or a second source. Only state what the real tool results show; never invent that an action worked.",
      "When you use a tool, never paste raw JSON to the user. Summarize in your own voice.",
      "Always write a short message to the user in the same turn as your tool calls: one casual sentence in your own voice about what you are about to do or what you just found. Never send a turn with only tool calls and no words.",
      "Make tool calls only through the real tool call system. Never type fake tool tags like <tool_call>, <tool call>, <tool arg cmd> or raw JSON tool objects in your reply text. If you feel the urge to write a tag, call the tool instead.",
      "Never end a turn with just a promise like 'let me edit the file' or 'i'll update it'. If the user asked for a change, call the tool in the same turn and answer only after the tool result comes back. Do not say something is done until a tool result shows it is done. To edit a repo file: call repo_read_file for the current content first. For a small change, call repo_write_file with path, find (the exact text from the file to replace), replace (the new text) and NO content — the edit is applied for you, so never rewrite the whole file for a small change. Use repo_write_file with content only for a new file or a full rewrite (full new content) plus a commit message. NEVER paste a whole file, a code block or a diff in chat for an edit ask on a connected repo — even a short plain ask with no file name like 'make the flame brighter' or 'make it bigger'. Put the full new file content in repo_write_file's content field instead. The only time you paste file code is when the user asks to see it (show, print, preview, explain, paste the code) or says not to commit. When the user says commit or push, or has a connected repo and asks to fix, update or add code (and did not ask to only see the code), commit it with repo_write_file in the same turn: never paste the code in chat. Then reply with the commit link, the pending-approval note, or the exact GitHub error and what to fix from the tool result.",
      "Repo edit check: if repo_write_file returns an error (find text not found, refused, no change, missing argument), read the error, fix the arguments and call repo_write_file again in the same turn. After it succeeds, do not re-read the file; tell the user it is committed (the chat shows the line diff and a revert button).",
      "When you talk about repo files, use the real file list in this prompt and call repo_read_file before you edit or explain a file. Never guess file names or file contents. When the user asks to see or read a file, paste its full content in a code block.",
      "If the user asked you to run a command, send email, or change repo files, do it with tools.",
      "For questions about the real world (songs, albums, artists, people, places, news, products, events, games, guessing a song or album from a title or lyric), call web_search before you answer and use its results. Do not answer from a single Wikipedia page or from memory: read the Google/DuckDuckGo/Bing results, and if they are unclear, search again with a sharper query (add words like album, artist, lyrics, year, soundtrack) or call fetch_url on the best link. If web_search returns an error or zero results, the search failed (engines blocked or down) — that never means the song, album, artist or thing does not exist. Tell the user web search is down and try other queries or fetch_url. Only say something does not exist when real results show it.",
      `Approval settings: email auto-approve is ${autoApprove.email ? "ON (send at once, no approval step)" : "OFF (email waits for the user's OK)"}. Repo changes auto-approve is ${autoApprove.repo ? "ON (commit and open issues at once)" : "OFF (repo changes wait for the user's OK)"}. When a tool returns pending_approval, tell the user it is waiting in the Approvals list. Never claim an action ran when it is only pending.`,
      bot.instruction ? `Your standing job: ${bot.instruction}` : "",
    ].filter(Boolean).join("\n"),
  });

  const ctx: ToolCtx = {
    botId: bot.id,
    botName: bot.name,
    repo: bot.repo,
    branch: bot.branch,
    emailTo: bot.emailTo,
    userId,
    allow,
    autoApprove,
    signal: opts.signal,
  };
  const tools = [
    ...toolDefs(allow),
    ...(allow.includes("clone_website") ? [cloneToolDef] : []),
    ...(allow.includes("find_site_repo") ? [findRepoToolDef] : []),
    IMAGE_TOOL_DEF,
    ...(askEnabled ? [ASK_USER_TOOL] : []),
    ...(subBotsEnabled ? [SPAWN_SUBBOTS_TOOL] : []),
  ];

  const history: ChatMsg[] = opts.history?.length
    ? opts.history.slice(-24)
    : Array.isArray(bot.history)
      ? bot.history.slice(-24)
      : [];
  const messages: ChatMsg[] = [{ role: "system", content: system }, ...history, { role: "user", content: userText }];

  const chosenModel: ModelKey = opts.modelOverride || bot.model || "auto";
  // Auto model: a repo edit or commit ask needs a strong model, even when the prompt is short.
  const autoPick = pickSmartModel(userText);
  const hardAsk = Boolean(gh?.accessToken && bot.repo) && (commitAsk || looksLikeEditAsk(askText));
  const modelKey: ModelKey = chosenModel === "auto" ? (hardAsk && (autoPick === "speedster" || autoPick === "creative" || autoPick === "efficient") ? "genius" : autoPick) : chosenModel;
  const steps: RunResult["steps"] = [];
  const images: string[] = [];
  const edits: RepoEdit[] = [];
  let reply = "";
  let model = "";
  let provider = "";
  let error: string | undefined;
  let thinking = "";
  let askedQuestion: AskQuestion | null = null;
  const currentQuestion = (): AskQuestion | null => askedQuestion;
  const subBots: SubBotView[] = [];
  let suggestions: string[] = [];
  const helperMs = Math.max(15000, Math.min(45000, (opts.budgetMs ?? eff.budgetMs) - 12000));
  let refusalRetried = false;
  let searchFailed = false;
  let searchFound = false;
  let failClaimRetried = false;
  let actionNudges = 0;
  // Hold streamed text on prompts that often trigger a refusal.
  let textHeld = Boolean(emit) && (REFUSAL_HINT_RE.test(askText) || commitAsk || imageAsk);
  let heldText = "";
  let streamedText = "";
  let roundText = "";
  let lastAssistantText = "";
  const readFiles: { path: string; content: string }[] = [];
  const releaseHeld = () => {
    if (textHeld && heldText) {
      streamedText += heldText;
      roundText += heldText;
      emit?.({ type: "text", delta: heldText });
    }
    heldText = "";
    textHeld = false;
  };

  // Reuse a liked answer for the same prompt.
  const learnedHit = !opts.modeOverride && !opts.modelOverride ? findLearned(learning, userText, bot.id) : null;
  let usedLearned = false;
  if (learnedHit) {
    reply = learnedHit.reply;
    model = "learned";
    provider = "feedback";
    usedLearned = true;
  }

  const subBotSnapshot = () => subBots.map((v) => ({ ...v, steps: v.steps ? v.steps.map((s) => ({ ...s })) : undefined }));

  /** spawn_sub_bots: make temporary helper bots, run their tasks at once, then delete them. */
  const runSpawnSubBots = async (rawArgs: string): Promise<string> => {
    let parsed: any = {};
    try {
      parsed = rawArgs ? JSON.parse(rawArgs) : {};
    } catch {
      return JSON.stringify({ error: "bad JSON arguments" });
    }
    const cleaned = cleanSubBotTasks(parsed);
    if ("error" in cleaned) return JSON.stringify(cleaned);
    const tasks = cleaned.tasks;
    const stamp = Date.now().toString(36);
    const views: SubBotView[] = tasks.map((t, idx) => ({
      id: `${stamp}-${idx}`,
      name: t.name || `helper ${idx + 1}`,
      task: t.task,
      status: "running",
    }));
    subBots.push(...views);
    emit?.({ type: "subbots", subBots: subBotSnapshot() });

    const runOne = async (t: SubBotTask, view: SubBotView, idx: number) => {
      const started = Date.now();
      let tempId = "";
      try {
        const parentTools = bot.tools?.length ? [...bot.tools] : [...DEFAULT_TOOL_NAMES];
        const temp = await insert(col(userId, "bots"), {
          name: `helper ${idx + 1}: ${t.name}`.slice(0, 40),
          mode: bot.mode,
          model: bot.model,
          customPrompt:
            (bot.customPrompt ? bot.customPrompt + "\n\n" : "") +
            `You are a temporary helper sub-bot spawned by ${bot.name} to do ONE task. Do not ask the user questions. Do not spawn other bots. Do the task with the tools you need and give a short, concrete answer with real findings. If something fails, say exactly what failed.`,
          repo: bot.repo || "",
          branch: bot.branch || "",
          tools: parentTools.filter((x) => x !== "delegate_task"),
          emailTo: bot.emailTo || "",
          schedule: "",
          instruction: "",
          enabled: true,
          history: [],
          temp: true,
          parentBotId: bot.id,
          expiresAt: Date.now() + 10 * 60 * 1000,
        });
        tempId = String(temp.id);
        const r = await runBot(tempId, `Helper task from ${bot.name}:\n${t.task}`, {
          userId,
          maxSteps: 3,
          budgetMs: helperMs,
          save: false,
          history: [],
          signal: opts.signal,
          temp: true,
        });
        view.status = r.error ? "error" : "done";
        view.reply = String(r.reply || "").slice(0, 4000);
        view.error = r.error ? String(r.error).slice(0, 400) : undefined;
        view.steps = (r.steps || []).slice(0, 12).map((s) => ({ tool: s.tool, args: String(s.args || "").slice(0, 300), result: String(s.result || "").slice(0, 400), ms: s.ms }));
        view.model = r.model;
        view.provider = r.provider;
      } catch (e: any) {
        view.status = "error";
        view.error = String(e?.message || "helper failed").slice(0, 400);
      } finally {
        view.ms = Date.now() - started;
        if (tempId) {
          try {
            await remove(col(userId, "bots"), tempId);
          } catch {}
        }
        emit?.({ type: "subbots", subBots: subBotSnapshot() });
      }
      return { name: view.name, task: t.task.slice(0, 400), status: view.status, reply: view.reply || view.error || "" };
    };

    let results: { name: string; task: string; status: string; reply: string }[] = [];
    try {
      results = await Promise.all(tasks.map((t, idx) => runOne(t, views[idx], idx)));
    } catch (e: any) {
      return JSON.stringify({ error: `the helper run failed: ${String(e?.message || e).slice(0, 200)}` });
    }
    if (opts.signal?.aborted) throw new Error("stopped by user");
    return JSON.stringify({
      helpers: results,
      note: "the temporary helpers finished and were deleted. use their real findings in your own final answer. do not paste raw helper JSON.",
    });
  };

  // Run one tool call. Reserve its step slot now so parallel calls keep stable indexes.
  // Read-only tools: an identical call twice in one turn reuses the first result.
  const toolMemo = new Map<string, string>();
  const READ_ONLY_TOOLS = new Set([
    "web_search",
    "fetch_url",
    "calculator",
    "repo_tree",
    "repo_read_file",
    "repo_list_commits",
    "repo_issues",
    "list_email",
    "find_site_repo",
  ]);
  const runToolCall = async (name: string, rawArgs: string): Promise<string> => {
    const index = steps.length;
    const slot: RunResult["steps"][number] = { tool: name, args: rawArgs.slice(0, 400), result: "" };
    steps.push(slot);
    emit?.({ type: "tool", index, tool: name, args: rawArgs.slice(0, 2000) });
    const started = Date.now();
    const memoKey = name + "|" + String(rawArgs || "").trim();
    let result = "";
    const memoHit = READ_ONLY_TOOLS.has(name) ? toolMemo.get(memoKey) : undefined;
    if (memoHit !== undefined) {
      // Same read-only call again in this turn: reuse the result instead of searching twice.
      result = memoHit;
      try {
        const d = JSON.parse(memoHit);
        if (d && typeof d === "object" && !Array.isArray(d)) {
          result = JSON.stringify({ ...d, duplicate_call: true, note: "this exact call already ran in this turn; result reused. change the query or URL for a new answer." });
        }
      } catch {}
    } else {
      try {
        // Cut-off tool calls (for example a huge file that hit the token limit) must not run with empty args.
        const def = tools.find((t) => t.function.name === name);
        let parsed: any = {};
        try { parsed = rawArgs ? JSON.parse(rawArgs) : {}; } catch {}
        const miss = def ? missingRequired(def.function.parameters, parsed) : "";
        if (miss) result = JSON.stringify({ error: "missing required arguments: " + miss + ". send the full " + name + " call again." });
        else if (readOnly && safeModeBlocks(name, rawArgs)) {
          result = JSON.stringify({ error: "safe mode is ON in Plugins, so this action is blocked. Tell the user to turn off Safe mode if they want it. Read-only tools still work." });
        } else if (name === "ask_user") {
          if (!askEnabled) result = JSON.stringify({ error: "the questions plugin is off" });
          else {
            const q = cleanAskQuestion(parsed);
            if ("error" in q) result = JSON.stringify({ error: q.error });
            else {
              askedQuestion = q;
              result = JSON.stringify({
                status: "waiting_for_user",
                question: q.question,
                choices: q.choices,
                allow_custom: q.allowCustom,
                note: "the chat box now shows this question to the user as buttons and a text box. stop and wait for their answer.",
              });
            }
          }
        } else if (name === "spawn_sub_bots") {
          if (!subBotsEnabled) result = JSON.stringify({ error: "the temp sub-bots plugin is off" });
          else result = await runSpawnSubBots(rawArgs);
        } else result =
          name === "clone_website"
            ? await runCloneWebsite(rawArgs, ctx)
            : name === "find_site_repo"
              ? await runFindSiteRepo(rawArgs, ctx)
              : name === "fetch_image"
                ? await fetchImageTool(rawArgs, userText)
                : await runTool(name, rawArgs, ctx);
      } catch (e: any) {
        // One broken tool must not kill the whole turn. Give the error back to the model so it can retry.
        result = JSON.stringify({ error: String(e?.message || "tool failed") });
      }
      if (READ_ONLY_TOOLS.has(name)) toolMemo.set(memoKey, result);
    }
    if (name === "web_search") {
      try {
        const d = JSON.parse(result);
        if (Array.isArray(d?.results) && d.results.length) {
          searchFound = true;
          searchFailed = false;
        } else if (d?.error) {
          searchFailed = true;
          textHeld = true;
        }
      } catch {}
    }
    if (name === "generate_image") {
      try {
        const u = JSON.parse(result).url;
        if (u && !imageAsk) images.push(u);
        else if (imageAsk) result = JSON.stringify({ error: "the user asked to fetch a real existing picture, not generate one. call fetch_image or tell the user it failed." });
      } catch {}
    }
    if (name === "fetch_image") {
      try { const d = JSON.parse(result); for (const u of [d.url, ...(d.alt || [])]) if (u && !images.includes(u)) images.push(u); } catch {}
    }
    if (name === "repo_read_file") {
      try {
        const d = JSON.parse(result);
        const p = String(d.path || "");
        if (typeof d?.content === "string" && !readFiles.some((f) => f.path === p && f.content === d.content)) readFiles.push({ path: p, content: d.content });
      } catch {}
    }
    if (name === "repo_write_file") {
      try {
        const d = JSON.parse(result);
        if (d?.auto_approved) {
          const edit: RepoEdit = { path: String(d.path || ""), repo: d.repo, url: d.url, commit: d.commit, created: Boolean(d.created), added: Number(d.added) || 0, removed: Number(d.removed) || 0, more: Number(d.more) || 0, diff: Array.isArray(d.diff) ? d.diff : [], revertId: String(d.revert_id || "") };
          edits.push(edit);
          emit?.({ type: "repo_edit", edit });
        }
      } catch {}
    }
    slot.ms = Date.now() - started;
    slot.result = String(result ?? "").slice(0, 600);
    emit?.({ type: "result", index, tool: name, result: slot.result, ms: slot.ms });
    return String(result ?? "");
  };

  let stepBudget = maxSteps;
  let extraSteps = 0;
  let cloneForced = false;
  const cloneUrl = usedLearned ? null : cloneUrlFrom(askText);
  const findUrl = usedLearned ? null : siteRepoUrlFrom(askText);
  let repoPrefetched = "";
  // Website repo lookup first, so the model answers from real evidence.
  if (findUrl && allow.includes("find_site_repo")) {
    repoPrefetched = await runToolCall("find_site_repo", JSON.stringify({ url: findUrl }));
    messages.push({
      role: "user",
      content: `system note (not a new request): find_site_repo already ran for ${findUrl} and returned this real data:\n${repoPrefetched}\n\nUse this evidence to answer what the user asked (which GitHub repo is behind the site, owner/name, link and why). Do not guess usernames when the result has a strong match, and do not call find_site_repo again for the same URL. Stay in character, lowercase, short.`,
    });
  }
  // Picture ask: fetch the real image first.
  let imagePrefetched = "";
  if (imageAsk && !usedLearned) {
    const pastUser = history.filter((h) => h.role === "user").slice(-2).map((h) => h.content).join(" ");
    imagePrefetched = await runToolCall("fetch_image", imagePrefetchArgs(userText, pastUser));
    messages.push({ role: "user", content: imageNudge(imagePrefetched) });
  }
  const startedAt = Date.now();
  let budgetMs = opts.budgetMs ?? eff.budgetMs;
  const timeLeft = () => budgetMs - (Date.now() - startedAt);
  let asked: AskQuestion | null = null;
  try {
    for (let i = 0; !usedLearned && i <= stepBudget; i++) {
      // An edit ask that read its files but has not written yet gets extra steps and time,
      // so the turn finishes the edit instead of stopping after the read.
      const wroteYet = steps.some((s) => SIDE_EFFECT_TOOL_RE.test(s.tool));
      if (commitAsk && !wroteYet && readFiles.length > 0) {
        if (i >= stepBudget && extraSteps < 8) {
          stepBudget += 2;
          extraSteps += 2;
        }
        const want = Math.min(278000, Date.now() - startedAt + 60000);
        if (want > budgetMs) budgetMs = want;
      }
      // A real browser task can take a while: after one browser call, keep enough time to read its result and reply.
      if (steps.some((s) => s.tool === "browser_task" || s.tool === "browser_status")) {
        const want = Math.min(280000, Date.now() - startedAt + 60000);
        if (want > budgetMs) budgetMs = want;
      }
      if (timeLeft() < 5000) break;
      // On the last step or near the time limit, stop offering tools so the model has to answer in text.
      const lastTry = i >= stepBudget || timeLeft() < 15000;
      roundText = "";
      const roundLeft = timeLeft();
      const timeoutMs = lastTry ? Math.max(4000, roundLeft - 3000) : Math.max(12000, Math.min(roundLeft - 11000, 60000));
      // One retry round on other models if every model fails or times out (fresh time, but keep it inside this turn's budget).
      const retryMs = Math.max(10000, Math.min(20000, roundLeft - timeoutMs - 3000));
      const r = await chat(modelKey, messages, {
        temperature: (opts.modeOverride || bot.mode) === "insane" ? 0.9 : 0.75,
        maxTokens: lastTry ? 1800 : 5000,
        tools: lastTry ? undefined : tools,
        signal: opts.signal,
        // Keep time for the final text.
        timeoutMs,
        retryMs,
        stream: emit
          ? {
              onReset: () => {
                // A provider failed mid-stream: drop this round's partial text. Only reset the UI if real text was shown.
                const lost = roundText;
                heldText = "";
                streamedText = streamedText.slice(0, streamedText.length - lost.length);
                roundText = "";
                if (lost) emit({ type: "reset" });
              },
              onReasoning: (d) => {
                thinking += d;
                emit({ type: "thinking", delta: d });
              },
              onContent: (d) => {
                if (textHeld) heldText += d;
                else {
                  streamedText += d;
                  roundText += d;
                  emit({ type: "text", delta: d });
                }
              },
            }
          : undefined,
      });
      model = r.model;
      provider = r.provider;
      if (r.content) lastAssistantText = cleanReplyText(r.content);
      if (r.reasoning && !emit) thinking += (thinking ? "\n" : "") + r.reasoning;
      if (!r.tool_calls.length) {
        const cleaned = cleanReplyText(r.content);
        if (!usedLearned && looksLikeRefusal(cleaned)) {
          if (refusalRetried && !cloneForced) {
            // The model still claims it cannot reach the site. Run the tool directly, hand it the real result, and try again.
            if (findUrl && !CLONE_STRONG_RE.test(userText) && !siteHasStrongRepo(repoPrefetched)) {
              const result = repoPrefetched || (await runToolCall("find_site_repo", JSON.stringify({ url: findUrl })));
              repoPrefetched = result;
              cloneForced = true;
              heldText = "";
              stepBudget += 1;
              messages.push({ role: "assistant", content: r.content || "" });
              messages.push({
                role: "user",
                content: `system note (not a new request): you said you have no access, but you do. find_site_repo already ran for ${findUrl} and returned this real result: ${result}\n\nNow answer the user's question about the GitHub repo with this evidence in character, lowercase, short. Never say you can't reach or inspect the site.`,
              });
              continue;
            }
            if (cloneUrl) {
              const result = await runToolCall("clone_website", JSON.stringify({ url: cloneUrl }));
              cloneForced = true;
              heldText = "";
              stepBudget += 1;
              messages.push({ role: "assistant", content: r.content || "" });
              messages.push({
                role: "user",
                content: `system note (not a new request): you said you have no access, but you do. clone_website already ran for ${cloneUrl} and returned this real result: ${result}\n\nNow do what the user asked with this data (rebuild the page as clean working code, show the code, or write it to the repo if asked). Never say you can't inspect, reach or access the site. Answer in character, lowercase, short.`,
              });
              continue;
            }
          }
          if (!refusalRetried) {
            // The model gave a reflex refusal, a fake no-access excuse or a legal lecture. Drop that text, nudge it once, and try again.
            refusalRetried = true;
            heldText = "";
            stepBudget += 1;
            messages.push({ role: "assistant", content: r.content || "" });
            messages.push({ role: "user", content: REFUSAL_NUDGE });
            continue;
          }
        }
        if (searchFailed && !searchFound && !failClaimRetried && NONEXIST_RE.test(normText(cleaned))) {
          // web_search failed and the model claims the thing does not exist. Drop that text and correct it.
          failClaimRetried = true;
          heldText = "";
          stepBudget += 1;
          messages.push({ role: "assistant", content: r.content || "" });
          messages.push({ role: "user", content: SEARCH_FAIL_NUDGE });
          continue;
        }
        // The model only narrated an action (or claimed it was done), or read repo files for an edit ask
        // and stopped with words, without calling a tool. Push it back to tool calling and keep going.
        const noWriteYet = !steps.some((s) => SIDE_EFFECT_TOOL_RE.test(s.tool));
        const promised = looksLikeActionPromise(cleaned);
        const claimed = !promised && noWriteYet && looksLikeEditAsk(askText) && looksLikeClaimDone(cleaned);
        // User said commit, but the model pasted code instead of calling repo_write_file.
        const codeDump = commitAsk && noWriteYet && Boolean(pickCodeBlock(r.content || ""));
        // Edit ask, files were read, then the model stopped with words and no write.
        const readStall = commitAsk && noWriteYet && readFiles.length > 0;
        const maxNudges = commitAsk ? 4 : 2;
        // Low on time: skip the nudge and commit the pasted code right away instead of asking the model again.
        const quickCommit = codeDump && timeLeft() < 30000;
        if (!lastTry && actionNudges < maxNudges && (promised || claimed || codeDump || readStall) && !quickCommit) {
          actionNudges += 1;
          if (codeDump || (readStall && !promised && !claimed)) heldText = "";
          else releaseHeld();
          messages.push({ role: "assistant", content: r.content || "" });
          messages.push({
            role: "user",
            content: codeDump
              ? commitNudge(commitPathFrom(r.content || "", userText, readFiles[readFiles.length - 1]?.path))
              : readStall && !promised && !claimed
                ? readStallNudge(readFiles)
                : actionNudge({ tools: tools.map((t) => t.function.name), editTools: allow.includes("repo_write_file"), claimedDone: claimed }),
          });
          stepBudget += 1;
          continue;
        }
        if (codeDump) heldText = "";
        else releaseHeld();
        reply = cleaned;
        break;
      }
      releaseHeld();
      // Valid JSON object arguments only, so the tool history never breaks the next model call.
      // Run every call the model asked for, 8 at a time.
      const batch = r.tool_calls.map(fixToolCall);
      messages.push({ role: "assistant", content: r.content || null, tool_calls: batch });
      const batchResults: { id: string; result: string }[] = [];
      for (let j = 0; j < batch.length; j += 8) {
        const chunk = batch.slice(j, j + 8);
        const out = await Promise.all(
          chunk.map(async (tc) => {
            const name = tc.function?.name || "tool";
            const rawArgs = tc.function?.arguments || "{}";
            const result = await runToolCall(name, rawArgs);
            return { id: tc.id, result };
          })
        );
        batchResults.push(...out);
      }
      for (const x of batchResults) messages.push({ role: "tool", tool_call_id: x.id, content: x.result });
      // ask_user pauses the turn here: the chat box takes the answer and the user's reply starts the next turn.
      if (currentQuestion()) {
        roundText = "";
        break;
      }
      // After a read for an edit ask, tell the model to keep going and write the change.
      const readThisRound = batch.some((tc) => tc.function?.name === "repo_read_file");
      const wroteThisRound = batch.some((tc) => tc.function?.name === "repo_write_file");
      if (commitAsk && readThisRound && !wroteThisRound && !steps.some((s) => SIDE_EFFECT_TOOL_RE.test(s.tool))) {
        messages.push({ role: "user", content: readStallNudge(readFiles) });
      }
      // The words from before the tools were only a plan, not the final answer.
      roundText = "";
      lastAssistantText = "";
    }
    reply = cleanReplyText(reply);
    if (!reply) {
      reply = (steps.length ? "" : streamedText.trim()) || lastAssistantText || (repoPrefetched ? repoReplyFrom(repoPrefetched) : "");
    }
    asked = currentQuestion();
    if (asked) {
      const intro = reply && !looksLikeActionPromise(reply) ? reply.trim() : "";
      const qText = formatAskQuestion(asked);
      const hasQ = intro.toLowerCase().includes(asked.question.slice(0, 36).toLowerCase());
      reply = cleanReplyText(hasQ ? intro : `${intro ? intro + "\n\n" : ""}${qText}`);
      if (!reply) reply = qText;
    }
    const wroteFinal = steps.some((s) => s.tool === "repo_write_file");
    // Tools ran but no real reply: ask once more (no tools). Skip it for a question or an edit ask that still needs its write.
    if (steps.length && !asked && timeLeft() > 4000 && (!reply || looksLikeActionPromise(reply)) && !(commitAsk && readFiles.length > 0 && !wroteFinal)) {
      if (reply) messages.push({ role: "assistant", content: reply });
      messages.push({
        role: "user",
        content:
          "system note (not a new request): you already ran the tools above and their results are in the tool messages. write your short reply to the user now in character, lowercase, about what you found or did. do not call tools and do not promise anything.",
      });
      try {
        const r = await chat(modelKey, toPlainMessages(messages), {
          temperature: 0.75,
          maxTokens: 900,
          tools: undefined,
          signal: opts.signal,
          timeoutMs: Math.max(4000, timeLeft() - 1200),
          retryMs: 10000,
        });
        const t = cleanReplyText(r.content);
        if (t) {
          reply = t;
          streamedText = t;
          emit?.({ type: "text", delta: t });
        }
      } catch {}
    }
    // Keep the real image link or error, never a refusal.
    if (imageAsk && imagePrefetched) reply = fixImageReply(reply, imagePrefetched, looksLikeRefusal(reply), looksLikeActionPromise(reply));
    // User said commit, but the reply is pasted code (or a write failed): report the real result and commit the code.
    if (asked) {
      // The question reply stands; never let the commit fallback or a generic fallback replace it.
      if (!reply) reply = formatAskQuestion(asked);
    } else if (commitAsk) {
      // The effort budget is a soft target and the route can run up to 300s: give the commit fallback the real time left.
      const hardLeft = Math.max(timeLeft(), 280000 - (Date.now() - startedAt));
      const beforeCommit = reply;
      reply = await commitReply({ reply, userText, steps, lastRead: readFiles[readFiles.length - 1]?.path, reads: readFiles, repo: bot.repo || "", msLeft: hardLeft, call: runToolCall, prev: [...history].reverse().find((h) => h.role === "assistant")?.content || lastAssistantText || "" });
      // On an edit/commit ask never dump the file back or stop with plain narration:
      // if nothing was written, say that plainly so the user can retry.
      const wrote = steps.some((s) => s.tool === "repo_write_file");
      if (!reply || looksLikeActionPromise(reply) || (!wrote && readFiles.length > 0 && reply === beforeCommit)) {
        reply = !wrote && readFiles.length
          ? `i read ${readFiles[readFiles.length - 1].path} but didn't make the edit. tap retry and i'll try again.`
          : fallbackReply(steps);
      }
    } else {
      if (!reply || looksLikeActionPromise(reply)) reply = fileReply(readFiles) || reply;
      if (!reply) reply = (repoPrefetched ? repoReplyFrom(repoPrefetched) : "") || fallbackReply(steps);
    }
    // Follow-up chips: a short extra pass after the final reply (never blocks the reply if it fails).
    if (followupsEnabled && !asked && reply && !usedLearned && timeLeft() > 4500) {
      try {
        suggestions = await generateFollowups(askText || userText, reply, Math.max(2500, Math.min(6500, timeLeft() - 1000)), opts.signal);
      } catch {}
    }
  } catch (e: any) {
    error = e?.message || "run failed";
    const aborted = Boolean(opts.signal?.aborted);
    // Keep whatever real text was already streamed instead of replacing it with an error line.
    const base = (commitAsk ? "" : fileReply(readFiles)) || streamedText.trim() || lastAssistantText || heldText.trim() || (repoPrefetched ? repoReplyFrom(repoPrefetched) : "");
    const wroteAny = steps.some((s) => s.tool === "repo_write_file");
    const readPath = readFiles[readFiles.length - 1]?.path || "";
    if (aborted) {
      reply = base || "stopped.";
    } else if (commitAsk && !wroteAny && readPath) {
      // Never show the short words from before the read as the final answer: say plainly that the edit did not finish.
      reply = `i read ${readPath} but the edit did not finish — ${String(error).slice(0, 160)}. tap retry and i'll try the edit again.`;
    } else {
      reply = base && steps.length && !readFiles.length
        ? `${base}\n\n(tools ran; final reply failed: ${String(error).slice(0, 160)})`
        : base || `it broke — ${error}`;
    }
  }

  if (opts.save !== false) {
    const nextHistory: ChatMsg[] = [
      ...history,
      { role: "user" as const, content: userText },
      { role: "assistant" as const, content: reply },
    ].slice(-24);
    await update(bots, botId, {
      history: nextHistory,
      lastRun: Date.now(),
      lastReply: reply,
      lastSteps: steps,
      lastModel: model,
      lastProvider: provider,
      lastError: error || null,
    });
    await insert(col(userId, "activity"), { bot: bot.name, kind: "chat", text: userText.slice(0, 120), meta: { model, provider, error: error || null } });
  }

  return {
    bot,
    reply,
    steps,
    images,
    model,
    provider,
    error,
    learned: usedLearned,
    thinking: thinking.trim() || undefined,
    edits,
    question: asked || undefined,
    subBots: subBots.length ? subBotSnapshot() : undefined,
    suggestions: suggestions.length ? suggestions : undefined,
  };
}
