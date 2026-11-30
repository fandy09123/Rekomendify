ALTER TABLE public.regions
  ADD COLUMN IF NOT EXISTS incident_ticker_text text,
  ADD COLUMN IF NOT EXISTS incident_ticker_active boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cached_view_count bigint NOT NULL DEFAULT 0;

UPDATE public.regions AS r
SET cached_view_count = COALESCE(
  (SELECT count(*) FROM public.visits AS v WHERE v.region_id = r.id),
  0
);

CREATE OR REPLACE FUNCTION public.tg_guard_region_cached_view_count()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.cached_view_count IS DISTINCT FROM OLD.cached_view_count
     AND current_setting('app.allow_cached_view_count_write', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'cached_view_count is maintained automatically';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.tg_guard_region_cached_view_count() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_guard_region_cached_view_count
BEFORE UPDATE ON public.regions
FOR EACH ROW
EXECUTE FUNCTION public.tg_guard_region_cached_view_count();

CREATE OR REPLACE FUNCTION public.tg_increment_region_view_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.region_id IS NOT NULL THEN
    PERFORM set_config('app.allow_cached_view_count_write', 'on', true);
    UPDATE public.regions
    SET cached_view_count = cached_view_count + 1
    WHERE id = NEW.region_id;
    PERFORM set_config('app.allow_cached_view_count_write', 'off', true);
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.tg_increment_region_view_count() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_increment_region_view_count
AFTER INSERT ON public.visits
FOR EACH ROW
EXECUTE FUNCTION public.tg_increment_region_view_count();