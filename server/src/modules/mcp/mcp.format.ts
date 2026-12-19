import { Types } from "mongoose";
import { ToolError } from "./mcp.data";

/** Small helpers that turn stored values into what Claude reads. */

export const DAY = 24 * 60 * 60 * 1000;

export type Lean = Record<string, any>;

export const iso = (d: unknown) => (d ? new Date(d as string).toISOString() : undefined);
export const hours = (ms: unknown) => (typeof ms === "number" && ms > 0 ? Math.round((ms / 36e5) * 10) / 10 : undefined);
/** Rich text from the editor (HTML, mentions, pasted images) as plain text. */
export const plainText = (s: unknown) =>
  String(s ?? "")
    .replace(/<img[^>]*>/gi, " [image] ")
    .replace(/<br\s*\/?>(?!\n)/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|blockquote)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, "")
    .replace(/data:[a-z]+\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+/gi, "[file]")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n");

export const clip = (s: unknown, max: number) => {
  const text = plainText(s).trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
};
export const parseDate = (value: string | undefined, label: string) => {
  if (!value) return undefined;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) throw new ToolError(`"${label}" is not a valid date: ${value}`);
  return d;
};
export const ids = (values: unknown[]) =>
  Array.from(new Set(values.filter(Boolean).map((v) => String(v)))).map((v) => new Types.ObjectId(v));
