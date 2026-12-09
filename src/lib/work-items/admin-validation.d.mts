export const TASK_STATUSES: Set<string>;
export const TIMELINE_STATUSES: Set<string>;
export const WORK_ITEM_UUID_RE: RegExp;
export function isWorkItemUuid(value: unknown): value is string;
export function validateTaskCreate(body: unknown): string | null;
export function validateTaskPatch(body: unknown): string | null;
export function validateTimelineCreate(body: unknown): string | null;
export function validateTimelinePatch(body: unknown): string | null;
