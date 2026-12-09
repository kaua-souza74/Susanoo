import type { SupabaseClient } from "@supabase/supabase-js";

export interface LikedProject {
  id: string;
  name: string;
  cover_url: string;
  deploy_url: string | null;
  catalog_source?: "marketplace_templates";
}

export interface PublicDeveloperProfile {
  id: string;
  role: string | null;
  name: string | null;
  created_at: string | null;
  bio: string | null;
  location: string | null;
  avatar_url: string | null;
  skills: string[] | null;
  education: string | null;
  rating: number | string | null;
  reviews: number | null;
  verified: boolean | null;
}

export const LIKED_PROJECT_SELECT: string;
export const LIKED_TEMPLATE_SELECT: string;
export function favoriteIdentity(item: { id: string; catalog_source?: string }): string;
export const PUBLIC_DEVELOPER_SELECT: string;
export function loadLikedProjects(client: SupabaseClient, userId: string): Promise<LikedProject[]>;
export function setProjectLike(client: SupabaseClient, userId: string, projectId: string, isLiked: boolean, source?: "project" | "marketplace_template"): Promise<boolean>;
export function loadPublicDevelopers(client: SupabaseClient): Promise<PublicDeveloperProfile[]>;
