import type { SupabaseClient } from "@supabase/supabase-js";

export type TaskProgress = {
  totalTasks: number;
  completedTasks: number;
  progressPercent: number;
  hasTasks: boolean;
};

export const COMPLETED_TASK_STATUS: "done";
export const WORK_ITEMS_RLS_ENABLED: boolean;
export const WORK_ITEMS_READ_ENABLED: boolean;
export function loadProjectWorkItems(client: SupabaseClient, projectIds: string[], mode?: "details" | "progress"): Promise<{ tasks: Array<{ id: string; project_id: string; title: string; status: "todo" | "doing" | "review" | "done"; created_at: string }>; timeline_steps: Array<Record<string, unknown>> }>;
export function calculateTaskProgress(tasks: Array<{ id: string; status: string }>): TaskProgress;
export function calculateTaskProgressByProject(tasks: Array<{ id: string; project_id: string | null; status: string }>): Map<string, TaskProgress>;
export function loadTaskProgress(client: SupabaseClient, projectIds: string[]): Promise<Map<string, TaskProgress>>;
export function emptyTaskProgress(): TaskProgress;
