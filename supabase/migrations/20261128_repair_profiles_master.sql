-- Repair profile provisioning for existing and new Supabase Auth accounts.
-- No passwords or service keys belong in migrations.
BEGIN;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check CHECK (role IN ('user', 'admin', 'master'));
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.profiles(id, email, full_name, role)
  VALUES (NEW.id, NEW.email, COALESCE(NULLIF(NEW.raw_user_meta_data->>'full_name', ''), split_part(NEW.email, '@', 1)), 'user')
  ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

INSERT INTO public.profiles(id,email,full_name,role)
SELECT id,email,COALESCE(NULLIF(raw_user_meta_data->>'full_name', ''),split_part(email,'@',1)),'user'
FROM auth.users WHERE email IS NOT NULL
ON CONFLICT(id) DO NOTHING;

-- A user can edit display fields, never their own role or account identity.
REVOKE INSERT, DELETE, UPDATE ON public.profiles FROM PUBLIC, anon, authenticated;
REVOKE UPDATE(id,email,role,created_at,updated_at) ON public.profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE(full_name,company_name) ON public.profiles TO authenticated;

CREATE OR REPLACE FUNCTION public.is_crm_master()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS(SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'master');
$$;
REVOKE ALL ON FUNCTION public.is_crm_master() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_crm_master() TO authenticated;
DROP POLICY IF EXISTS "Master can view account profiles" ON public.profiles;
CREATE POLICY "Master can view account profiles" ON public.profiles FOR SELECT TO authenticated
USING (public.is_crm_master());
COMMIT;
