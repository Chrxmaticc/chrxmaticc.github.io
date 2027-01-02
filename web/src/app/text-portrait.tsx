import { COMMAND_PORTRAIT_ROWS } from "./portrait";

/** Big landing text-art portrait. Every glyph is a real Chromed bot command. */
export function TextPortrait() {
  const art = COMMAND_PORTRAIT_ROWS.join("\n");
  return (
    <div className="tp-section">
      <figure className="tp-frame">
        <div
          className="tp-stage"
          role="img"
          aria-label="Text portrait of chromed's profile picture, built from real Chromed bot commands such as /help, /snipe, /music and /agent."
        >
          <pre className="tp-copy tp-ghost" aria-hidden="true">{art}</pre>
          <pre className="tp-copy tp-ink" aria-hidden="true">{art}</pre>
        </div>
        <figcaption className="tp-cap">
          <span className="tp-kicker">pfp in text</span>
          <span className="tp-note">
            every glyph is a real Chromed bot command. <code>/help</code> <code>/snipe</code> <code>/music</code>{" "}
            <code>/agent</code> and 93 more.
          </span>
        </figcaption>
      </figure>
    </div>
  );
}
