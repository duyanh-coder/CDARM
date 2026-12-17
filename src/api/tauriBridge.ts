import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen, UnlistenFn } from "@tauri-apps/api/event";
import { HostState, QualityPreset } from "../types";

export interface DisplayInfo {
  index: number;
  name: string;
  width: number;
  height: number;
  is_primary: boolean;
}

export interface VideoFramePayload {
  display_index: number;
  width: number;
  height: number;
  fps: number;
  data_url: string;
}

interface HostInfoDto {
  id: string;
  pin: string;
  local_ip?: string;
  relay_addr?: string;
  relay_connected?: boolean;
  os: string;
  agent_running: boolean;
  unattended_enabled: boolean;
  unattended_password_set: boolean;
  auto_accept: boolean;
  auto_start: boolean;
  permissions: {
    mouse_keyboard: boolean;
    clipboard: boolean;
    file_transfer: boolean;
  };
}

export function isTauriRuntime(): boolean {
  try {
    return isTauri();
  } catch {
    return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
  }
}

function mapDtoToHostState(dto: HostInfoDto): HostState {
  return {
    id: dto.id,
    pin: dto.pin,
    localIp: dto.local_ip,
    relayAddr: dto.relay_addr,
    relayConnected: dto.relay_connected,
    agentRunning: dto.agent_running,
    unattendedEnabled: dto.unattended_enabled,
    unattendedPasswordSet: dto.unattended_password_set,
    autoAccept: dto.auto_accept,
    autoStart: dto.auto_start,
    permissions: {
      mouseKeyboard: dto.permissions.mouse_keyboard,
      clipboard: dto.permissions.clipboard,
      fileTransfer: dto.permissions.file_transfer,
    },
  };
}

export async function fetchHostInfo(fallback: HostState): Promise<HostState> {
  if (!isTauriRuntime()) return fallback;
  const dto = await invoke<HostInfoDto>("get_host_info");
  return mapDtoToHostState(dto);
}

export async function requestRefreshPin(fallbackGen: () => string, current: HostState): Promise<HostState> {
  if (!isTauriRuntime()) {
    return { ...current, pin: fallbackGen() };
  }
  const dto = await invoke<HostInfoDto>("refresh_pin");
  return mapDtoToHostState(dto);
}

export async function updateAgentRunning(running: boolean, current: HostState): Promise<HostState> {
  if (!isTauriRuntime()) {
    return { ...current, agentRunning: running };
  }
  const dto = await invoke<HostInfoDto>("set_agent_running", { running });
  return mapDtoToHostState(dto);
}

export async function updateUnattendedAccess(
  enabled: boolean,
  password: string | undefined,
  current: HostState
): Promise<HostState> {
  if (!isTauriRuntime()) {
    return {
      ...current,
      unattendedEnabled: enabled,
      unattendedPasswordSet: current.unattendedPasswordSet || Boolean(password),
    };
  }
  const dto = await invoke<HostInfoDto>("set_unattended_access", {
    enabled,
    password: password ?? null,
  });
  return mapDtoToHostState(dto);
}

export async function updateAutoAccept(enabled: boolean, current: HostState): Promise<HostState> {
  if (!isTauriRuntime()) {
    return { ...current, autoAccept: enabled };
  }
  const dto = await invoke<HostInfoDto>("set_auto_accept", { enabled });
  return mapDtoToHostState(dto);
}

export async function updateHostPermissions(
  permissions: HostState["permissions"],
  current: HostState
): Promise<HostState> {
  if (!isTauriRuntime()) {
    return { ...current, permissions };
  }
  const dto = await invoke<HostInfoDto>("set_host_permissions", {
    permissions: {
      mouse_keyboard: permissions.mouseKeyboard,
      clipboard: permissions.clipboard,
      file_transfer: permissions.fileTransfer,
    },
  });
  return mapDtoToHostState(dto);
}

export async function fetchDisplays(): Promise<DisplayInfo[]> {
  if (!isTauriRuntime()) {
    return [
      { index: 0, name: "Primary Display", width: 1920, height: 1080, is_primary: true },
      { index: 1, name: "Secondary Display", width: 1920, height: 1080, is_primary: false },
    ];
  }
  return invoke<DisplayInfo[]>("list_displays");
}

export async function startCaptureStream(displayIndex: number, quality: QualityPreset): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("start_capture_stream", { displayIndex, quality });
}

export async function updateCaptureStream(displayIndex: number, quality: QualityPreset): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("update_capture_stream", { displayIndex, quality });
}

export async function stopCaptureStream(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("stop_capture_stream");
}

export type RemoteInputPayload =
  | { kind: "mouse_move"; norm_x: number; norm_y: number; display_index: number }
  | { kind: "mouse_button"; button: "left" | "right" | "middle"; pressed: boolean }
  | { kind: "mouse_wheel"; delta_x: number; delta_y: number }
  | {
      kind: "key_action";
      key: string;
      pressed: boolean;
      ctrl: boolean;
      alt: boolean;
      shift: boolean;
      meta: boolean;
      smart_keymap: boolean;
      source_os: "windows" | "macos";
    }
  | {
      kind: "text_input";
      text: string;
    };

export async function sendRemoteInput(event: RemoteInputPayload): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("send_remote_input", { event });
}

export interface LanPeerInfo {
  id: string;
  name: string;
  os: string;
  ip: string;
  port: number;
}

export interface IncomingRequestPayload {
  request_id: string;
  caller_id: string;
  caller_name: string;
  caller_os: string;
}

export async function discoverLanPeers(): Promise<LanPeerInfo[]> {
  if (!isTauriRuntime()) return [];
  return invoke<LanPeerInfo[]>("discover_lan_peers");
}

export async function updateRelayAddr(relayAddr: string, current: HostState): Promise<HostState> {
  if (!isTauriRuntime()) {
    return { ...current, relayAddr };
  }
  const dto = await invoke<HostInfoDto>("set_relay_addr", { relayAddr });
  return mapDtoToHostState(dto);
}

export async function connectRemotePeer(
  targetAddr: string,
  secret: string,
  useRelay = false
): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("connect_remote_peer", { targetAddr, secret, useRelay });
}

export async function disconnectRemotePeer(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("disconnect_remote_peer");
}

export async function respondIncomingRequest(requestId: string, accepted: boolean): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("respond_incoming_request", { requestId, accepted });
}

export async function onIncomingRequest(
  handler: (req: IncomingRequestPayload) => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return listen<IncomingRequestPayload>("cdarm://incoming-request", (event) => {
    handler(event.payload);
  });
}

export interface FileReceivedEvent {
  file_name: string;
  saved_path: string;
  size: number;
}

export async function sendClipboardText(text: string): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("send_clipboard_text", { text });
}

export async function sendRemoteFile(
  fileName: string,
  size: number,
  dataBase64: string
): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke("send_remote_file", { fileName, size, dataBase64 });
}

export async function onClipboardUpdate(
  handler: (text: string) => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<string>("cdarm://clipboard-update", (event) => handler(event.payload));
}

export async function onFileReceived(
  handler: (info: FileReceivedEvent) => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<FileReceivedEvent>("cdarm://file-received", (event) => handler(event.payload));
}

export async function onVideoFrame(
  handler: (frame: VideoFramePayload) => void
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return listen<VideoFramePayload>("cdarm://video-frame", (event) => {
    handler(event.payload);
  });
}
