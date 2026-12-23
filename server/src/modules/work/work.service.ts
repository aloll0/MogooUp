import mongoose from "mongoose";
import { WorkDayModel, WorkSettingsModel, IWorkDay, IWorkSettings } from "./work.model";
import { applyBeat, dayKey, liveStateOf, weekdayOf, DISCONNECTED_AFTER_SECONDS, LiveState } from "./work.rules";
import { workspaceRepository } from "../workspace/workspace.repository";
import { canManageWorkspace } from "../../utils/permissions";
import { BadRequestError, ForbiddenError } from "../../utils/errors";

const oid = (id: string) => new mongoose.Types.ObjectId(id);
const HEARTBEAT_SECONDS = 30;

type SettingsShape = Pick<
  IWorkSettings,
  "enabled" | "targetHours" | "strictIdle" | "idleMinutes" | "weekendDays" | "timezone" | "members"
>;

const DEFAULTS: SettingsShape = {
  enabled: false,
  targetHours: 8,
  strictIdle: false,
  idleMinutes: 5,
  weekendDays: [5, 6],
  timezone: "Africa/Cairo",
  members: [],
};

async function loadSettings(workspaceId: string): Promise<SettingsShape> {
  const doc = await WorkSettingsModel.findOne({ workspaceId: oid(workspaceId) }).lean().exec();
  return doc ? { ...DEFAULTS, ...doc } : { ...DEFAULTS };
}

function ruleFor(settings: SettingsShape, userId: string) {
  const own = settings.members.find((m) => String(m.userId) === userId);
  return {
    targetSeconds: Math.round((own?.targetHours ?? settings.targetHours) * 3600),
    strictIdle: own?.strictIdle ?? settings.strictIdle,
  };
}

async function requireMember(workspaceId: string, userId: string) {
  if (!mongoose.isValidObjectId(workspaceId)) throw new BadRequestError("Invalid workspace");
  const membership = await workspaceRepository.findMembership(workspaceId, userId);
  if (!membership || membership.status !== "active") throw new ForbiddenError("You are not a member of this workspace");
}

async function requireRole(workspaceId: string, userId: string, roles: string[]) {
  if (!mongoose.isValidObjectId(workspaceId)) throw new BadRequestError("Invalid workspace");
  if (!(await canManageWorkspace(workspaceId, userId, roles))) {
    throw new ForbiddenError("Only managers can see the team's working time");
  }
}

function serializeDay(day: IWorkDay | null) {
  if (!day) return null;
  return {
    date: day.date,
    status: day.status,
    isWeekend: day.isWeekend,
    targetSeconds: day.targetSeconds,
    strictIdle: day.strictIdle,
    activeSeconds: day.activeSeconds,
    idleSeconds: day.idleSeconds,
    breakSeconds: day.breakSeconds,
    offlineSeconds: day.offlineSeconds,
    disconnects: day.disconnects,
    startedAt: day.startedAt,
    endedAt: day.endedAt ?? null,
    lastBeatAt: day.lastBeatAt,
  };
}

/** The open shift (working or on break), if any. */
function findOpenDay(workspaceId: string, userId: string) {
  return WorkDayModel.findOne({
    workspaceId: oid(workspaceId),
    userId: oid(userId),
    status: { $in: ["working", "break"] },
  })
    .sort({ date: -1 })
    .exec();
}

/**
 * Adds the time since the last heartbeat to the right bucket. The update only applies if no
 * other tab moved `lastBeatAt` in the meantime, so two tabs never count the same seconds.
 */
async function recordBeat(day: IWorkDay, reportedActive: boolean, now: Date): Promise<IWorkDay> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = applyBeat({
      now,
      lastBeatAt: day.lastBeatAt,
      lastActiveAt: day.lastActiveAt,
      reportedActive,
      onBreak: day.status === "break",
      strictIdle: day.strictIdle,
    });
    const inc: Record<string, number> = { [`${result.bucket}Seconds`]: result.seconds };
    if (result.bucket === "offline") inc.disconnects = 1;
    const set: Record<string, unknown> = { lastBeatAt: now, lastActive: result.active };
    if (reportedActive) set.lastActiveAt = now;

    const willComplete =
      day.status === "working" &&
      !day.isWeekend &&
      result.bucket === "active" &&
      day.activeSeconds + result.seconds >= day.targetSeconds;
    if (willComplete) {
      set.status = "completed";
      set.endedAt = now;
    }

    const updated = await WorkDayModel.findOneAndUpdate(
      { _id: day._id, lastBeatAt: day.lastBeatAt, status: day.status },
      { $inc: inc, $set: set },
      { new: true }
    ).exec();
    if (updated) return updated;

    const fresh = await WorkDayModel.findById(day._id).exec();
    if (!fresh || !["working", "break"].includes(fresh.status)) return fresh ?? day;
    day = fresh;
  }
  return day;
}

/**
 * Closes a shift left open from an earlier day (the employee never pressed «إنهاء»).
 * Only time up to its last heartbeat was ever counted, so nothing is lost or added.
 */
async function closeStaleDay(day: IWorkDay) {
  await WorkDayModel.updateOne(
    { _id: day._id, status: { $in: ["working", "break"] } },
    { $set: { status: "ended", endedAt: day.lastBeatAt } }
  ).exec();
}

async function stateFor(workspaceId: string, userId: string, now = new Date()) {
  const settings = await loadSettings(workspaceId);
  const rule = ruleFor(settings, userId);
  const today = dayKey(now, settings.timezone);
  const day = await WorkDayModel.findOne({ workspaceId: oid(workspaceId), userId: oid(userId), date: today }).exec();
  return {
    enabled: settings.enabled,
    today,
    isWeekend: settings.weekendDays.includes(weekdayOf(now, settings.timezone)),
    rules: {
      heartbeatSeconds: HEARTBEAT_SECONDS,
      idleMinutes: settings.idleMinutes,
      strictIdle: rule.strictIdle,
      targetSeconds: rule.targetSeconds,
    },
    state: liveStateOf(day, now) as LiveState,
    day: serializeDay(day),
  };
}

export const workService = {
  async me(workspaceId: string, userId: string) {
    await requireMember(workspaceId, userId);
    return stateFor(workspaceId, userId);
  },

  async start(workspaceId: string, userId: string) {
    await requireMember(workspaceId, userId);
    const settings = await loadSettings(workspaceId);
    if (!settings.enabled) throw new BadRequestError("Shift tracking is turned off for this workspace");

    const now = new Date();
    const today = dayKey(now, settings.timezone);
    const open = await findOpenDay(workspaceId, userId);
    if (open && open.date !== today) await closeStaleDay(open);

    const existing = await WorkDayModel.findOne({ workspaceId: oid(workspaceId), userId: oid(userId), date: today }).exec();
    if (existing?.status === "completed") throw new BadRequestError("Today's shift is already complete");
    if (existing?.status === "ended") {
      // Resuming after «إنهاء»: the time in between is not counted.
      await WorkDayModel.updateOne(
        { _id: existing._id },
        { $set: { status: "working", lastBeatAt: now, lastActiveAt: now, lastActive: true }, $unset: { endedAt: 1 } }
      ).exec();
    } else if (!existing) {
      const rule = ruleFor(settings, userId);
      try {
        await WorkDayModel.create({
          workspaceId: oid(workspaceId),
          userId: oid(userId),
          date: today,
          status: "working",
          isWeekend: settings.weekendDays.includes(weekdayOf(now, settings.timezone)),
          targetSeconds: rule.targetSeconds,
          strictIdle: rule.strictIdle,
          startedAt: now,
          lastBeatAt: now,
          lastActiveAt: now,
          lastActive: true,
        });
      } catch (error) {
        // Two tabs pressed «ابدأ» together: the other one already created today's shift.
        if ((error as { code?: number }).code !== 11000) throw error;
      }
    }
    return stateFor(workspaceId, userId, now);
  },

  async heartbeat(workspaceId: string, userId: string, active: boolean) {
    await requireMember(workspaceId, userId);
    const settings = await loadSettings(workspaceId);
    const now = new Date();
    const open = await findOpenDay(workspaceId, userId);
    if (open) {
      if (open.date !== dayKey(now, settings.timezone)) await closeStaleDay(open);
      else await recordBeat(open, active, now);
    }
    return stateFor(workspaceId, userId, now);
  },

  async setBreak(workspaceId: string, userId: string, onBreak: boolean, active: boolean) {
    await requireMember(workspaceId, userId);
    const now = new Date();
    const open = await findOpenDay(workspaceId, userId);
    if (!open) throw new BadRequestError("No shift is running");
    // Count the time up to now in the old state first, then switch.
    const day = await recordBeat(open, active, now);
    if (["working", "break"].includes(day.status)) {
      await WorkDayModel.updateOne(
        { _id: day._id, status: { $in: ["working", "break"] } },
        { $set: { status: onBreak ? "break" : "working" } }
      ).exec();
    }
    return stateFor(workspaceId, userId, now);
  },

  async end(workspaceId: string, userId: string, active: boolean) {
    await requireMember(workspaceId, userId);
    const now = new Date();
    const open = await findOpenDay(workspaceId, userId);
    if (open) {
      const day = await recordBeat(open, active, now);
      await WorkDayModel.updateOne(
        { _id: day._id, status: { $in: ["working", "break"] } },
        { $set: { status: "ended", endedAt: now } }
      ).exec();
    }
    return stateFor(workspaceId, userId, now);
  },

  /** Everyone in the company and where they are right now. Managers only. */
  async live(workspaceId: string, userId: string) {
    await requireRole(workspaceId, userId, ["owner", "admin", "manager"]);
    const settings = await loadSettings(workspaceId);
    const now = new Date();
    const today = dayKey(now, settings.timezone);
    const [members, days] = await Promise.all([
      workspaceRepository.findWorkspaceMembers(workspaceId),
      WorkDayModel.find({ workspaceId: oid(workspaceId), date: today }).exec(),
    ]);
    const byUser = new Map(days.map((d) => [String(d.userId), d]));

    const people = members
      .filter((m: any) => m.status === "active" && m.userId && m.role !== "guest")
      .map((m: any) => {
        const id = String(m.userId._id);
        const day = byUser.get(id) ?? null;
        return {
          userId: id,
          name: m.userId.fullName,
          email: m.userId.email,
          avatarUrl: m.userId.avatarUrl ?? "",
          jobTitle: m.userId.jobTitle ?? "",
          role: m.role,
          state: liveStateOf(day, now),
          targetSeconds: day?.targetSeconds ?? ruleFor(settings, id).targetSeconds,
          day: serializeDay(day),
        };
      });

    return {
      today,
      isWeekend: settings.weekendDays.includes(weekdayOf(now, settings.timezone)),
      disconnectedAfterSeconds: DISCONNECTED_AFTER_SECONDS,
      settings,
      people,
    };
  },

  /** Daily totals per employee between two dates (inclusive, YYYY-MM-DD). Managers only. */
  async summary(workspaceId: string, userId: string, from: string, to: string) {
    await requireRole(workspaceId, userId, ["owner", "admin", "manager"]);
    const valid = /^\d{4}-\d{2}-\d{2}$/;
    if (!valid.test(from) || !valid.test(to) || from > to) throw new BadRequestError("Invalid date range");
    const days = await WorkDayModel.find({ workspaceId: oid(workspaceId), date: { $gte: from, $lte: to } })
      .sort({ date: 1 })
      .exec();
    return {
      from,
      to,
      days: days.map((d) => ({ userId: String(d.userId), ...serializeDay(d) })),
    };
  },

  async getSettings(workspaceId: string, userId: string) {
    await requireRole(workspaceId, userId, ["owner", "admin", "manager"]);
    return loadSettings(workspaceId);
  },

  async updateSettings(workspaceId: string, userId: string, input: Partial<SettingsShape>) {
    await requireRole(workspaceId, userId, ["owner", "admin"]);
    const set: Record<string, unknown> = { updatedBy: oid(userId) };
    if (typeof input.enabled === "boolean") set.enabled = input.enabled;
    if (typeof input.strictIdle === "boolean") set.strictIdle = input.strictIdle;
    if (input.targetHours !== undefined) set.targetHours = Number(input.targetHours);
    if (input.idleMinutes !== undefined) set.idleMinutes = Number(input.idleMinutes);
    if (Array.isArray(input.weekendDays)) {
      set.weekendDays = [...new Set(input.weekendDays.map(Number))].filter((d) => d >= 0 && d <= 6);
    }
    if (typeof input.timezone === "string" && input.timezone) {
      try {
        new Intl.DateTimeFormat("en-US", { timeZone: input.timezone });
      } catch {
        throw new BadRequestError("Unknown time zone");
      }
      set.timezone = input.timezone;
    }
    if (Array.isArray(input.members)) {
      set.members = input.members
        .filter((m) => m && mongoose.isValidObjectId(String(m.userId)))
        .map((m) => ({
          userId: oid(String(m.userId)),
          ...(m.targetHours !== undefined && m.targetHours !== null ? { targetHours: Number(m.targetHours) } : {}),
          ...(typeof m.strictIdle === "boolean" ? { strictIdle: m.strictIdle } : {}),
        }));
    }
    await WorkSettingsModel.findOneAndUpdate(
      { workspaceId: oid(workspaceId) },
      { $set: set, $setOnInsert: { workspaceId: oid(workspaceId) } },
      { upsert: true, new: true, runValidators: true }
    ).exec();
    return loadSettings(workspaceId);
  },
};
