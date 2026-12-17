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
  let keysBarOpen = false;
  let touchDragMode = false;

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
          <button type="button" class="toolbar-btn" id="btn-toggle-keys" data-testid="btn-toggle-keys">
            ⌨ Keys
          </button>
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

      <!-- Menu Phím chức năng & Bàn phím ảo cho Remote (đặc biệt tiện trên Android) -->
      <div id="session-keys-bar" class="session-keys-bar hidden" data-testid="session-keys-bar">
        <div class="keys-row">
          <button type="button" class="toolbar-btn" id="btn-touch-drag">Touch: Move/Tap</button>
          <button type="button" class="toolbar-btn" id="btn-right-click">Right Click</button>
          <button type="button" class="toolbar-btn" data-send-key="Escape">Esc</button>
          <button type="button" class="toolbar-btn" data-send-key="Tab">Tab</button>
          <button type="button" class="toolbar-btn" data-send-key="Enter">Enter</button>
          <button type="button" class="toolbar-btn" data-send-key="Backspace">Backspace</button>
          <button type="button" class="toolbar-btn" data-send-key="Meta">Win / Cmd</button>
          <button type="button" class="toolbar-btn" data-combo="alt+Tab">Alt+Tab</button>
          <button type="button" class="toolbar-btn" data-combo="ctrl+c">Ctrl+C</button>
          <button type="button" class="toolbar-btn" data-combo="ctrl+v">Ctrl+V</button>
          <button type="button" class="toolbar-btn" data-combo="ctrl+z">Ctrl+Z</button>
          <button type="button" class="toolbar-btn" data-combo="ctrl+alt+Delete">Ctrl+Alt+Del</button>
          <select id="select-fkey" class="toolbar-btn" aria-label="Function Key">
            <option value="F1">F1</option>
            <option value="F2">F2</option>
            <option value="F3">F3</option>
            <option value="F4">F4</option>
            <option value="F5">F5</option>
            <option value="F6">F6</option>
            <option value="F7">F7</option>
            <option value="F8">F8</option>
            <option value="F9">F9</option>
            <option value="F10">F10</option>
            <option value="F11">F11</option>
            <option value="F12">F12</option>
          </select>
          <button type="button" class="toolbar-btn" id="btn-send-fkey">Send F-Key</button>
        </div>
        <div class="keys-row">
          <input
            type="text"
            id="virtual-kbd-input"
            class="virtual-kbd-input"
            placeholder="Mở bàn phím ảo & gõ chữ gửi sang PC..."
            autocomplete="off"
          />
          <button type="button" class="btn-primary" id="btn-send-text" style="padding: 5px 12px; font-size: 12px;">
            Send Text
          </button>
        </div>
      </div>

      <div class="remote-canvas-area" id="remote-canvas-area" tabindex="0">
        <img
          id="remote-stream-img"
          alt="Remote Desktop Stream"
          class="hidden"
          draggable="false"
          style="width: 100%; height: 100%; object-fit: contain; border-radius: 6px; user-select: none;"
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
            placeholder="Đang chờ khung hình từ máy đích... (hoặc dùng để test phím/clipboard)"
          ></textarea>
        </div>
      </div>
    </div>
  `;

  const sourceOs = detectClientOs();
  const sendKeyPress = (
    key: string,
    mods: { ctrl?: boolean; alt?: boolean; shift?: boolean; meta?: boolean } = {}
  ) => {
    const base = {
      kind: "key_action" as const,
      key,
      ctrl: Boolean(mods.ctrl),
      alt: Boolean(mods.alt),
      shift: Boolean(mods.shift),
      meta: Boolean(mods.meta),
      smart_keymap: smartKeymap,
      source_os: sourceOs,
    };
    cb.onRemoteInput(session.targetId, { ...base, pressed: true });
    cb.onRemoteInput(session.targetId, { ...base, pressed: false });
  };

  container.querySelector("#btn-disconnect")?.addEventListener("click", () => {
    cb.onDisconnect(session.targetId);
  });

  container.querySelector("#btn-toggle-keys")?.addEventListener("click", () => {
    keysBarOpen = !keysBarOpen;
    container.querySelector("#session-keys-bar")?.classList.toggle("hidden", !keysBarOpen);
  });

  const btnTouchDrag = container.querySelector("#btn-touch-drag");
  btnTouchDrag?.addEventListener("click", () => {
    touchDragMode = !touchDragMode;
    btnTouchDrag.textContent = touchDragMode ? "Touch: Drag" : "Touch: Move/Tap";
  });

  container.querySelector("#btn-right-click")?.addEventListener("click", () => {
    cb.onRemoteInput(session.targetId, { kind: "mouse_button", button: "right", pressed: true });
    cb.onRemoteInput(session.targetId, { kind: "mouse_button", button: "right", pressed: false });
  });

  container.querySelectorAll<HTMLButtonElement>("[data-send-key]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const k = btn.dataset.sendKey;
      if (k) sendKeyPress(k);
    });
  });

  container.querySelectorAll<HTMLButtonElement>("[data-combo]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const combo = btn.dataset.combo || "";
      if (combo === "alt+Tab") sendKeyPress("Tab", { alt: true });
      else if (combo === "ctrl+c") sendKeyPress("c", { ctrl: true });
      else if (combo === "ctrl+v") sendKeyPress("v", { ctrl: true });
      else if (combo === "ctrl+z") sendKeyPress("z", { ctrl: true });
      else if (combo === "ctrl+alt+Delete") sendKeyPress("Delete", { ctrl: true, alt: true });
    });
  });

  container.querySelector("#btn-send-fkey")?.addEventListener("click", () => {
    const sel = container.querySelector("#select-fkey") as HTMLSelectElement | null;
    if (sel?.value) sendKeyPress(sel.value);
  });

  const virtualKbdInput = container.querySelector("#virtual-kbd-input") as HTMLInputElement | null;
  const sendVirtualText = () => {
    if (!virtualKbdInput || !virtualKbdInput.value) return;
    cb.onRemoteInput(session.targetId, { kind: "text_input", text: virtualKbdInput.value });
    virtualKbdInput.value = "";
  };
  container.querySelector("#btn-send-text")?.addEventListener("click", sendVirtualText);
  virtualKbdInput?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      sendVirtualText();
      sendKeyPress("Enter");
    }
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

  // Bắt sự kiện chuột (Desktop) & cảm ứng (Android Trackpad Move/Tap)
  const streamImg = container.querySelector("#remote-stream-img") as HTMLImageElement | null;
  const canvasArea = container.querySelector("#remote-canvas-area") as HTMLElement | null;
  let lastMoveSent = 0;

  if (streamImg && canvasArea) {
    const computeNorm = (clientX: number, clientY: number): { x: number; y: number } | null => {
      const rect = streamImg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const x = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      const y = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
      return { x, y };
    };

    streamImg.addEventListener("mousemove", (e) => {
      if (!session.interactiveInput) return;
      const now = performance.now();
      if (now - lastMoveSent < 28) return;
      lastMoveSent = now;
      const pos = computeNorm(e.clientX, e.clientY);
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

    // Touch Trackpad: di chuyển ngón tay = Move chuột; chạm nhanh = Click trái; chỉ Drag khi bật Touch: Drag
    let touchStartX = 0;
    let touchStartY = 0;
    let touchMoved = false;

    streamImg.addEventListener(
      "touchstart",
      (e) => {
        if (!session.interactiveInput || e.touches.length === 0) return;
        e.preventDefault();
        const t = e.touches[0];
        touchStartX = t.clientX;
        touchStartY = t.clientY;
        touchMoved = false;
        const pos = computeNorm(t.clientX, t.clientY);
        if (pos) {
          cb.onRemoteInput(session.targetId, {
            kind: "mouse_move",
            norm_x: pos.x,
            norm_y: pos.y,
            display_index: Math.max(0, session.displayIndex - 1),
          });
          if (touchDragMode) {
            cb.onRemoteInput(session.targetId, {
              kind: "mouse_button",
              button: "left",
              pressed: true,
            });
          }
        }
      },
      { passive: false }
    );

    streamImg.addEventListener(
      "touchmove",
      (e) => {
        if (!session.interactiveInput || e.touches.length === 0) return;
        e.preventDefault();
        const t = e.touches[0];
        if (Math.hypot(t.clientX - touchStartX, t.clientY - touchStartY) > 6) {
          touchMoved = true;
        }
        const now = performance.now();
        if (now - lastMoveSent < 28) return;
        lastMoveSent = now;
        const pos = computeNorm(t.clientX, t.clientY);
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
        if (touchDragMode) {
          cb.onRemoteInput(session.targetId, {
            kind: "mouse_button",
            button: "left",
            pressed: false,
          });
        } else if (!touchMoved) {
          cb.onRemoteInput(session.targetId, {
            kind: "mouse_button",
            button: "left",
            pressed: true,
          });
          cb.onRemoteInput(session.targetId, {
            kind: "mouse_button",
            button: "left",
            pressed: false,
          });
        }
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
