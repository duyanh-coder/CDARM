import { ActiveSession, QualityPreset } from "../types";

export interface SessionViewCallbacks {
  onDisconnect: (targetId: string) => void;
  onChangeQuality: (targetId: string, quality: QualityPreset) => void;
  onSwitchDisplay: (targetId: string) => void;
  onToggleClipboard: (targetId: string) => void;
  onSendFile: (targetId: string, fileName: string) => void;
}

export function renderSessionView(
  container: HTMLElement,
  session: ActiveSession,
  displayCount: number,
  cb: SessionViewCallbacks
): void {
  container.innerHTML = `
    <div class="session-wrapper">
      <div class="session-toolbar" data-testid="session-toolbar">
        <div class="toolbar-group">
          <strong>${session.targetName}</strong>
          <span class="os-tag">${session.targetOs.toUpperCase()}</span>
          <span id="session-metrics" style="font-size: 12px; color: #9ca3af;">
            Display ${session.displayIndex}/${Math.max(1, displayCount)} · ${session.fps} FPS · ${session.latencyMs}ms
          </span>
        </div>

        <div class="toolbar-group">
          <button type="button" class="toolbar-btn" id="btn-display">
            Display (${session.displayIndex}/${Math.max(1, displayCount)})
          </button>
          <button type="button" class="toolbar-btn" id="btn-clipboard">
            Clipboard: ${session.clipboardSync ? "ON" : "OFF"}
          </button>
          <label class="toolbar-btn" style="cursor: pointer;">
            Send File
            <input type="file" id="input-send-file" style="display: none;" />
          </label>
          <select id="select-quality" class="toolbar-btn" aria-label="Quality">
            <option value="auto" ${session.quality === "auto" ? "selected" : ""}>Quality: Auto</option>
            <option value="smooth" ${session.quality === "smooth" ? "selected" : ""}>Quality: 60fps</option>
            <option value="sharp" ${session.quality === "sharp" ? "selected" : ""}>Quality: Sharp</option>
          </select>
          <button
            type="button"
            class="toolbar-btn danger"
            id="btn-disconnect"
            data-testid="btn-disconnect"
          >
            Disconnect
          </button>
        </div>
      </div>

      <div class="remote-canvas-area">
        <img
          id="remote-stream-img"
          alt="Remote Desktop Stream"
          class="hidden"
          style="max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 6px;"
        />
        <div id="simulated-screen-box" class="simulated-screen">
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <span style="font-size: 12px; color: #94a3b8;">
              CDARM - Remote Session [${session.targetId}] (Waiting for video stream / Test Pad)
            </span>
            <span id="session-file-status" style="font-size: 12px; color: #34d399;"></span>
          </div>
          <textarea
            id="remote-test-editor"
            placeholder="Khu vực kiểm thử bàn phím & clipboard (TC-05 / TC-06): thử gõ CDARM_TEST_OK hoặc dán text..."
          ></textarea>
        </div>
      </div>
    </div>
  `;

  container.querySelector("#btn-disconnect")?.addEventListener("click", () => {
    cb.onDisconnect(session.targetId);
  });

  container.querySelector("#btn-display")?.addEventListener("click", () => {
    cb.onSwitchDisplay(session.targetId);
  });

  container.querySelector("#btn-clipboard")?.addEventListener("click", () => {
    cb.onToggleClipboard(session.targetId);
  });

  container.querySelector("#select-quality")?.addEventListener("change", (e) => {
    cb.onChangeQuality(session.targetId, (e.target as HTMLSelectElement).value as QualityPreset);
  });

  container.querySelector("#input-send-file")?.addEventListener("change", (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (file) {
      cb.onSendFile(session.targetId, file.name);
      const statusEl = container.querySelector("#session-file-status");
      if (statusEl) {
        statusEl.textContent = `Sent: ${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`;
      }
    }
  });
}
