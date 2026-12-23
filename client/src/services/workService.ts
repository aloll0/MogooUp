import { api } from "./api";

export type WorkLiveState =
  | "not_started"
  | "active"
  | "idle"
  | "break"
  | "disconnected"
  | "ended"
  | "completed";

export interface WorkDay {
  date: string;
  status: "working" | "break" | "ended" | "completed";
  isWeekend: boolean;
  targetSeconds: number;
  strictIdle: boolean;
  activeSeconds: number;
  idleSeconds: number;
  breakSeconds: number;
  offlineSeconds: number;
  disconnects: number;
  startedAt: string;
  endedAt: string | null;
  lastBeatAt: string;
}

export interface MyWorkState {
  enabled: boolean;
  today: string;
  isWeekend: boolean;
  rules: { heartbeatSeconds: number; idleMinutes: number; strictIdle: boolean; targetSeconds: number };
  state: WorkLiveState;
  day: WorkDay | null;
}

export interface WorkMemberRule {
  userId: string;
  targetHours?: number;
  strictIdle?: boolean;
}

export interface WorkSettings {
  enabled: boolean;
  targetHours: number;
  strictIdle: boolean;
  idleMinutes: number;
  weekendDays: number[];
  timezone: string;
  members: WorkMemberRule[];
}

export interface WorkPerson {
  userId: string;
  name: string;
  email: string;
  avatarUrl: string;
  jobTitle: string;
  role: string;
  state: WorkLiveState;
  targetSeconds: number;
  day: WorkDay | null;
}

export interface WorkLive {
  today: string;
  isWeekend: boolean;
  disconnectedAfterSeconds: number;
  settings: WorkSettings;
  people: WorkPerson[];
}

export interface WorkSummary {
  from: string;
  to: string;
  days: (WorkDay & { userId: string })[];
}

const base = (workspaceId: string) => `/work/${workspaceId}`;
const data = <T>(p: Promise<{ data: { data: T } }>) => p.then((r) => r.data.data);

export const workService = {
  me: (ws: string) => data<MyWorkState>(api.get(`${base(ws)}/me`)),
  start: (ws: string) => data<MyWorkState>(api.post(`${base(ws)}/start`)),
  heartbeat: (ws: string, active: boolean) => data<MyWorkState>(api.post(`${base(ws)}/heartbeat`, { active })),
  setBreak: (ws: string, on: boolean, active: boolean) => data<MyWorkState>(api.post(`${base(ws)}/break`, { on, active })),
  end: (ws: string, active: boolean) => data<MyWorkState>(api.post(`${base(ws)}/end`, { active })),
  live: (ws: string) => data<WorkLive>(api.get(`${base(ws)}/live`)),
  summary: (ws: string, from: string, to: string) => data<WorkSummary>(api.get(`${base(ws)}/summary`, { params: { from, to } })),
  updateSettings: (ws: string, settings: Partial<WorkSettings>) => data<WorkSettings>(api.put(`${base(ws)}/settings`, settings)),
};

export const formatDuration = (seconds: number, isAr: boolean) => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (isAr) return h ? (m ? `${h}س ${m}د` : `${h}س`) : `${m}د`;
  return h ? (m ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
};
