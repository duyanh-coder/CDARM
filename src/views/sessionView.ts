import { ActiveSession, QualityPreset } from "../types";
import { RemoteInputPayload } from "../api/tauriBridge";
import { Lang, t } from "../i18n";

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

type TouchMouseMode = "touchpad" | "direct" | "drag";

function detectClientOs(): "windows" | "macos" {
  return navigator.userAgent.toLowerCase().includes("mac") ? "macos" : "windows";
}

export function renderSessionView(
  container: HTMLElement,
  session: ActiveSession,
  displayCount: number,
  smartKeymap: boolean,
  lang: Lang,
  cb: SessionViewCallbacks
): void {
  let keysBarOpen = false;
  let isFullscreen = false;
  let fabOpen = false;
  let mouseMode: TouchMouseMode = "touchpad";
  let showCursor = true;
  let zoomLevel = 1.0;

  container.innerHTML = `
    <div class="session-wrapper" id="session-wrapper">
      <div class="session-toolbar" data-testid="session-toolbar">
        <div class="toolbar-group">
          <strong>${session.targetName}</strong>
          <span class="os-tag">${session.targetOs.toUpperCase()}</span>
          <span id="session-metrics" style="font-size: 12px; color: #9ca3af;">
            Display ${session.displayIndex}/${Math.max(1, displayCount)} · ${session.fps} FPS · ${session.latencyMs}ms
          </span>
        </div>

        <div class="toolbar-group">
          <button type="button" class="toolbar-btn" id="btn-fullscreen" data-testid="btn-fullscreen">
            ${t(lang, "btnFullscreen")}
          </button>
          <button type="button" class="toolbar-btn" id="btn-toggle-cursor" data-testid="btn-toggle-cursor">
            ${t(lang, "btnCursorOn")}
          </button>
          <button type="button" class="toolbar-btn" id="btn-zoom-out" title="Zoom Out">-</button>
          <button type="button" class="toolbar-btn" id="btn-zoom-reset" title="Reset Zoom">100%</button>
          <button type="button" class="toolbar-btn" id="btn-zoom-in" title="Zoom In">+</button>
          <button type="button" class="toolbar-btn" id="btn-toggle-keys" data-testid="btn-toggle-keys">
            ${t(lang, "btnKeys")}
          </button>
          <button type="button" class="toolbar-btn" id="btn-toggle-input" data-testid="btn-toggle-input">
            ${session.interactiveInput ? t(lang, "btnInputInteractive") : t(lang, "btnInputViewOnly")}
          </button>
          <button type="button" class="toolbar-btn" id="btn-display">
            Display (${session.displayIndex}/${Math.max(1, displayCount)})
          </button>
          <button type="button" class="toolbar-btn" id="btn-clipboard">
            Clipboard: ${session.clipboardSync ? "ON" : "OFF"}
          </button>
          <label class="toolbar-btn" style="cursor: pointer;">
            ${t(lang, "btnSendFile")}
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
            ${t(lang, "btnDisconnect")}
          </button>
        </div>
      </div>

      <!-- Thanh Phím chức năng & Bàn phím ảo cho Android -->
      <div id="session-keys-bar" class="session-keys-bar hidden" data-testid="session-keys-bar">
        <div class="keys-row">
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
            placeholder="${t(lang, "kbdPlaceholder")}"
            autocomplete="off"
          />
          <button type="button" class="btn-primary" id="btn-send-text" style="padding: 5px 12px; font-size: 12px;">
            ${t(lang, "btnSend")}
          </button>
          <button type="button" class="toolbar-btn" id="btn-hide-keys">${t(lang, "btnHide")}</button>
        </div>
      </div>

      <div class="remote-canvas-area" id="remote-canvas-area" tabindex="0">
        <div class="canvas-viewport" id="canvas-viewport">
          <img
            id="remote-stream-img"
            alt="Remote Desktop Stream"
            class="hidden"
            draggable="false"
            style="width: 100%; height: 100%; object-fit: contain; border-radius: 6px; user-select: none;"
          />
          <div id="remote-cursor-dot" class="remote-cursor-dot hidden" aria-hidden="true">
            <svg width="20" height="24" viewBox="0 0 20 24" fill="none">
              <path d="M2 2L2 19L6.5 14.5L9.8 21.5L12.6 20.2L9.3 13.2L15.5 13.2L2 2Z" fill="#ffffff" stroke="#111827" stroke-width="1.8" stroke-linejoin="round" />
            </svg>
          </div>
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

      <!-- Nút Menu Nổi kiểu AnyDesk bên cạnh màn hình -->
      <div class="floating-fab-container" data-testid="floating-fab-container">
        <div id="floating-fab-menu" class="floating-fab-menu hidden">
          <div class="fab-section-title">${t(lang, "fabScreenKbd")}</div>
          <button type="button" class="fab-item-btn" id="fab-fullscreen">
            <span>${t(lang, "btnFullscreen")}</span>
            <span id="fab-fs-state">OFF</span>
          </button>
          <button type="button" class="fab-item-btn" id="fab-cursor">
            <span>${t(lang, "btnCursorOn")}</span>
            <span id="fab-cursor-state">ON</span>
          </button>
          <div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 5px;">
            <button type="button" class="toolbar-btn" id="fab-zoom-out">Zoom -</button>
            <button type="button" class="toolbar-btn" id="fab-zoom-reset">100%</button>
            <button type="button" class="toolbar-btn" id="fab-zoom-in">Zoom +</button>
          </div>
          <button type="button" class="fab-item-btn" id="fab-keyboard">
            <span>${t(lang, "fabAndroidKbd")}</span>
            <span>Open</span>
          </button>

          <div class="fab-section-title">${t(lang, "fabMouseMode")}</div>
          <button type="button" class="fab-item-btn active" data-mouse-mode="touchpad">
            <span>${t(lang, "fabTouchpad")}</span>
            <span>✓</span>
          </button>
          <button type="button" class="fab-item-btn" data-mouse-mode="direct">
            <span>${t(lang, "fabDirect")}</span>
            <span></span>
          </button>
          <button type="button" class="fab-item-btn" data-mouse-mode="drag">
            <span>${t(lang, "fabDrag")}</span>
            <span></span>
          </button>
          <button type="button" class="fab-item-btn" id="fab-right-click">
            <span>${t(lang, "fabRightClick")}</span>
            <span>Tap</span>
          </button>

          <div class="fab-section-title">${t(lang, "fabQuickKeys")}</div>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 5px;">
            <button type="button" class="toolbar-btn" data-send-key="Escape">Esc</button>
            <button type="button" class="toolbar-btn" data-send-key="Meta">Win/Cmd</button>
            <button type="button" class="toolbar-btn" data-combo="alt+Tab">Alt+Tab</button>
            <button type="button" class="toolbar-btn" data-combo="ctrl+alt+Delete">Ctrl+Alt+Del</button>
            <button type="button" class="toolbar-btn" data-combo="ctrl+c">Ctrl+C</button>
            <button type="button" class="toolbar-btn" data-combo="ctrl+v">Ctrl+V</button>
          </div>

          <button type="button" class="fab-item-btn danger" id="fab-disconnect" style="margin-top: 6px;">
            <span>✖ ${t(lang, "btnDisconnect")}</span>
            <span>Exit</span>
          </button>
        </div>

        <button
          type="button"
          class="floating-fab-btn"
          id="btn-fab-toggle"
          data-testid="btn-fab-toggle"
          title="CDARM Quick Menu"
          aria-label="CDARM Quick Menu"
        >
          ☰
        </button>
      </div>
    </div>
  `;

  const wrapper = container.querySelector("#session-wrapper") as HTMLElement;
  const keysBar = container.querySelector("#session-keys-bar") as HTMLElement;
  const fabMenu = container.querySelector("#floating-fab-menu") as HTMLElement;
  const viewportEl = container.querySelector("#canvas-viewport") as HTMLElement | null;
  const cursorDotEl = container.querySelector("#remote-cursor-dot") as HTMLElement | null;
  const virtualKbdInput = container.querySelector("#virtual-kbd-input") as HTMLInputElement | null;
  const sourceOs = detectClientOs();

  const applyZoom = (next: number) => {
    zoomLevel = Math.min(3.0, Math.max(1.0, Math.round(next * 100) / 100));
    if (viewportEl) {
      viewportEl.style.transform = `scale(${zoomLevel})`;
    }
    const label = `${Math.round(zoomLevel * 100)}%`;
    const btnReset = container.querySelector("#btn-zoom-reset");
    const fabReset = container.querySelector("#fab-zoom-reset");
    if (btnReset) btnReset.textContent = label;
    if (fabReset) fabReset.textContent = label;
  };

  const toggleCursor = () => {
    showCursor = !showCursor;
    const btn = container.querySelector("#btn-toggle-cursor");
    const fabState = container.querySelector("#fab-cursor-state");
    if (btn) btn.textContent = showCursor ? t(lang, "btnCursorOn") : t(lang, "btnCursorOff");
    if (fabState) fabState.textContent = showCursor ? "ON" : "OFF";
    if (cursorDotEl) {
      cursorDotEl.classList.toggle("hidden", !showCursor);
    }
    const imgEl = container.querySelector("#remote-stream-img") as HTMLElement | null;
    if (imgEl) {
      imgEl.style.cursor = showCursor ? "default" : "none";
    }
  };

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

  const toggleFullscreen = () => {
    isFullscreen = !isFullscreen;
    wrapper.classList.toggle("is-fullscreen", isFullscreen);
    const fsBtn = container.querySelector("#btn-fullscreen");
    const fabFsState = container.querySelector("#fab-fs-state");
    if (fsBtn) fsBtn.textContent = isFullscreen ? t(lang, "btnExitFullscreen") : t(lang, "btnFullscreen");
    if (fabFsState) fabFsState.textContent = isFullscreen ? "ON" : "OFF";
    if (isFullscreen) {
      wrapper.requestFullscreen?.().catch(() => {});
    } else if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const openAndroidKeyboard = () => {
    keysBarOpen = true;
    keysBar.classList.remove("hidden");
    fabOpen = false;
    fabMenu.classList.add("hidden");
    setTimeout(() => {
      virtualKbdInput?.focus();
    }, 50);
  };

  container.querySelector("#btn-disconnect")?.addEventListener("click", () => cb.onDisconnect(session.targetId));
  container.querySelector("#fab-disconnect")?.addEventListener("click", () => cb.onDisconnect(session.targetId));
  container.querySelector("#btn-fullscreen")?.addEventListener("click", toggleFullscreen);
  container.querySelector("#fab-fullscreen")?.addEventListener("click", toggleFullscreen);
  container.querySelector("#btn-toggle-cursor")?.addEventListener("click", toggleCursor);
  container.querySelector("#fab-cursor")?.addEventListener("click", toggleCursor);
  container.querySelector("#btn-zoom-in")?.addEventListener("click", () => applyZoom(zoomLevel + 0.25));
  container.querySelector("#btn-zoom-out")?.addEventListener("click", () => applyZoom(zoomLevel - 0.25));
  container.querySelector("#btn-zoom-reset")?.addEventListener("click", () => applyZoom(1.0));
  container.querySelector("#fab-zoom-in")?.addEventListener("click", () => applyZoom(zoomLevel + 0.25));
  container.querySelector("#fab-zoom-out")?.addEventListener("click", () => applyZoom(zoomLevel - 0.25));
  container.querySelector("#fab-zoom-reset")?.addEventListener("click", () => applyZoom(1.0));
  container.querySelector("#fab-keyboard")?.addEventListener("click", openAndroidKeyboard);

  container.querySelector("#btn-toggle-keys")?.addEventListener("click", () => {
    keysBarOpen = !keysBarOpen;
    keysBar.classList.toggle("hidden", !keysBarOpen);
    if (keysBarOpen) virtualKbdInput?.focus();
  });

  container.querySelector("#btn-hide-keys")?.addEventListener("click", () => {
    keysBarOpen = false;
    keysBar.classList.add("hidden");
  });

  container.querySelector("#btn-fab-toggle")?.addEventListener("click", () => {
    fabOpen = !fabOpen;
    fabMenu.classList.toggle("hidden", !fabOpen);
  });

  // Chọn loại chuột từ Menu nổi
  container.querySelectorAll<HTMLButtonElement>("[data-mouse-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const mode = btn.dataset.mouseMode as TouchMouseMode;
      if (!mode) return;
      mouseMode = mode;
      container.querySelectorAll<HTMLButtonElement>("[data-mouse-mode]").forEach((b) => {
        const active = b.dataset.mouseMode === mode;
        b.classList.toggle("active", active);
        const mark = b.querySelector("span:last-child");
        if (mark) mark.textContent = active ? "✓" : "";
      });
    });
  });

  const triggerRightClick = () => {
    cb.onRemoteInput(session.targetId, { kind: "mouse_button", button: "right", pressed: true });
    cb.onRemoteInput(session.targetId, { kind: "mouse_button", button: "right", pressed: false });
  };
  container.querySelector("#btn-right-click")?.addEventListener("click", triggerRightClick);
  container.querySelector("#fab-right-click")?.addEventListener("click", triggerRightClick);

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
    } else if (e.key === "Backspace" && !virtualKbdInput.value) {
      sendKeyPress("Backspace");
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

  // Bắt sự kiện chuột (Desktop) & cảm ứng (3 chế độ chuột kiểu AnyDesk)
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

    const updateCursorDot = (normX: number, normY: number) => {
      if (!cursorDotEl) return;
      if (!showCursor) {
        cursorDotEl.classList.add("hidden");
        return;
      }
      cursorDotEl.classList.remove("hidden");
      cursorDotEl.style.left = `${normX * 100}%`;
      cursorDotEl.style.top = `${normY * 100}%`;
    };

    streamImg.addEventListener("mousemove", (e) => {
      if (!session.interactiveInput) return;
      const now = performance.now();
      if (now - lastMoveSent < 28) return;
      lastMoveSent = now;
      const pos = computeNorm(e.clientX, e.clientY);
      if (pos) {
        updateCursorDot(pos.x, pos.y);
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

    let touchStartX = 0;
    let touchStartY = 0;
    let touchMoved = false;
    let cursorX = 0.5;
    let cursorY = 0.5;
    let prevTouchX = 0;
    let prevTouchY = 0;

    streamImg.addEventListener(
      "touchstart",
      (e) => {
        if (!session.interactiveInput || e.touches.length === 0) return;
        e.preventDefault();
        const t = e.touches[0];
        touchStartX = t.clientX;
        touchStartY = t.clientY;
        prevTouchX = t.clientX;
        prevTouchY = t.clientY;
        touchMoved = false;

        const pos = computeNorm(t.clientX, t.clientY);
        if (pos && mouseMode !== "touchpad") {
          cursorX = pos.x;
          cursorY = pos.y;
          updateCursorDot(pos.x, pos.y);
          cb.onRemoteInput(session.targetId, {
            kind: "mouse_move",
            norm_x: pos.x,
            norm_y: pos.y,
            display_index: Math.max(0, session.displayIndex - 1),
          });
          if (mouseMode === "drag") {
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
        if (now - lastMoveSent < 24) return;
        lastMoveSent = now;

        if (mouseMode === "touchpad") {
          const rect = streamImg.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            cursorX = Math.min(1, Math.max(0, cursorX + ((t.clientX - prevTouchX) / rect.width) * 1.4));
            cursorY = Math.min(1, Math.max(0, cursorY + ((t.clientY - prevTouchY) / rect.height) * 1.4));
            prevTouchX = t.clientX;
            prevTouchY = t.clientY;
            updateCursorDot(cursorX, cursorY);
            cb.onRemoteInput(session.targetId, {
              kind: "mouse_move",
              norm_x: cursorX,
              norm_y: cursorY,
              display_index: Math.max(0, session.displayIndex - 1),
            });
          }
        } else {
          const pos = computeNorm(t.clientX, t.clientY);
          if (pos) {
            updateCursorDot(pos.x, pos.y);
            cb.onRemoteInput(session.targetId, {
              kind: "mouse_move",
              norm_x: pos.x,
              norm_y: pos.y,
              display_index: Math.max(0, session.displayIndex - 1),
            });
          }
        }
      },
      { passive: false }
    );

    streamImg.addEventListener(
      "touchend",
      (e) => {
        if (!session.interactiveInput) return;
        e.preventDefault();
        if (mouseMode === "drag") {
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
