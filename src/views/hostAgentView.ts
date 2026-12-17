import { HostState, IncomingRequest } from "../types";

export interface HostViewCallbacks {
  onToggleAgent: () => void;
  onRefreshPin: () => void;
  onToggleUnattended: (enabled: boolean) => void;
  onToggleAutoAccept: (enabled: boolean) => void;
  onSaveUnattendedPass: (password: string) => void;
  onToggleAutoStart: (enabled: boolean) => void;
  onSimulateIncoming: () => void;
  onAcceptIncoming: () => void;
  onRejectIncoming: () => void;
  onPermissionChange: (key: keyof HostState["permissions"], value: boolean) => void;
}

export function renderHostAgentView(
  container: HTMLElement,
  host: HostState,
  incoming: IncomingRequest | null,
  activeCaller: IncomingRequest | null,
  cb: HostViewCallbacks
): void {
  container.innerHTML = `
    <div class="host-layout">
      <!-- Cột trái: Trạng thái dịch vụ chạy ngầm & Unattended Access -->
      <section class="card">
        <div class="card-title">
          <span>Background Host Agent (Tray / Service)</span>
          <span
            class="agent-badge ${host.agentRunning ? "" : "stopped"}"
            data-testid="host-agent-status"
          >
            ${host.agentRunning ? "Running" : "Stopped"}
          </span>
        </div>
        <p class="muted">
          Bản chạy ngầm trên máy được điều khiển (Windows System Tray / macOS Menu Bar).
        </p>

        <div class="this-desk-id">${host.id}</div>

        <div class="pin-box">
          <div>
            <span class="muted">One-time PIN</span><br />
            <span class="pin-value">${host.pin}</span>
          </div>
          <button type="button" class="btn-secondary" id="host-refresh-pin">Refresh PIN</button>
        </div>

        <div class="btn-row" style="margin-bottom: 16px;">
          <button type="button" class="btn-secondary" id="btn-toggle-agent">
            ${host.agentRunning ? "Pause Background Agent" : "Start Background Agent"}
          </button>
          <button type="button" class="btn-secondary" id="btn-sim-incoming">
            Simulate Incoming Request
          </button>
        </div>

        <hr style="border: none; border-top: 1px solid var(--border-color); margin: 14px 0;" />

        <div class="setting-row" style="margin-bottom: 10px;">
          <div>
            <strong>Unattended Access</strong>
            <p class="muted">Cho phép tự kết nối bằng mật khẩu cố định khi vắng mặt</p>
          </div>
          <input
            type="checkbox"
            id="toggle-unattended"
            data-testid="toggle-unattended"
            ${host.unattendedEnabled ? "checked" : ""}
          />
        </div>

        <div class="connect-input-group" style="margin-bottom: 12px;">
          <input
            type="password"
            id="input-unattended-pass"
            placeholder="${host.unattendedPasswordSet ? "•••••••• (Password saved)" : "Set fixed password"}"
            ${host.unattendedEnabled ? "" : "disabled"}
          />
          <button
            type="button"
            class="btn-secondary"
            id="btn-save-unattended"
            ${host.unattendedEnabled ? "" : "disabled"}
          >
            Save Pass
          </button>
        </div>

        <div class="setting-row" style="margin-bottom: 10px;">
          <div>
            <strong>Auto-Accept Connections</strong>
            <p class="muted">Tự động chấp nhận kết nối khi đúng PIN (không cần bấm Accept)</p>
          </div>
          <input
            type="checkbox"
            id="toggle-auto-accept"
            data-testid="toggle-auto-accept"
            ${host.autoAccept ? "checked" : ""}
          />
        </div>

        <div class="setting-row">
          <div>
            <strong>Start with OS</strong>
            <p class="muted">Tự khởi chạy ngầm cùng Windows / macOS</p>
          </div>
          <input type="checkbox" id="toggle-autostart" ${host.autoStart ? "checked" : ""} />
        </div>
      </section>

      <!-- Cột phải: Cửa sổ Accept Connection giống AnyDesk & Active HUD -->
      <section style="display: flex; flex-direction: column; gap: 16px;">
        <div class="incoming-popup">
          <div class="card-title">
            <span>Incoming Connection Window</span>
            <span class="os-tag">${incoming ? incoming.callerOs.toUpperCase() : "IDLE"}</span>
          </div>

          ${
            incoming
              ? `
                <p><strong>${incoming.callerName}</strong> (<span style="font-family: var(--font-mono);">${incoming.callerId}</span>) muốn kết nối vào máy này.</p>
                <div class="perm-list">
                  <label class="perm-item">
                    <input type="checkbox" id="perm-mouse" ${host.permissions.mouseKeyboard ? "checked" : ""} />
                    Allow Mouse & Keyboard control
                  </label>
                  <label class="perm-item">
                    <input type="checkbox" id="perm-clipboard" ${host.permissions.clipboard ? "checked" : ""} />
                    Allow Clipboard sync
                  </label>
                  <label class="perm-item">
                    <input type="checkbox" id="perm-file" ${host.permissions.fileTransfer ? "checked" : ""} />
                    Allow File Transfer
                  </label>
                </div>
                <div class="btn-row">
                  <button type="button" class="btn-accept" id="btn-accept-incoming" data-testid="btn-accept-incoming">
                    Accept
                  </button>
                  <button type="button" class="btn-secondary" id="btn-reject-incoming" data-testid="btn-reject-incoming">
                    Dismiss
                  </button>
                </div>
              `
              : `
                <p class="muted">
                  Hiện chưa có yêu cầu kết nối đến. Bấm <strong>Simulate Incoming Request</strong> ở bên trái để xem thử giao diện Accept kiểu AnyDesk.
                </p>
              `
          }
        </div>

        <div class="card">
          <div class="card-title">
            <span>Active Host Session (Mini-HUD)</span>
            <span class="os-tag">${activeCaller ? "CONNECTED" : "NONE"}</span>
          </div>
          ${
            activeCaller
              ? `
                <p>Đang bị điều khiển bởi <strong>${activeCaller.callerName}</strong> (${activeCaller.callerId}).</p>
                <button type="button" class="btn-primary" id="btn-host-end-session">End Remote Control</button>
              `
              : `<p class="muted">Không có phiên điều khiển nào đang hoạt động trên máy này.</p>`
          }
        </div>
      </section>
    </div>
  `;

  container.querySelector("#host-refresh-pin")?.addEventListener("click", cb.onRefreshPin);
  container.querySelector("#btn-toggle-agent")?.addEventListener("click", cb.onToggleAgent);
  container.querySelector("#btn-sim-incoming")?.addEventListener("click", cb.onSimulateIncoming);
  container.querySelector("#btn-accept-incoming")?.addEventListener("click", cb.onAcceptIncoming);
  container.querySelector("#btn-reject-incoming")?.addEventListener("click", cb.onRejectIncoming);
  container.querySelector("#btn-host-end-session")?.addEventListener("click", cb.onRejectIncoming);

  container.querySelector("#toggle-unattended")?.addEventListener("change", (e) => {
    cb.onToggleUnattended((e.target as HTMLInputElement).checked);
  });

  container.querySelector("#btn-save-unattended")?.addEventListener("click", () => {
    const input = container.querySelector("#input-unattended-pass") as HTMLInputElement | null;
    if (input && input.value.trim()) {
      cb.onSaveUnattendedPass(input.value.trim());
    }
  });

  container.querySelector("#toggle-auto-accept")?.addEventListener("change", (e) => {
    cb.onToggleAutoAccept((e.target as HTMLInputElement).checked);
  });

  container.querySelector("#toggle-autostart")?.addEventListener("change", (e) => {
    cb.onToggleAutoStart((e.target as HTMLInputElement).checked);
  });

  container.querySelector("#perm-mouse")?.addEventListener("change", (e) => {
    cb.onPermissionChange("mouseKeyboard", (e.target as HTMLInputElement).checked);
  });
  container.querySelector("#perm-clipboard")?.addEventListener("change", (e) => {
    cb.onPermissionChange("clipboard", (e.target as HTMLInputElement).checked);
  });
  container.querySelector("#perm-file")?.addEventListener("change", (e) => {
    cb.onPermissionChange("fileTransfer", (e.target as HTMLInputElement).checked);
  });
}
