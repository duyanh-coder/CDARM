export type OsType = "windows" | "macos";
export type ViewMode = "client" | "host" | "session";
export type QualityPreset = "auto" | "smooth" | "sharp";

export interface PeerDevice {
  id: string;
  name: string;
  os: OsType;
  online: boolean;
  isLan: boolean;
  lastSeen: string;
}

export interface HostState {
  id: string;
  pin: string;
  localIp?: string;
  relayAddr?: string;
  relayConnected?: boolean;
  agentRunning: boolean;
  unattendedEnabled: boolean;
  unattendedPasswordSet: boolean;
  autoAccept: boolean;
  autoStart: boolean;
  permissions: {
    mouseKeyboard: boolean;
    clipboard: boolean;
    fileTransfer: boolean;
  };
}

export interface IncomingRequest {
  requestId?: string;
  callerId: string;
  callerName: string;
  callerOs: OsType;
  requestedAt: string;
}

export interface SavedAccount {
  id: string;
  alias: string;
  address: string;
  savedSecret: string;
  os: OsType;
}

export interface ActiveSession {
  targetId: string;
  targetName: string;
  targetOs: OsType;
  quality: QualityPreset;
  displayIndex: number;
  clipboardSync: boolean;
  interactiveInput: boolean;
  fps: number;
  latencyMs: number;
  startedAt: number;
}
