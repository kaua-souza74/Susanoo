-- Allow authenticated users to update their own banner URL.
-- The existing profiles RLS policies still limit which row they can edit.
GRANT UPDATE (banner_url) ON TABLE public.profiles TO authenticated;
