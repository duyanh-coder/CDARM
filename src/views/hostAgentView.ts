import { HostState, IncomingRequest } from "../types";
import { Lang, t } from "../i18n";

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
  lang: Lang,
  cb: HostViewCallbacks
): void {
  container.innerHTML = `
    <div class="host-layout">
      <section class="card">
        <div class="card-title">
          <span>${t(lang, "hostAgentTitle")}</span>
          <span
            class="agent-badge ${host.agentRunning ? "" : "stopped"}"
            data-testid="host-agent-status"
          >
            ${host.agentRunning ? "Running" : "Stopped"}
          </span>
        </div>
        <p class="muted">${t(lang, "hostAgentDesc")}</p>

        <div class="this-desk-id">${host.id}</div>

        <div class="pin-box">
          <div>
            <span class="muted">${t(lang, "oneTimePin")}</span><br />
            <span class="pin-value">${host.pin}</span>
          </div>
          <button type="button" class="btn-secondary" id="host-refresh-pin">${t(lang, "btnRefreshPin")}</button>
        </div>

        <div class="btn-row" style="margin-bottom: 16px;">
          <button type="button" class="btn-secondary" id="btn-toggle-agent">
            ${host.agentRunning ? t(lang, "btnPauseAgent") : t(lang, "btnStartAgent")}
          </button>
          <button type="button" class="btn-secondary" id="btn-sim-incoming">
            ${t(lang, "btnSimIncoming")}
          </button>
        </div>

        <hr style="border: none; border-top: 1px solid var(--border-color); margin: 14px 0;" />

        <div class="setting-row" style="margin-bottom: 10px;">
          <div>
            <strong>${t(lang, "unattendedTitle")}</strong>
            <p class="muted">${t(lang, "unattendedDesc")}</p>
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
            placeholder="${host.unattendedPasswordSet ? "••••••••" : t(lang, "placeholderSecret")}"
            ${host.unattendedEnabled ? "" : "disabled"}
          />
          <button
            type="button"
            class="btn-secondary"
            id="btn-save-unattended"
            ${host.unattendedEnabled ? "" : "disabled"}
          >
            ${t(lang, "btnSave")}
          </button>
        </div>

        <div class="setting-row" style="margin-bottom: 10px;">
          <div>
            <strong>${t(lang, "autoAcceptTitle")}</strong>
            <p class="muted">${t(lang, "autoAcceptDesc")}</p>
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
            <strong>${t(lang, "startWithOsTitle")}</strong>
            <p class="muted">${t(lang, "startWithOsDesc")}</p>
          </div>
          <input type="checkbox" id="toggle-autostart" ${host.autoStart ? "checked" : ""} />
        </div>
      </section>

      <section style="display: flex; flex-direction: column; gap: 16px;">
        <div class="incoming-popup">
          <div class="card-title">
            <span>${t(lang, "incomingTitle")}</span>
            <span class="os-tag">${incoming ? incoming.callerOs.toUpperCase() : "IDLE"}</span>
          </div>

          ${
            incoming
              ? `
                <p><strong>${incoming.callerName}</strong> (<span style="font-family: var(--font-mono);">${incoming.callerId}</span>) ${t(lang, "incomingPrompt")}</p>
                <div class="perm-list">
                  <label class="perm-item">
                    <input type="checkbox" id="perm-mouse" ${host.permissions.mouseKeyboard ? "checked" : ""} />
                    ${t(lang, "permMouseKbd")}
                  </label>
                  <label class="perm-item">
                    <input type="checkbox" id="perm-clipboard" ${host.permissions.clipboard ? "checked" : ""} />
                    ${t(lang, "permClipboard")}
                  </label>
                  <label class="perm-item">
                    <input type="checkbox" id="perm-file" ${host.permissions.fileTransfer ? "checked" : ""} />
                    ${t(lang, "permFile")}
                  </label>
                </div>
                <div class="btn-row">
                  <button type="button" class="btn-accept" id="btn-accept-incoming" data-testid="btn-accept-incoming">
                    ${t(lang, "btnAccept")}
                  </button>
                  <button type="button" class="btn-secondary" id="btn-reject-incoming" data-testid="btn-reject-incoming">
                    ${t(lang, "btnDismiss")}
                  </button>
                </div>
              `
              : `<p class="muted">${t(lang, "incomingIdle")}</p>`
          }
        </div>

        <div class="card">
          <div class="card-title">
            <span>${t(lang, "activeHostTitle")}</span>
            <span class="os-tag">${activeCaller ? "CONNECTED" : "NONE"}</span>
          </div>
          ${
            activeCaller
              ? `
                <p><strong>${activeCaller.callerName}</strong> (${activeCaller.callerId})</p>
                <button type="button" class="btn-primary" id="btn-host-end-session">${t(lang, "btnEndControl")}</button>
              `
              : `<p class="muted">${t(lang, "activeHostNone")}</p>`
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
