/**
 * Refusal shared by every manual actualDays write on a task with logged time:
 * its actualDays is derived from the entries, so history and value never
 * diverge.
 */
export const TIME_ENTRIES_OWN_ACTUAL_DAYS =
  "This task has logged time entries: its actualDays is the sum of those entries and cannot be set by hand"
