import { getSavedLang, Lang, setSavedLang, t } from "./i18n";
import {
  ActiveSession,
  HostState,
  IncomingRequest,
  OsType,
  PeerDevice,
  QualityPreset,
  SavedAccount,
} from "./types";
import {
  connectRemotePeer,
  disconnectRemotePeer,
  discoverLanPeers,
  fetchDisplays,
  fetchHostInfo,
  isTauriRuntime,
  onClipboardUpdate,
  onFileReceived,
  onIncomingRequest,
  onVideoFrame,
  requestRefreshPin,
  respondIncomingRequest,
  sendClipboardText,
  sendRemoteFile,
  sendRemoteInput,
  startCaptureStream,
  stopCaptureStream,
  updateAgentRunning,
  updateAutoAccept,
  updateCaptureStream,
  updateHostPermissions,
  updateRelayAddr,
  updateUnattendedAccess,
} from "./api/tauriBridge";
import { renderHostAgentView } from "./views/hostAgentView";
import { renderSessionView } from "./views/sessionView";

function generatePin(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

const state = {
  activeTab: (new URLSearchParams(window.location.search).get("mode") === "host"
    ? "host"
    : "client") as string,
  host: {
    id: "482 910 357",
    pin: generatePin(),
    agentRunning: true,
    unattendedEnabled: false,
    unattendedPasswordSet: false,
    autoAccept: false,
    autoStart: true,
    permissions: {
      mouseKeyboard: true,
      clipboard: true,
      fileTransfer: true,
    },
  } as HostState,
  incomingRequest: null as IncomingRequest | null,
  activeHostCaller: null as IncomingRequest | null,
  peers: (() => {
    try {
      const raw = localStorage.getItem("cdarm_recent_peers");
      if (raw) return JSON.parse(raw) as PeerDevice[];
    } catch {
      // ignore
    }
    return (isTauriRuntime()
      ? []
      : [
          {
            id: "719 204 881",
            name: "MacBook Pro - Design",
            os: "macos",
            online: true,
            isLan: true,
            lastSeen: "2 mins ago",
          },
          {
            id: "305 662 194",
            name: "Office Workstation Win11",
            os: "windows",
            online: true,
            isLan: false,
            lastSeen: "1 hour ago",
          },
          {
            id: "912 440 508",
            name: "Home Mini PC",
            os: "windows",
            online: false,
            isLan: false,
            lastSeen: "Yesterday",
          },
        ]) as PeerDevice[];
  })(),
  lang: getSavedLang() as Lang,
  savedAccounts: (() => {
    try {
      const raw = localStorage.getItem("cdarm_saved_accounts");
      return raw ? (JSON.parse(raw) as SavedAccount[]) : [];
    } catch {
      return [];
    }
  })(),
  displayCount: 1,
  smartKeymap: true,
  sessions: [] as ActiveSession[],
};

const mainContent = document.getElementById("main-content") as HTMLElement;
const sessionTabsContainer = document.getElementById("session-tabs-container") as HTMLElement;
const inputRemoteId = document.getElementById("input-remote-id") as HTMLInputElement;
const inputRemotePin = document.getElementById("input-remote-pin") as HTMLInputElement;
const btnConnect = document.getElementById("btn-connect") as HTMLButtonElement;
const chkRememberConn = document.getElementById("chk-remember-conn") as HTMLInputElement | null;
const langSelect = document.getElementById("lang-select") as HTMLSelectElement | null;
const connectFeedback = document.getElementById("connect-feedback") as HTMLElement;
const settingsModal = document.getElementById("settings-modal") as HTMLElement;

function applyStaticTranslations(): void {
  const l = state.lang;
  const setTxt = (id: string, text: string) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };
  setTxt("tab-client-btn", t(l, "tabRemoteDesk"));
  setTxt("tab-host-btn", t(l, "tabSettingHost"));
  setTxt("btn-settings", t(l, "btnOptions"));
  setTxt("lbl-remember-conn", t(l, "saveAddressPin"));
  setTxt("settings-title", t(l, "settingsTitle"));
  setTxt("lbl-setting-lang", t(l, "settingLang"));
  setTxt("lbl-setting-relay", t(l, "settingRelay"));
  setTxt("lbl-setting-relay-desc", t(l, "settingRelayDesc"));
  setTxt("lbl-setting-port", t(l, "settingPort"));
  setTxt("lbl-setting-port-desc", t(l, "settingPortDesc"));
  setTxt("lbl-setting-keymap", t(l, "settingKeymap"));
  setTxt("lbl-setting-keymap-desc", t(l, "settingKeymapDesc"));
  setTxt("lbl-setting-quality", t(l, "settingQuality"));
  setTxt("lbl-setting-quality-desc", t(l, "settingQualityDesc"));
  setTxt("btn-save-settings", t(l, "btnSave"));
  if (!btnConnect.disabled) btnConnect.textContent = t(l, "btnConnect");
  inputRemoteId.placeholder = t(l, "placeholderRemoteId");
  inputRemotePin.placeholder = t(l, "placeholderRemotePin");
  if (langSelect) langSelect.value = l;
}

function saveRecentPeer(id: string, name: string, os: OsType): void {
  const entry: PeerDevice = {
    id,
    name,
    os,
    online: true,
    isLan: isIpOrHostAddr(id),
    lastSeen: new Date().toLocaleTimeString(),
  };
  state.peers = [entry, ...state.peers.filter((p) => p.id !== id)].slice(0, 12);
  localStorage.setItem("cdarm_recent_peers", JSON.stringify(state.peers));
}

function setFeedback(msg: string, isInfo = false): void {
  connectFeedback.textContent = msg;
  connectFeedback.className = isInfo ? "connect-feedback info" : "connect-feedback";
}

function updateTopTabs(): void {
  document.querySelectorAll<HTMLButtonElement>(".mode-tabs > .tab-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === state.activeTab);
  });

  sessionTabsContainer.innerHTML = state.sessions
    .map(
      (s) => `
      <button
        type="button"
        class="tab-btn ${state.activeTab === `session:${s.targetId}` ? "active" : ""}"
        data-session-tab="${s.targetId}"
      >
        🖥 ${s.targetName}
      </button>
    `
    )
    .join("");

  sessionTabsContainer.querySelectorAll<HTMLButtonElement>("[data-session-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.activeTab = `session:${btn.dataset.sessionTab}`;
      render();
    });
  });
}

function renderClientView(): void {
  mainContent.innerHTML = `
    <div class="desk-layout">
      <!-- This Desk Card (giống AnyDesk) -->
      <aside class="card">
        <div class="card-title">
          <span>${t(state.lang, "thisDesk")}</span>
          <span
            class="agent-badge ${state.host.agentRunning ? "" : "stopped"}"
            data-testid="host-agent-status"
          >
            ${state.host.agentRunning ? "Running" : "Stopped"}
          </span>
        </div>
        <p class="muted">${t(state.lang, "yourIdDesc")}</p>
        <div class="this-desk-id" data-testid="host-id-value">${state.host.id}</div>
        ${
          state.host.localIp
            ? `<p class="muted" style="margin: -6px 0 6px 0;">
                 ${t(state.lang, "lanIpLabel")} <strong style="font-family: var(--font-mono); color: var(--text-main);" data-testid="host-lan-ip">${state.host.localIp}</strong>
               </p>`
            : ""
        }
        ${
          state.host.relayAddr
            ? `<p class="muted" style="margin: 0 0 10px 0;">
                 Relay: <strong style="color: ${state.host.relayConnected ? "var(--success)" : "var(--warning)"};">
                   ${state.host.relayConnected ? "Connected" : "Connecting / Offline"} (${state.host.relayAddr})
                 </strong>
               </p>`
            : ""
        }

        <div class="pin-box">
          <div>
            <span class="muted">${t(state.lang, "oneTimePin")}</span><br />
            <span class="pin-value" data-testid="host-pin-value">${state.host.pin}</span>
          </div>
          <button type="button" class="btn-secondary" id="btn-refresh-pin" data-testid="btn-refresh-pin">
            ${t(state.lang, "btnRefreshPin")}
          </button>
        </div>

        <div class="btn-row">
          <button type="button" class="btn-secondary" id="btn-copy-id">${t(state.lang, "btnCopyId")}</button>
          <button type="button" class="btn-secondary" id="btn-open-host-tab">${t(state.lang, "btnOpenSetting")}</button>
        </div>
      </aside>

      <!-- Recent, Saved Accounts & LAN Devices -->
      <section class="card">
        <div class="card-title">
          <span>${t(state.lang, "savedAccounts")}</span>
          <button type="button" class="btn-secondary" id="btn-toggle-save-form" style="padding: 4px 8px; font-size: 11.5px;">
            ${t(state.lang, "btnAddAccount")}
          </button>
        </div>

        <div id="saved-account-form" class="saved-account-form hidden">
          <input type="text" id="acc-alias" placeholder="${t(state.lang, "placeholderAlias")}" />
          <input type="text" id="acc-address" placeholder="${t(state.lang, "placeholderAddr")}" />
          <input type="password" id="acc-secret" placeholder="${t(state.lang, "placeholderSecret")}" />
          <select id="acc-os">
            <option value="windows">Windows</option>
            <option value="macos">macOS</option>
          </select>
          <button type="button" class="btn-primary" id="btn-save-account" style="padding: 6px 12px; font-size: 12px;">
            ${t(state.lang, "btnSave")}
          </button>
        </div>

        <div class="peer-grid" style="margin-bottom: 16px;">
          ${
            state.savedAccounts.length > 0
              ? state.savedAccounts
                  .map(
                    (acc) => `
                  <article class="peer-card">
                    <div class="peer-header">
                      <span class="peer-name" title="${acc.alias}">${acc.alias}</span>
                      <span class="os-tag">${acc.os === "macos" ? "macOS" : "Windows"}</span>
                    </div>
                    <div class="peer-id">${acc.address}</div>
                    <div class="peer-actions">
                      <button
                        type="button"
                        class="btn-primary"
                        style="padding: 5px 10px; font-size: 12px;"
                        data-connect-saved="${acc.id}"
                      >
                        ${t(state.lang, "btnOneClickConnect")}
                      </button>
                      <button
                        type="button"
                        class="btn-secondary"
                        style="padding: 5px 8px; font-size: 12px;"
                        data-delete-saved="${acc.id}"
                      >
                        ${t(state.lang, "btnDelete")}
                      </button>
                    </div>
                  </article>
                `
                  )
                  .join("")
              : `<p class="muted">${t(state.lang, "noSavedAccounts")}</p>`
          }
        </div>

        <div class="card-title">
          <span>${t(state.lang, "recentTitle")}</span>
          <div style="display: flex; align-items: center; gap: 8px;">
            <span class="muted">${state.peers.filter((p) => p.online).length} ${t(state.lang, "onlineCount")}</span>
            <button type="button" class="btn-secondary" id="btn-scan-lan" style="padding: 4px 8px; font-size: 11.5px;">
              ${t(state.lang, "btnScanLan")}
            </button>
          </div>
        </div>

        <div class="peer-grid">
          ${
            state.peers.length > 0
              ? state.peers
                  .map(
                    (peer) => `
                  <article class="peer-card">
                    <div class="peer-header">
                      <span class="peer-name" title="${peer.name}">${peer.name}</span>
                      <span class="os-tag">${peer.os === "macos" ? "macOS" : "Windows"}</span>
                    </div>
                    <div class="peer-id">${peer.id}</div>
                    <div class="muted">
                      ${peer.online ? "● Online" : "○ Offline"} ${peer.isLan ? "· LAN" : ""} · ${peer.lastSeen}
                    </div>
                    <div class="peer-actions">
                      <button
                        type="button"
                        class="btn-primary"
                        style="padding: 5px 10px; font-size: 12px;"
                        data-connect-peer="${peer.id}"
                      >
                        ${t(state.lang, "btnConnect")}
                      </button>
                      <button
                        type="button"
                        class="btn-secondary"
                        style="padding: 5px 8px; font-size: 12px;"
                        data-fill-peer="${peer.id}"
                      >
                        ${t(state.lang, "btnFillId")}
                      </button>
                    </div>
                  </article>
                `
                  )
                  .join("")
              : `<p class="muted">${t(state.lang, "noRecentPeers")}</p>`
          }
        </div>
      </section>
    </div>
  `;

  mainContent.querySelector("#btn-refresh-pin")?.addEventListener("click", async () => {
    state.host = await requestRefreshPin(generatePin, state.host);
    render();
  });

  mainContent.querySelector("#btn-copy-id")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(state.host.id.replace(/\s+/g, ""));
      setFeedback("Đã sao chép Your ID vào Clipboard.", true);
    } catch {
      setFeedback(`Your ID: ${state.host.id}`, true);
    }
  });

  mainContent.querySelector("#btn-toggle-save-form")?.addEventListener("click", () => {
    mainContent.querySelector("#saved-account-form")?.classList.toggle("hidden");
  });

  mainContent.querySelector("#btn-save-account")?.addEventListener("click", () => {
    const alias = (mainContent.querySelector("#acc-alias") as HTMLInputElement)?.value.trim();
    const address = (mainContent.querySelector("#acc-address") as HTMLInputElement)?.value.trim();
    const savedSecret = (mainContent.querySelector("#acc-secret") as HTMLInputElement)?.value.trim();
    const os = ((mainContent.querySelector("#acc-os") as HTMLSelectElement)?.value || "windows") as OsType;
    if (!alias || !address) {
      setFeedback("Vui lòng nhập Tên máy và Địa chỉ (IP hoặc Mã 9 số).");
      return;
    }
    const nextAcc: SavedAccount = {
      id: `acc-${Date.now()}`,
      alias,
      address,
      savedSecret,
      os,
    };
    state.savedAccounts = [nextAcc, ...state.savedAccounts];
    localStorage.setItem("cdarm_saved_accounts", JSON.stringify(state.savedAccounts));
    setFeedback(`Đã lưu thiết bị "${alias}".`, true);
    render();
  });

  mainContent.querySelectorAll<HTMLButtonElement>("[data-connect-saved]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const acc = state.savedAccounts.find((a) => a.id === btn.dataset.connectSaved);
      if (acc) {
        inputRemoteId.value = acc.address;
        inputRemotePin.value = acc.savedSecret;
        handleConnect();
      }
    });
  });

  mainContent.querySelectorAll<HTMLButtonElement>("[data-delete-saved]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.savedAccounts = state.savedAccounts.filter((a) => a.id !== btn.dataset.deleteSaved);
      localStorage.setItem("cdarm_saved_accounts", JSON.stringify(state.savedAccounts));
      render();
    });
  });

  mainContent.querySelector("#btn-open-host-tab")?.addEventListener("click", () => {
    state.activeTab = "host";
    render();
  });

  mainContent.querySelector("#btn-scan-lan")?.addEventListener("click", async () => {
    setFeedback("Đang quét thiết bị CDARM trong mạng LAN...", true);
    try {
      const lanPeers = await discoverLanPeers();
      if (lanPeers.length > 0) {
        const mapped = lanPeers.map((p) => ({
          id: p.ip,
          name: `${p.name} (${p.id})`,
          os: (p.os === "macos" ? "macos" : "windows") as "windows" | "macos",
          online: true,
          isLan: true,
          lastSeen: "LAN Live",
        }));
        const existingIds = new Set(mapped.map((m) => m.id));
        state.peers = [...mapped, ...state.peers.filter((p) => !existingIds.has(p.id))];
        setFeedback(`Tìm thấy ${lanPeers.length} máy trong mạng LAN.`, true);
      } else {
        setFeedback("Không tìm thấy máy nào qua UDP broadcast. Hãy nhập trực tiếp LAN IP của PC.", true);
      }
      render();
    } catch {
      setFeedback("Không thể quét LAN trên thiết bị này. Hãy nhập trực tiếp LAN IP của PC.", true);
    }
  });

  mainContent.querySelectorAll<HTMLButtonElement>("[data-fill-peer]").forEach((btn) => {
    btn.addEventListener("click", () => {
      inputRemoteId.value = btn.dataset.fillPeer ?? "";
      inputRemoteId.focus();
    });
  });

  mainContent.querySelectorAll<HTMLButtonElement>("[data-connect-peer]").forEach((btn) => {
    btn.addEventListener("click", () => {
      inputRemoteId.value = btn.dataset.connectPeer ?? "";
      handleConnect();
    });
  });
}

function openSession(
  targetId: string,
  targetName: string,
  targetOs: "windows" | "macos",
  isNetworkSession = false
): void {
  const isLoopback = targetId.replace(/\s+/g, "") === "127.0.0.1";
  const existing = state.sessions.find((s) => s.targetId === targetId);
  if (!existing) {
    state.sessions.push({
      targetId,
      targetName,
      targetOs,
      quality: "auto",
      displayIndex: 1,
      clipboardSync: true,
      interactiveInput: isNetworkSession || !isLoopback,
      fps: 60,
      latencyMs: 18,
      startedAt: Date.now(),
    });
  }
  saveRecentPeer(targetId, targetName, targetOs);
  state.activeTab = `session:${targetId}`;
  document.title = `CDARM - Remote Session [${targetId}]`;
  render();

  if (!isNetworkSession) {
    fetchDisplays()
      .then((displays) => {
        state.displayCount = Math.max(1, displays.length);
        return startCaptureStream(0, "auto");
      })
      .catch(() => {
        // Bỏ qua nếu chạy ở chế độ browser prototype
      });
  }
}

function isIpOrHostAddr(val: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}(:\d+)?$/.test(val) || val.includes(":");
}

function saveLastConnectionCredentials(): void {
  if (chkRememberConn?.checked) {
    localStorage.setItem("cdarm_last_address", inputRemoteId.value.trim());
    localStorage.setItem("cdarm_last_pin", inputRemotePin.value.trim());
    localStorage.setItem("cdarm_remember_conn", "1");
  } else {
    localStorage.removeItem("cdarm_last_address");
    localStorage.removeItem("cdarm_last_pin");
    localStorage.setItem("cdarm_remember_conn", "0");
  }
}

async function handleConnect(): Promise<void> {
  const rawId = inputRemoteId.value.trim();
  const normalizedId = rawId.replace(/\s+/g, "");

  if (!normalizedId || normalizedId.length < 6) {
    setFeedback("Please enter a valid Remote ID");
    return;
  }

  if (normalizedId === "000000000") {
    btnConnect.disabled = true;
    btnConnect.textContent = "Connecting...";
    setFeedback("Connecting to 000000000...", true);
    setTimeout(() => {
      btnConnect.disabled = false;
      btnConnect.textContent = "Connect";
      setFeedback("Peer not found or offline");
    }, 600);
    return;
  }

  const matchedPeer = state.peers.find((p) => p.id.replace(/\s+/g, "") === normalizedId);
  if (matchedPeer && !matchedPeer.online) {
    setFeedback("Peer not found or offline");
    return;
  }

  const isLoopback = normalizedId === "127.0.0.1" || normalizedId === state.host.id.replace(/\s+/g, "");
  if (isLoopback && inputRemotePin.value && inputRemotePin.value !== state.host.pin) {
    setFeedback("Invalid PIN / Password");
    return;
  }

  if (isTauriRuntime() && normalizedId !== "127.0.0.1") {
    const isIp = isIpOrHostAddr(normalizedId);
    const hasRelay = Boolean(state.host.relayAddr && state.host.relayAddr.trim().length > 0);
    if (!isIp && !hasRelay) {
      setFeedback("Nhập LAN IP (VD: 192.168.1.15) hoặc cấu hình Relay Server trong Settings để dùng mã 9 số qua Internet.");
      return;
    }
    btnConnect.disabled = true;
    btnConnect.textContent = "Connecting...";
    setFeedback(
      isIp ? `Connecting E2EE to ${normalizedId}...` : `Connecting via Relay to ${rawId}...`,
      true
    );
    try {
      await connectRemotePeer(normalizedId, inputRemotePin.value.trim(), !isIp);
      saveLastConnectionCredentials();
      setFeedback("");
      openSession(rawId, isIp ? `LAN Peer (${rawId})` : `Remote PC (${rawId})`, "windows", true);
    } catch (err) {
      setFeedback(String(err));
    } finally {
      btnConnect.disabled = false;
      btnConnect.textContent = "Connect";
    }
    return;
  }

  saveLastConnectionCredentials();
  setFeedback("");
  openSession(
    matchedPeer ? matchedPeer.id : rawId,
    matchedPeer ? matchedPeer.name : isLoopback ? "Local Loopback" : `Remote PC (${rawId})`,
    matchedPeer ? matchedPeer.os : "windows",
    false
  );
}

function render(): void {
  updateTopTabs();

  if (state.activeTab === "client") {
    document.title = "CDARM";
    renderClientView();
    return;
  }

  if (state.activeTab === "host") {
    document.title = "CDARM - Host Agent";
    renderHostAgentView(
      mainContent,
      state.host,
      state.incomingRequest,
      state.activeHostCaller,
      state.lang,
      {
        onToggleAgent: async () => {
          state.host = await updateAgentRunning(!state.host.agentRunning, state.host);
          render();
        },
        onRefreshPin: async () => {
          state.host = await requestRefreshPin(generatePin, state.host);
          render();
        },
        onToggleUnattended: async (enabled) => {
          state.host = await updateUnattendedAccess(enabled, undefined, state.host);
          render();
        },
        onToggleAutoAccept: async (enabled) => {
          state.host = await updateAutoAccept(enabled, state.host);
          render();
        },
        onSaveUnattendedPass: async (password) => {
          state.host = await updateUnattendedAccess(state.host.unattendedEnabled, password, state.host);
          render();
        },
        onToggleAutoStart: (enabled) => {
          state.host.autoStart = enabled;
        },
        onSimulateIncoming: () => {
          state.incomingRequest = {
            callerId: "719 204 881",
            callerName: "MacBook Pro - Design",
            callerOs: "macos",
            requestedAt: new Date().toLocaleTimeString(),
          };
          render();
        },
        onAcceptIncoming: async () => {
          if (state.incomingRequest?.requestId) {
            await respondIncomingRequest(state.incomingRequest.requestId, true).catch(() => {});
          }
          state.activeHostCaller = state.incomingRequest;
          state.incomingRequest = null;
          render();
        },
        onRejectIncoming: async () => {
          if (state.incomingRequest?.requestId) {
            await respondIncomingRequest(state.incomingRequest.requestId, false).catch(() => {});
          }
          state.incomingRequest = null;
          state.activeHostCaller = null;
          render();
        },
        onPermissionChange: async (key, value) => {
          const nextPerms = { ...state.host.permissions, [key]: value };
          state.host = await updateHostPermissions(nextPerms, state.host);
        },
      }
    );
    return;
  }

  if (state.activeTab.startsWith("session:")) {
    const targetId = state.activeTab.replace("session:", "");
    const session = state.sessions.find((s) => s.targetId === targetId);
    if (!session) {
      state.activeTab = "client";
      render();
      return;
    }

    renderSessionView(mainContent, session, state.displayCount, state.smartKeymap, state.lang, {
      onDisconnect: (id) => {
        stopCaptureStream().catch(() => {});
        disconnectRemotePeer().catch(() => {});
        state.sessions = state.sessions.filter((s) => s.targetId !== id);
        state.activeTab = "client";
        render();
      },
      onChangeQuality: (id, quality: QualityPreset) => {
        const s = state.sessions.find((item) => item.targetId === id);
        if (s) {
          s.quality = quality;
          updateCaptureStream(Math.max(0, s.displayIndex - 1), quality).catch(() => {});
        }
      },
      onSwitchDisplay: (id) => {
        const s = state.sessions.find((item) => item.targetId === id);
        if (s) {
          s.displayIndex = (s.displayIndex % Math.max(1, state.displayCount)) + 1;
          updateCaptureStream(s.displayIndex - 1, s.quality).catch(() => {});
          render();
        }
      },
      onToggleClipboard: (id) => {
        const s = state.sessions.find((item) => item.targetId === id);
        if (s) {
          s.clipboardSync = !s.clipboardSync;
          render();
        }
      },
      onToggleInput: (id) => {
        const s = state.sessions.find((item) => item.targetId === id);
        if (s) {
          s.interactiveInput = !s.interactiveInput;
          render();
        }
      },
      onSendFile: (_id, file) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || "");
          const base64 = result.includes(",") ? result.split(",")[1] : result;
          sendRemoteFile(file.name, file.size, base64).catch(() => {});
        };
        reader.readAsDataURL(file);
      },
      onSyncClipboard: async () => {
        try {
          const text = await navigator.clipboard.readText();
          if (text) {
            await sendClipboardText(text);
          }
        } catch {
          // Bỏ qua nếu trình duyệt chặn đọc clipboard
        }
      },
      onRemoteInput: (_id, event) => {
        sendRemoteInput(event).catch(() => {});
      },
    });
  }
}

// Event listeners chính
document.querySelectorAll<HTMLButtonElement>(".mode-tabs > .tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.activeTab = btn.dataset.tab ?? "client";
    render();
  });
});

btnConnect.addEventListener("click", handleConnect);
inputRemoteId.addEventListener("keydown", (e) => {
  if (e.key === "Enter") handleConnect();
});
inputRemotePin.addEventListener("keydown", (e) => {
  if (e.key === "Enter") handleConnect();
});

document.getElementById("btn-settings")?.addEventListener("click", () => {
  const relayEl = document.getElementById("setting-relay-addr") as HTMLInputElement | null;
  if (relayEl) {
    relayEl.value = state.host.relayAddr || localStorage.getItem("cdarm_relay_addr") || "";
  }
  const settingLangEl = document.getElementById("setting-lang") as HTMLSelectElement | null;
  if (settingLangEl) {
    settingLangEl.value = state.lang;
  }
  settingsModal.classList.remove("hidden");
});
document.getElementById("btn-close-settings")?.addEventListener("click", () => {
  settingsModal.classList.add("hidden");
});
document.getElementById("btn-save-settings")?.addEventListener("click", async () => {
  const settingLangEl = document.getElementById("setting-lang") as HTMLSelectElement | null;
  if (settingLangEl) {
    state.lang = (settingLangEl.value === "en" ? "en" : "vi") as Lang;
    setSavedLang(state.lang);
    applyStaticTranslations();
  }
  const keymapEl = document.getElementById("setting-keymap") as HTMLInputElement | null;
  if (keymapEl) state.smartKeymap = keymapEl.checked;
  const relayEl = document.getElementById("setting-relay-addr") as HTMLInputElement | null;
  if (relayEl) {
    const val = relayEl.value.trim();
    localStorage.setItem("cdarm_relay_addr", val);
    state.host = await updateRelayAddr(val, state.host).catch(() => ({ ...state.host, relayAddr: val }));
    setTimeout(() => {
      fetchHostInfo(state.host)
        .then((h) => {
          state.host = h;
          render();
        })
        .catch(() => {});
    }, 1800);
  }
  settingsModal.classList.add("hidden");
  setFeedback(t(state.lang, "msgConfigSaved"), true);
  render();
});

langSelect?.addEventListener("change", () => {
  state.lang = (langSelect.value === "en" ? "en" : "vi") as Lang;
  setSavedLang(state.lang);
  applyStaticTranslations();
  render();
});

applyStaticTranslations();

render();
onVideoFrame((frame) => {
  const img = document.getElementById("remote-stream-img") as HTMLImageElement | null;
  const simBox = document.getElementById("simulated-screen-box");
  const metrics = document.getElementById("session-metrics");
  if (img) {
    img.src = frame.data_url;
    img.classList.remove("hidden");
  }
  if (simBox) {
    simBox.classList.add("hidden");
  }
  if (metrics) {
    metrics.textContent = `Display ${frame.display_index + 1}/${state.displayCount} · ${frame.width}x${frame.height} · ${frame.fps} FPS`;
  }
}).catch(() => {});
onIncomingRequest((req) => {
  state.incomingRequest = {
    requestId: req.request_id,
    callerId: req.caller_id,
    callerName: req.caller_name,
    callerOs: req.caller_os === "macos" ? "macos" : "windows",
    requestedAt: new Date().toLocaleTimeString(),
  };
  state.activeTab = "host";
  render();
}).catch(() => {});
onClipboardUpdate((text) => {
  navigator.clipboard.writeText(text).catch(() => {});
}).catch(() => {});
onFileReceived((info) => {
  setFeedback(`Đã nhận file: ${info.file_name} -> ${info.saved_path}`, true);
}).catch(() => {});
if (localStorage.getItem("cdarm_remember_conn") !== "0") {
  const lastAddr = localStorage.getItem("cdarm_last_address");
  const lastPin = localStorage.getItem("cdarm_last_pin");
  if (lastAddr) inputRemoteId.value = lastAddr;
  if (lastPin) inputRemotePin.value = lastPin;
} else if (chkRememberConn) {
  chkRememberConn.checked = false;
}
fetchHostInfo(state.host)
  .then(async (host) => {
    state.host = host;
    const savedRelay = localStorage.getItem("cdarm_relay_addr");
    if (savedRelay && savedRelay.trim()) {
      state.host = await updateRelayAddr(savedRelay.trim(), state.host).catch(() => state.host);
    }
    render();
    return discoverLanPeers();
  })
  .then((lanPeers) => {
    if (lanPeers.length > 0) {
      const mapped = lanPeers.map((p) => ({
        id: p.ip,
        name: `${p.name} (${p.id})`,
        os: (p.os === "macos" ? "macos" : "windows") as "windows" | "macos",
        online: true,
        isLan: true,
        lastSeen: "LAN Live",
      }));
      state.peers = [...mapped, ...state.peers];
      render();
    }
  })
  .catch(() => {
    // Fallback sang local state khi chạy không có Tauri
  });
