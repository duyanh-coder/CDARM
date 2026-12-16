import { ActiveSession, QualityPreset } from "../types";
import { RemoteInputPayload } from "../api/tauriBridge";

export interface SessionViewCallbacks {
  onDisconnect: (targetId: string) => void;
  onChangeQuality: (targetId: string, quality: QualityPreset) => void;
  onSwitchDisplay: (targetId: string) => void;
  onToggleClipboard: (targetId: string) => void;
  onToggleInput: (targetId: string) => void;
  onSendFile: (targetId: string, file: File) => void;
  onSyncClipboard: (targetId: string) => void;
  onRemoteInput: (targetId: string, event: RemoteInputPayload) => void;
}

function detectClientOs(): "windows" | "macos" {
  return navigator.userAgent.toLowerCase().includes("mac") ? "macos" : "windows";
}

export function renderSessionView(
  container: HTMLElement,
  session: ActiveSession,
  displayCount: number,
  smartKeymap: boolean,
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
          <button type="button" class="toolbar-btn" id="btn-toggle-input" data-testid="btn-toggle-input">
            Input: ${session.interactiveInput ? "Interactive" : "View Only"}
          </button>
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

      <div class="remote-canvas-area" id="remote-canvas-area" tabindex="0">
        <img
          id="remote-stream-img"
          alt="Remote Desktop Stream"
          class="hidden"
          draggable="false"
          style="max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 6px; user-select: none;"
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

  container.querySelector("#btn-toggle-input")?.addEventListener("click", () => {
    cb.onToggleInput(session.targetId);
  });

  container.querySelector("#btn-display")?.addEventListener("click", () => {
    cb.onSwitchDisplay(session.targetId);
  });

  container.querySelector("#btn-clipboard")?.addEventListener("click", () => {
    cb.onToggleClipboard(session.targetId);
    if (session.clipboardSync) {
      cb.onSyncClipboard(session.targetId);
    }
  });

  container.querySelector("#select-quality")?.addEventListener("change", (e) => {
    cb.onChangeQuality(session.targetId, (e.target as HTMLSelectElement).value as QualityPreset);
  });

  container.querySelector("#input-send-file")?.addEventListener("change", (e) => {
    const file = (e.target as HTMLInputElement).files?.[0];
    if (file) {
      cb.onSendFile(session.targetId, file);
      const statusEl = container.querySelector("#session-file-status");
      if (statusEl) {
        statusEl.textContent = `Sent: ${file.name} (${Math.max(1, Math.round(file.size / 1024))} KB)`;
      }
    }
  });

  // Bắt sự kiện chuột & bàn phím khi bật chế độ Interactive
  const streamImg = container.querySelector("#remote-stream-img") as HTMLImageElement | null;
  const canvasArea = container.querySelector("#remote-canvas-area") as HTMLElement | null;
  let lastMoveSent = 0;

  if (streamImg && canvasArea) {
    const computeNorm = (e: MouseEvent): { x: number; y: number } | null => {
      const rect = streamImg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
      return { x, y };
    };

    streamImg.addEventListener("mousemove", (e) => {
      if (!session.interactiveInput) return;
      const now = performance.now();
      if (now - lastMoveSent < 28) return;
      lastMoveSent = now;
      const pos = computeNorm(e);
      if (pos) {
        cb.onRemoteInput(session.targetId, {
          kind: "mouse_move",
          norm_x: pos.x,
          norm_y: pos.y,
          display_index: Math.max(0, session.displayIndex - 1),
        });
      }
    });

    const mapBtn = (btn: number): "left" | "right" | "middle" =>
      btn === 2 ? "right" : btn === 1 ? "middle" : "left";

    streamImg.addEventListener("mousedown", (e) => {
      if (!session.interactiveInput) return;
      canvasArea.focus();
      cb.onRemoteInput(session.targetId, {
        kind: "mouse_button",
        button: mapBtn(e.button),
        pressed: true,
      });
    });

    streamImg.addEventListener("mouseup", (e) => {
      if (!session.interactiveInput) return;
      cb.onRemoteInput(session.targetId, {
        kind: "mouse_button",
        button: mapBtn(e.button),
        pressed: false,
      });
    });

    streamImg.addEventListener("contextmenu", (e) => {
      if (session.interactiveInput) e.preventDefault();
    });

    // Hỗ trợ cảm ứng (Touch) trên Android / Tablet
    const computeTouchNorm = (touch: Touch): { x: number; y: number } | null => {
      const rect = streamImg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      return {
        x: Math.min(1, Math.max(0, (touch.clientX - rect.left) / rect.width)),
        y: Math.min(1, Math.max(0, (touch.clientY - rect.top) / rect.height)),
      };
    };

    streamImg.addEventListener(
      "touchstart",
      (e) => {
        if (!session.interactiveInput || e.touches.length === 0) return;
        e.preventDefault();
        const pos = computeTouchNorm(e.touches[0]);
        if (pos) {
          cb.onRemoteInput(session.targetId, {
            kind: "mouse_move",
            norm_x: pos.x,
            norm_y: pos.y,
            display_index: Math.max(0, session.displayIndex - 1),
          });
          cb.onRemoteInput(session.targetId, {
            kind: "mouse_button",
            button: "left",
            pressed: true,
          });
        }
      },
      { passive: false }
    );

    streamImg.addEventListener(
      "touchmove",
      (e) => {
        if (!session.interactiveInput || e.touches.length === 0) return;
        e.preventDefault();
        const now = performance.now();
        if (now - lastMoveSent < 28) return;
        lastMoveSent = now;
        const pos = computeTouchNorm(e.touches[0]);
        if (pos) {
          cb.onRemoteInput(session.targetId, {
            kind: "mouse_move",
            norm_x: pos.x,
            norm_y: pos.y,
            display_index: Math.max(0, session.displayIndex - 1),
          });
        }
      },
      { passive: false }
    );

    streamImg.addEventListener(
      "touchend",
      (e) => {
        if (!session.interactiveInput) return;
        e.preventDefault();
        cb.onRemoteInput(session.targetId, {
          kind: "mouse_button",
          button: "left",
          pressed: false,
        });
      },
      { passive: false }
    );

    streamImg.addEventListener(
      "wheel",
      (e) => {
        if (!session.interactiveInput) return;
        e.preventDefault();
        cb.onRemoteInput(session.targetId, {
          kind: "mouse_wheel",
          delta_x: Math.round(e.deltaX / 30),
          delta_y: Math.round(-e.deltaY / 30),
        });
      },
      { passive: false }
    );

    const sourceOs = detectClientOs();
    canvasArea.addEventListener("keydown", (e) => {
      if (!session.interactiveInput) return;
      e.preventDefault();
      cb.onRemoteInput(session.targetId, {
        kind: "key_action",
        key: e.key,
        pressed: true,
        ctrl: e.ctrlKey,
        alt: e.altKey,
        shift: e.shiftKey,
        meta: e.metaKey,
        smart_keymap: smartKeymap,
        source_os: sourceOs,
      });
    });

    canvasArea.addEventListener("keyup", (e) => {
      if (!session.interactiveInput) return;
      e.preventDefault();
      cb.onRemoteInput(session.targetId, {
        kind: "key_action",
        key: e.key,
        pressed: false,
        ctrl: e.ctrlKey,
        alt: e.altKey,
        shift: e.shiftKey,
        meta: e.metaKey,
        smart_keymap: smartKeymap,
        source_os: sourceOs,
      });
    });
  }
}
