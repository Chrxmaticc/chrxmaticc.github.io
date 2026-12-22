// Extra image sources that keep working when search engines block the server (403).
// Safebooru (SFW anime art) + AniList (official anime character art).
export type ImgHit = { image: string; thumb: string; w: number; h: number; page: string };

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const STOP = new Set(
  "pfp avatar avatars profile pic pics picture pictures photo photos image images icon of for the a an me my get fetch grab find pull show give send please pls plz yo can you could u gimme drop hunt down random real actual cute cool hd 4k wallpaper anime manga waifu emo goth gothic edgy dark girl boy character someone something".split(
    " "
  )
);

/** Official anime character art from AniList (works from servers). */
async function anilistCharacters(name: string): Promise<ImgHit[]> {
  const q = name.replace(/[^a-zA-Z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  if (!q) return [];
  try {
    const res = await fetch("https://graphql.anilist.co", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", "user-agent": UA },
      body: JSON.stringify({
        query: "query($s:String){Page(perPage:4){characters(search:$s){name{full} image{large} siteUrl}}}",
        variables: { s: q },
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return [];
    const d: any = await res.json();
    const chars: any[] = d?.data?.Page?.characters || [];
    const ql = q.toLowerCase();
    return chars
      .filter((c) => {
        const n = String(c?.name?.full || "").toLowerCase();
        if (!n) return false;
        return ql.includes(" ") ? n.includes(ql) || ql.includes(n) : n.split(/\s+/).includes(ql);
      })
      .map((c) => ({
        image: String(c?.image?.large || ""),
        thumb: "",
        w: 512,
        h: 512,
        page: String(c?.siteUrl || ""),
      }))
      .filter((x) => /^https?:\/\//.test(x.image));
  } catch {
    return [];
  }
}

/** SFW anime image posts from Safebooru by tag (works from servers). */
async function safebooru(tags: string, limit = 6): Promise<ImgHit[]> {
  if (!tags) return [];
  try {
    const res = await fetch(
      `https://safebooru.org/index.php?page=dapi&s=post&q=index&json=1&limit=${limit}&tags=${encodeURIComponent(tags)}`,
      { headers: { "user-agent": UA, accept: "application/json,*/*" }, signal: AbortSignal.timeout(9000) }
    );
    if (!res.ok) return [];
    const arr: any = await res.json();
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((p) => p && /^(?:s|safe|general)$/i.test(String(p.rating || "s")) && !/comic|multiple_views|english_text/i.test(String(p.tags || "")))
      .map((p) => ({
        image: String(p.sample_url || p.file_url || ""),
        thumb: String(p.preview_url || ""),
        w: Number(p.width) || 800,
        h: Number(p.height) || 800,
        page: `https://safebooru.org/index.php?page=post&s=view&id=${p.id || ""}`,
      }))
      .filter((x) => /^https?:\/\//.test(x.image));
  } catch {
    return [];
  }
}

/** Anime image hits for a name or mood ask (character art, fan art, random SFW anime). */
export async function animeImageHits(target: string, text: string): Promise<ImgHit[]> {
  const ask = `${target} ${text}`;
  const words = String(target || "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP.has(w));
  const tag = words.join("_");
  const emo = /\b(?:emo|goth|gothic|edgy|dark)\b/i.test(ask);
  let hits: ImgHit[] = [];
  if (tag) hits = await safebooru(tag);
  if (!hits.length && emo) hits = await safebooru("1girl solo emo");
  if (!hits.length && !tag && /\b(?:anime|manga|waifu|random)\b/i.test(ask)) hits = await safebooru("1girl solo");
  const chars = tag ? await anilistCharacters(tag.replace(/_/g, " ")) : [];
  return [...hits, ...chars];
}
