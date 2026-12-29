CREATE TABLE public.user_app_states (
  user_id uuid PRIMARY KEY,
  data jsonb NOT NULL,
  revision bigint NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_app_states TO authenticated;
GRANT ALL ON public.user_app_states TO service_role;
ALTER TABLE public.user_app_states ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Read own application state" ON public.user_app_states FOR SELECT TO authenticated USING (user_id = (select auth.uid()));
CREATE POLICY "Create own application state" ON public.user_app_states FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Update own application state" ON public.user_app_states FOR UPDATE TO authenticated USING (user_id = (select auth.uid())) WITH CHECK (user_id = (select auth.uid()));
CREATE POLICY "Delete own application state" ON public.user_app_states FOR DELETE TO authenticated USING (user_id = (select auth.uid()));