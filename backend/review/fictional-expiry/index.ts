import { createClient } from "npm:@supabase/supabase-js@2.118.0";

// No client-supplied bucket, path, age or profile. Deploy with JWT verification.
Deno.serve(async (request) => {
  const url = Deno.env.get("SUPABASE_URL");
  const run_key = request.headers.get("x-run");
  if (request.method !== "POST" || url !== "https://yerzoxhajfxwxtjmoisy.supabase.co"
      || !run_key || !/^[a-f0-9]{64}$/.test(run_key)) {
    return new Response(null, { status: 403 });
  }
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await admin.rpc("fixture_expiry", { run_key });
  if (error || !Array.isArray(data)) {
    return new Response(null, { status: error?.code === "42501" ? 403 : 503 });
  }
  let removed = 0;
  for (const { id, bucket_id, name } of data) {
    if (!["family-practice-clips", "athlete-review-videos"].includes(bucket_id)
        || !/^[a-f0-9-]{36}\/[a-f0-9-]{36}\/[a-f0-9-]{36}(\.(mov|webm|mp4))?$/.test(name)) continue;
    const check = await admin.rpc("fixture_expiry", { run_key, target: id });
    if (check.error || check.data?.length !== 1 || check.data[0].name !== name
        || check.data[0].bucket_id !== bucket_id || check.data[0].id !== id) continue;
    const deletion = await admin.storage.from(bucket_id).remove([name]);
    if (deletion.error || !deletion.data?.some((item) => item.name === name)) continue;
    const confirmed = await admin.rpc("fixture_expiry", { run_key, target: id, confirm_removed: true });
    if (!confirmed.error) removed++;
  }
  return Response.json({ removed }, { status: removed === data.length ? 200 : 503 });
});
