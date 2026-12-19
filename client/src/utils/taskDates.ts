/** Years a task can sensibly be planned in. Catches half-typed years such as 0002 or 20266. */
const MIN_YEAR = 2000;
const MAX_YEAR = 2100;

/** Limits for <input type="datetime-local">; `max` also keeps the year to four digits. */
export const TASK_DATE_MIN = `${MIN_YEAR}-01-01T00:00`;
export const TASK_DATE_MAX = `${MAX_YEAR}-12-31T23:59`;

/** The date, or null when it is missing, unreadable or outside the sensible years. */
export const toPlausibleDate = (value?: string | Date | null): Date | null => {
  if (!value) return null;
  const d = new Date(value);
  const year = d.getFullYear();
  return year >= MIN_YEAR && year <= MAX_YEAR ? d : null;
};
