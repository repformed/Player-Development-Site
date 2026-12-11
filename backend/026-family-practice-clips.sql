INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES ('family-practice-clips','family-practice-clips',false,52428800,ARRAY['video/mp4','video/webm','video/quicktime']);
CREATE FUNCTION public.family_clip_allowed(object_name text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE parts text[]:=string_to_array(object_name,'/');
BEGIN
 IF cardinality(parts)<>3 OR object_name !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}$' THEN RETURN false; END IF;
 RETURN EXISTS (SELECT 1 FROM public.showcase_profiles s WHERE s.id=parts[1]::uuid AND s.owner_id=auth.uid())
 AND public.family_progress_package(parts[1]::uuid)='Elite'
 AND public.package_iq_matches(parts[1]::uuid,parts[2]::uuid);
EXCEPTION WHEN invalid_text_representation THEN RETURN false;
END $$;
REVOKE ALL ON FUNCTION public.family_clip_allowed(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.family_clip_allowed(text) TO authenticated;
CREATE POLICY "Family practice add" ON storage.objects FOR INSERT TO authenticated WITH CHECK(bucket_id='family-practice-clips' AND public.family_clip_allowed(name));
CREATE POLICY "Family practice read" ON storage.objects FOR SELECT TO authenticated USING(bucket_id='family-practice-clips' AND public.family_clip_allowed(name));
CREATE FUNCTION public.finish_family_practice_clip(athlete uuid,lesson uuid,recording uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE path text:=athlete::text||'/'||lesson::text||'/'||recording::text;
BEGIN
 IF NOT public.family_clip_allowed(path) OR NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='family-practice-clips' AND o.name=path) THEN RAISE EXCEPTION 'Recording unavailable'; END IF;
 PERFORM public.note_device_recording(athlete,lesson,recording);
END $$;
REVOKE ALL ON FUNCTION public.finish_family_practice_clip(uuid,uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.finish_family_practice_clip(uuid,uuid,uuid) TO authenticated;
DO $migration$
DECLARE old_def text:=pg_get_functiondef('public.family_completed_activity(uuid)'::regprocedure);
BEGIN
 IF position('''Recording on device''' in old_def)=0 THEN RAISE EXCEPTION 'Unexpected calendar definition'; END IF;
 EXECUTE replace(old_def,'''Recording on device''','CASE WHEN EXISTS (SELECT 1 FROM storage.objects o WHERE o.bucket_id=''family-practice-clips'' AND o.name=v.profile_id::text||''/''||v.resource_id::text||''/''||v.id::text) THEN ''Family recording saved'' ELSE ''Recording on device'' END');
END $migration$;