"use client";

import { Icon } from "../icons";
import { SLASH } from "./shared";

/** Commands and shortcuts dialog (/help). */
export function HelpModal({ onClose, onCommand }: { onClose: () => void; onCommand: (cmd: string) => void }) {
  return (
    <div className="modal-scrim" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Commands and shortcuts">
        <div className="modal-hd">
          <h3><Icon name="command" size={17} /> commands and shortcuts</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" size={16} /></button>
        </div>
        <div className="modal-cols">
          <div>
            <div className="modal-sec">slash commands</div>
            <div className="modal-list">
              {SLASH.map((s) => (
                <button type="button" key={s.cmd} className="modal-row" onClick={() => onCommand(s.cmd)}>
                  <span className="mr-cmd">{s.usage}</span>
                  <span className="mr-hint">{s.hint}</span>
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="modal-sec">keyboard</div>
            <div className="modal-list">
              <div className="modal-row static"><span className="mr-cmd"><kbd>enter</kbd></span><span className="mr-hint">send the prompt</span></div>
              <div className="modal-row static"><span className="mr-cmd"><kbd>shift</kbd>+<kbd>enter</kbd></span><span className="mr-hint">new line</span></div>
              <div className="modal-row static"><span className="mr-cmd"><kbd>ctrl</kbd>+<kbd>k</kbd></span><span className="mr-hint">focus the chatbox</span></div>
              <div className="modal-row static"><span className="mr-cmd"><kbd>/</kbd></span><span className="mr-hint">start a command from the chat</span></div>
              <div className="modal-row static"><span className="mr-cmd"><kbd>@</kbd></span><span className="mr-hint">mention and switch bots</span></div>
              <div className="modal-row static"><span className="mr-cmd"><kbd>tab</kbd></span><span className="mr-hint">take the first palette pick</span></div>
              <div className="modal-row static"><span className="mr-cmd"><kbd>esc</kbd></span><span className="mr-hint">close a menu, or stop generating</span></div>
            </div>
            <div className="modal-sec" style={{ marginTop: 18 }}>chatbox</div>
            <p className="modal-p">Drop text or code files on the box to attach them as context (4 files, 200 KB each). The dock in the chatbox switches bot, mode, and model without typing. The effort bar picks how hard it works: Low, Medium, High, or Ultracode (slower, but goes deeper). Next to it, repo auto / repo asks shows if commits go through at once or wait for your OK in Approvals.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
