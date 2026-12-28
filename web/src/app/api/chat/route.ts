import { after } from "next/server";
import { ok, bad, body, requireUser, isResponse } from "@/lib/api";
import { runBot, ensureStarterBot, type AgentEvent } from "@/lib/agent";
import { getSetting, get, col } from "@/lib/store";
import { isEffortKey } from "@/lib/effort";
import { insertJob, updateJob, getJob, registerJob, unregisterJob, saveTurnToChat, type ChatJob } from "@/lib/jobs";

export const dynamic = "force-dynamic";
// Up to 300s so High and Ultracode can work longer (Vercel Fluid compute allows 300s).
export const maxDuration = 300;

/**
 * Chat with a bot.
 * Body: { botId?, prompt, display?, files?, chatId?, mode?, model?, effort?, stream? }
 * With stream:true the reply is sent as server-sent events:
 *   { type: "job", id, chatId }        the chat job id (the turn keeps running if the page closes)
 *   { type: "thinking", delta }        what the model is thinking right now
 *   { type: "text", delta }            reply text as it is written
 *   { type: "tool", index, tool, args } a tool call is starting
 *   { type: "result", index, tool, result } that tool call finished
 *   { type: "done", reply, steps, images, model, provider, thinking, bot, chatId, error? }
 *   { type: "error", message }
 * The turn runs as a background job saved in the store. Closing the page or losing the
 * network does not stop it: poll GET /api/chat/status?id=<job> to get the reply.
 */
export async function POST(req: Request) {
  const a = await requireUser();
  if (isResponse(a)) return a;
  const uid = a.userId;
  const { botId, prompt, mode, model, effort, stream, history, display, files, chatId: chatIdIn, jobId } = await body<{
    botId?: string;
    prompt?: string;
    mode?: string;
    model?: string;
    effort?: string;
    stream?: boolean;
    history?: { kind?: string; text?: string }[];
    display?: string;
    files?: string[];
    chatId?: string;
    jobId?: string;
  }>(req);
  const effortKey = isEffortKey(effort) ? effort : undefined;
  const text = String(prompt || "").trim();
  // Recent messages from the open saved chat, so a resumed chat keeps its context.
  const past = Array.isArray(history)
    ? history
        .filter((m) => m && (m.kind === "user" || m.kind === "bot") && String(m.text || "").trim())
        .slice(-24)
        .map((m) => ({ role: m.kind === "user" ? ("user" as const) : ("assistant" as const), content: String(m.text).slice(0, 6000) }))
    : undefined;
  if (!text) return bad("empty prompt");
  if (text.length > 30000) return bad("prompt too long (30000 max, with attached files)");
  const displayText = (String(display || "").trim() || text).slice(0, 30000);
  const attached = Array.isArray(files) ? files.filter((f): f is string => typeof f === "string").slice(0, 8) : undefined;
  const priorChatId = typeof chatIdIn === "string" && chatIdIn.trim() ? chatIdIn.trim().slice(0, 80) : undefined;
  try {
    const bots = col(uid, "bots");
    const wanted = botId || (await getSetting(uid, "activeBot", ""));
    const hit = wanted ? await get(bots, wanted) : null;
    // If the id is stale or no bot is picked, use the active/first bot (or make one).
    const bot = hit ? hit : await ensureStarterBot(uid);

    if (stream) {
      const enc = new TextEncoder();
      const job = await insertJob(uid, {
        status: "running",
        botId: bot.id,
        botName: bot.name,
        display: displayText,
        wire: text,
        files: attached,
        chatId: priorChatId,
        text: "",
        reply: "",
        thinking: "",
        steps: [],
        edits: [],
        images: [],
        question: null,
        subBots: [],
        suggestions: [],
        error: null,
      }, typeof jobId === "string" ? jobId : undefined);
      const live = job;
      const ac = registerJob(job.id);
      const buffered: any[] = [];
      let ctrl: ReadableStreamDefaultController<Uint8Array> | null = null;
      let closed = false;
      const write = (ev: any) => {
        if (closed) return;
        if (!ctrl) {
          buffered.push(ev);
          return;
        }
        try {
          ctrl.enqueue(enc.encode(`data: ${JSON.stringify(ev)}\n\n`));
        } catch {
          closed = true;
        }
      };
      let lastPersist = 0;
      let saveChain: Promise<unknown> = Promise.resolve();
      const persist = (force = false) => {
        const now = Date.now();
        if (!force && now - lastPersist < 1200) return;
        lastPersist = now;
        const patch = { text: live.text || "", thinking: live.thinking || "", steps: live.steps || [], edits: live.edits || [], subBots: live.subBots || [] };
        saveChain = saveChain.then(() => updateJob(uid, job.id, patch)).catch(() => {});
      };
      // Stop button: the page asks the server to stop this job (see /api/chat/status).
      // The same timer is a heartbeat, so a job killed by the server can be told from a slow one.
      const watch = setInterval(async () => {
        if (ac.signal.aborted) return;
        try {
          if (Date.now() - lastPersist >= 5000) persist(true);
          const cur = await getJob(uid, job.id);
          if (cur?.stopRequested && !ac.signal.aborted) ac.abort(new Error("stopped by user"));
        } catch {}
      }, 2000);

      const work = (async (): Promise<void> => {
        let reply = "";
        let status: ChatJob["status"] = "error";
        let errMsg: string | null = null;
        let result: { steps?: any[]; edits?: any[]; images?: string[]; question?: any; subBots?: any[]; suggestions?: string[]; model?: string; provider?: string; thinking?: string; learned?: boolean } = {};
        try {
          const r = await runBot(bot.id, text, {
            userId: uid,
            modeOverride: (mode || undefined) as any,
            modelOverride: (model || undefined) as any,
            effort: effortKey,
            history: past,
            // Stops only when the user presses stop, never when the page closes.
            signal: ac.signal,
            onEvent: (ev) => {
              if (ev.type === "thinking") live.thinking = (live.thinking || "") + ev.delta;
              else if (ev.type === "text") live.text = (live.text || "") + ev.delta;
              else if (ev.type === "reset") {
                live.text = "";
                live.thinking = "";
                live.steps = [];
                live.edits = [];
              } else if (ev.type === "tool") live.steps = [...(live.steps || []), { tool: ev.tool, args: ev.args, result: "" }];
              else if (ev.type === "result") {
                if (live.steps && live.steps[ev.index]) live.steps = live.steps.map((s, x) => (x === ev.index ? { ...s, result: ev.result, ms: ev.ms } : s));
              } else if (ev.type === "repo_edit") live.edits = [...(live.edits || []), ev.edit];
              else if (ev.type === "subbots") live.subBots = ev.subBots;
              persist(false);
              write(ev);
            },
          });
          const stopped = ac.signal.aborted;
          const partial = (live.text || "").trim();
          reply = String(r.reply || "").trim();
          if (stopped) {
            status = "stopped";
            if (!reply || /stopped|abort/i.test(reply)) reply = partial || "stopped.";
            errMsg = null;
          } else if (r.error) {
            status = "error";
            reply = reply || `it broke — ${r.error}`;
            errMsg = r.error;
          } else {
            status = "done";
            reply = reply || partial || "the run ended with no reply — tap retry.";
          }
          result = {
            steps: r.steps,
            edits: r.edits || [],
            images: r.images || [],
            question: r.question || null,
            subBots: r.subBots || [],
            suggestions: r.suggestions || [],
            model: r.model,
            provider: r.provider,
            thinking: r.thinking || "",
            learned: Boolean(r.learned),
          };
        } catch (e: any) {
          const stopped = ac.signal.aborted;
          const partial = (live.text || "").trim();
          errMsg = stopped ? null : String(e?.message || "chat failed");
          status = stopped ? "stopped" : "error";
          reply = stopped ? partial || "stopped." : partial || `it broke — ${errMsg}`;
        }
        const finalSteps = Array.isArray(result.steps) ? result.steps : live.steps || [];
        const finalEdits = Array.isArray(result.edits) ? result.edits : live.edits || [];
        const finalSubBots = Array.isArray(result.subBots) ? result.subBots : live.subBots || [];
        const finalSuggestions = Array.isArray(result.suggestions) ? result.suggestions : [];
        const finalQuestion = result.question || null;
        const finalThinking = String(result.thinking || live.thinking || "");
        const failed = status === "error";
        // Save the finished turn to the user's chats, so it is there when they come back.
        let savedChatId = live.chatId || "";
        if (status !== "stopped") {
          try {
            savedChatId = await saveTurnToChat(uid, savedChatId || undefined, {
              display: displayText,
              files: attached,
              botMsg: {
                botName: bot.name,
                botId: bot.id,
                prompt: text,
                model: result.model || undefined,
                steps: finalSteps,
                edits: finalEdits,
                images: result.images || [],
                question: finalQuestion,
                subBots: finalSubBots,
                suggestions: finalSuggestions,
                thinking: finalThinking || undefined,
                error: failed || undefined,
                text: reply,
              },
            });
          } catch {}
        }
        await saveChain.catch(() => {});
        await updateJob(uid, job.id, {
          status,
          reply,
          text: reply,
          thinking: finalThinking,
          steps: finalSteps,
          edits: finalEdits,
          images: result.images || [],
          question: finalQuestion,
          subBots: finalSubBots,
          suggestions: finalSuggestions,
          model: result.model || "",
          provider: result.provider || "",
          error: errMsg,
          stopRequested: false,
          ...(savedChatId ? { chatId: savedChatId } : {}),
        });
        write({
          type: "done",
          jobId: job.id,
          chatId: savedChatId,
          reply,
          steps: finalSteps,
          edits: finalEdits,
          images: result.images || [],
          question: finalQuestion,
          subBots: finalSubBots,
          suggestions: finalSuggestions,
          model: result.model || "",
          provider: result.provider || "",
          learned: Boolean(result.learned),
          thinking: finalThinking,
          error: errMsg || undefined,
          stopped: status === "stopped" || undefined,
          bot: { id: bot.id, name: bot.name },
        });
      })();

      const rs = new ReadableStream<Uint8Array>({
        start(c) {
          ctrl = c;
          write({ type: "job", id: job.id, chatId: job.chatId || "" });
          while (buffered.length) {
            const ev = buffered.shift();
            try {
              c.enqueue(enc.encode(`data: ${JSON.stringify(ev)}\n\n`));
            } catch {
              closed = true;
              break;
            }
          }
        },
        cancel() {
          // The page closed or its network dropped: the job keeps running on the server.
          closed = true;
        },
      });
      // Keep the server function alive until the job is saved, even if the page is gone.
      after(() => work.catch(() => {}));
      work.finally(() => {
        clearInterval(watch);
        unregisterJob(job.id, ac);
        closed = true;
        try {
          ctrl?.close();
        } catch {}
      });
      return new Response(rs, {
        headers: {
          "content-type": "text/event-stream; charset=utf-8",
          "cache-control": "no-cache, no-transform",
          connection: "keep-alive",
          "x-accel-buffering": "no",
        },
      });
    }

    const r = await runBot(bot.id, text, {
      userId: uid,
      modeOverride: (mode || undefined) as any,
      modelOverride: (model || undefined) as any,
      effort: effortKey,
      history: past,
    });
    return ok({
      reply: r.reply,
      steps: r.steps,
      edits: r.edits || [],
      images: r.images,
      question: r.question || null,
      subBots: r.subBots || [],
      suggestions: r.suggestions || [],
      model: r.model,
      provider: r.provider,
      learned: Boolean(r.learned),
      thinking: r.thinking || "",
      error: r.error || undefined,
      bot: { id: r.bot.id, name: r.bot.name },
    });
  } catch (e: any) {
    const msg = String(e?.message || "chat failed");
    if (msg === "bot not found") return bad("bot not found — make a bot first", 404);
    return bad(msg, 500);
  }
}
