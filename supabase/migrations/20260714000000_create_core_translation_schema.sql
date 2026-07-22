-- Baseline YSnap schema required before security hardening migrations.
-- Uses IF NOT EXISTS so it is safe for local setup and idempotent deploys.

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text,
  avatar_path text,
  native_language text NOT NULL DEFAULT 'en',
  primary_target_language text NOT NULL DEFAULT 'es',
  additional_languages text[] NOT NULL DEFAULT ARRAY[]::text[],
  translation_purpose text,
  onboarding_completed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  auto_playback boolean NOT NULL DEFAULT true,
  playback_speed numeric NOT NULL DEFAULT 1,
  translation_tone text NOT NULL DEFAULT 'natural',
  transliteration_enabled boolean NOT NULL DEFAULT true,
  selected_voice_id text,
  history_enabled boolean NOT NULL DEFAULT true,
  audio_retention_enabled boolean NOT NULL DEFAULT false,
  image_retention_enabled boolean NOT NULL DEFAULT false,
  experimental_realtime boolean NOT NULL DEFAULT false,
  theme text NOT NULL DEFAULT 'light',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.translation_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_type text NOT NULL,
  source_language text NOT NULL DEFAULT 'auto',
  target_language text NOT NULL DEFAULT 'en',
  title text,
  status text NOT NULL DEFAULT 'active',
  duration_seconds integer,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.translation_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.translation_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  speaker_id text,
  sequence_number integer NOT NULL DEFAULT 1,
  source_text text NOT NULL,
  translated_text text,
  transliteration text,
  detected_language text,
  source_language text,
  target_language text,
  uncertainty text,
  alternatives jsonb NOT NULL DEFAULT '[]'::jsonb,
  context_notes text,
  source_audio_path text,
  generated_audio_path text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.media_assets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id uuid REFERENCES public.translation_sessions(id) ON DELETE SET NULL,
  media_kind text NOT NULL,
  bucket text NOT NULL,
  path text NOT NULL,
  mime_type text,
  size_bytes bigint,
  retention_policy text NOT NULL DEFAULT 'session',
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.conversation_summaries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.translation_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text,
  summary text,
  key_points jsonb NOT NULL DEFAULT '[]'::jsonb,
  questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  decisions jsonb NOT NULL DEFAULT '[]'::jsonb,
  action_items jsonb NOT NULL DEFAULT '[]'::jsonb,
  generated_language text NOT NULL DEFAULT 'en',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.bookmarks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  translation_item_id uuid REFERENCES public.translation_items(id) ON DELETE SET NULL,
  source_text text NOT NULL,
  translated_text text NOT NULL,
  source_language text,
  target_language text,
  tags text[] NOT NULL DEFAULT ARRAY[]::text[],
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.voice_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider text NOT NULL DEFAULT 'elevenlabs',
  provider_voice_id text,
  display_name text NOT NULL,
  accent_info text,
  is_cloned boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pending',
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.voice_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  voice_profile_id uuid NOT NULL REFERENCES public.voice_profiles(id) ON DELETE CASCADE,
  consent_version text NOT NULL DEFAULT '1.0',
  ownership_confirmed boolean NOT NULL,
  privacy_acknowledged boolean NOT NULL,
  consent_timestamp timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.practice_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  session_id uuid REFERENCES public.translation_sessions(id) ON DELETE SET NULL,
  phrase_source text NOT NULL,
  phrase_target text NOT NULL,
  source_language text NOT NULL,
  target_language text NOT NULL,
  recognized_text text,
  accuracy_score numeric,
  missing_words text[] NOT NULL DEFAULT ARRAY[]::text[],
  extra_words text[] NOT NULL DEFAULT ARRAY[]::text[],
  feedback text,
  audio_path text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.usage_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  quantity numeric NOT NULL DEFAULT 1,
  unit text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS translation_sessions_user_created_idx ON public.translation_sessions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS translation_items_session_sequence_idx ON public.translation_items(session_id, sequence_number);
CREATE INDEX IF NOT EXISTS media_assets_user_created_idx ON public.media_assets(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS usage_events_user_created_idx ON public.usage_events(user_id, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.translation_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.translation_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_summaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.voice_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.practice_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY profiles_select_own ON public.profiles FOR SELECT TO authenticated USING ((SELECT auth.uid()) = id);
CREATE POLICY profiles_update_own ON public.profiles FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = id) WITH CHECK ((SELECT auth.uid()) = id);

CREATE POLICY preferences_select_own ON public.user_preferences FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY preferences_update_own ON public.user_preferences FOR UPDATE TO authenticated USING ((SELECT auth.uid()) = user_id) WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY sessions_select_own ON public.translation_sessions FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY sessions_insert_own ON public.translation_sessions FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY items_select_own ON public.translation_items FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY items_insert_own ON public.translation_items FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY media_select_own ON public.media_assets FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY media_insert_own ON public.media_assets FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY summaries_select_own ON public.conversation_summaries FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY summaries_insert_own ON public.conversation_summaries FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY bookmarks_select_own ON public.bookmarks FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY bookmarks_insert_own ON public.bookmarks FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY voice_profiles_select_own ON public.voice_profiles FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY voice_profiles_insert_own ON public.voice_profiles FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY voice_consents_select_own ON public.voice_consents FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY voice_consents_insert_own ON public.voice_consents FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY practice_select_own ON public.practice_attempts FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY practice_insert_own ON public.practice_attempts FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE POLICY usage_events_select_own ON public.usage_events FOR SELECT TO authenticated USING ((SELECT auth.uid()) = user_id);
CREATE POLICY usage_events_insert_own ON public.usage_events FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data ->> 'display_name', NEW.email))
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_preferences (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();
