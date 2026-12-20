// Thumbs up / thumbs down feedback and the per-account learning it feeds.
// Thumbs up saves the answer as a liked example. A repeated prompt returns the liked answer
// right away (faster, no model call). Liked and disliked notes also go into the system prompt.

import { insert, list, getSetting, setSetting } from "./store";

export interface FeedbackDoc {
  id?: string;
  userId: string;
  userEmail?: string;
  botId?: string;
  botName?: string;
  prompt: string;
  reply: string;
  rating: "up" | "down";
  comment?: string;
  model?: string;
  createdAt?: number;
}

interface LikedExample {
  prompt: string;
  reply: string;
  botId?: string;
  at: number;
}

interface DislikedNote {
  prompt: string;
  comment: string;
  at: number;
}

export interface Learning {
  liked: LikedExample[];
  disliked: DislikedNote[];
}

const MAX_LIKED = 12;
const MAX_DISLIKED = 8;

function norm(s: string) {
  return String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
}

export async function getLearning(userId: string): Promise<Learning> {
  const v = await getSetting<Partial<Learning> | null>(userId, "learning", null);
  const liked = Array.isArray(v?.liked)
    ? v!.liked.filter((x: any) => x && typeof x.prompt === "string" && typeof x.reply === "string")
    : [];
  const disliked = Array.isArray(v?.disliked)
    ? v!.disliked.filter((x: any) => x && typeof x.prompt === "string")
    : [];
  return { liked, disliked };
}

export async function recordFeedback(
  userId: string,
  userEmail: string,
  input: {
    botId?: string;
    botName?: string;
    prompt?: string;
    reply?: string;
    rating?: string;
    comment?: string;
    model?: string;
  }
): Promise<FeedbackDoc> {
  const rating: "up" | "down" = input.rating === "down" ? "down" : "up";
  const prompt = String(input.prompt || "").slice(0, 4000);
  const reply = String(input.reply || "").slice(0, 8000);
  const comment = String(input.comment || "").trim().slice(0, 1000);
  const doc = await insert("feedback", {
    userId,
    userEmail,
    botId: String(input.botId || ""),
    botName: String(input.botName || ""),
    prompt,
    reply,
    rating,
    comment,
    model: String(input.model || ""),
  });

  if (prompt && reply) {
    const learning = await getLearning(userId);
    const key = norm(prompt);
    if (rating === "up") {
      learning.liked = [
        { prompt, reply, botId: String(input.botId || ""), at: Date.now() },
        ...learning.liked.filter((x) => norm(x.prompt) !== key),
      ].slice(0, MAX_LIKED);
      learning.disliked = learning.disliked.filter((x) => norm(x.prompt) !== key);
    } else {
      learning.disliked = [
        { prompt, comment, at: Date.now() },
        ...learning.disliked.filter((x) => norm(x.prompt) !== key),
      ].slice(0, MAX_DISLIKED);
    }
    await setSetting(userId, "learning", learning);
  }

  return doc as FeedbackDoc;
}

/** Find a liked answer for an exact (normalized) prompt, so a repeat answer needs no model call. */
export function findLearned(learning: Learning, prompt: string, botId?: string): LikedExample | null {
  const key = norm(prompt);
  if (key.length < 4) return null;
  return (
    learning.liked.find(
      (x) => norm(x.prompt) === key && (!botId || !x.botId || x.botId === botId)
    ) || null
  );
}

/** Short prompt block with liked examples and disliked notes. */
export function learningNote(learning: Learning): string {
  const parts: string[] = [];
  if (learning.liked.length) {
    const ex = learning.liked
      .slice(0, 3)
      .map(
        (x, i) =>
          `Example ${i + 1}:\nUser: ${x.prompt.slice(0, 300)}\nYou (the user liked this answer — match its style, tone and level of detail): ${x.reply.slice(0, 700)}`
      )
      .join("\n\n");
    parts.push(`# ANSWERS THE USER LIKED (learn from these)\n${ex}`);
  }
  if (learning.disliked.length) {
    const bad = learning.disliked
      .slice(0, 4)
      .map(
        (x) =>
          `- When asked "${x.prompt.slice(0, 140)}" the user did not like your answer. Their feedback: ${x.comment ? x.comment.slice(0, 300) : "not good enough"}. Do better next time.`
      )
      .join("\n");
    parts.push(`# ANSWERS THE USER DID NOT LIKE (avoid these mistakes)\n${bad}`);
  }
  return parts.join("\n\n");
}

export async function listFeedback(max = 200): Promise<FeedbackDoc[]> {
  return (await list("feedback", max)) as FeedbackDoc[];
}
