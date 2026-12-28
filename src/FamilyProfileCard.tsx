import { withProgressDeadline } from "./progressDeadline";
import { SandboxCheckout } from "./SandboxCheckout";
import { familyControlsHref } from "./mobile";
import { useEffect, useState, type ReactNode } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { PrivatePlayer } from "./accounts";

async function thumbnail(file: File) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 12 * 1024 * 1024
  )
    throw Error("Choose a JPG, PNG or WebP under 12 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    const side = Math.min(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const context = canvas.getContext("2d");
    if (!context) throw Error("Photo could not be processed.");
    context.fillStyle = "#222320";
    context.fillRect(0, 0, 256, 256);
    context.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      256,
      256,
    );
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    bitmap.close();
  }
}

function PaidProgressNotice({client, player, expanded}: {
  client: SupabaseClient;
  player: PrivatePlayer;
  expanded: boolean;
}) {
  const [paused, setPaused] = useState<boolean | null>(null);
  useEffect(() => {
    let current: AbortController | undefined;
    function check() {
      current?.abort();
      const controller = new AbortController();
      current = controller;
      setPaused(null);
      void (async () => {
        try {
          const {data, error} = await withProgressDeadline(
            controller,
            client.rpc("family_profile_state", {target_profile: player.id})
              .abortSignal(controller.signal),
          );
          if (current === controller && !error && data?.is_parent === true &&
              data.is_family === true && data.has_link === true) {
            setPaused(data.self_recording_allowed === false);
          }
        } catch {
          // An unavailable permission check says nothing about payment.
        }
      })();
    }
    check();
    window.addEventListener("focus", check);
    return () => {
      window.removeEventListener("focus", check);
      current?.abort();
      current = undefined;
    };
  }, [client, player.id]);

  if (!paused) return null;
  return (
    <p role="status" className="member-fineprint">
      <strong>{player.nickname}’s independent progress is paused.</strong>{" "}
      To let them save lessons, take quizzes and log workouts,{" "}
      {expanded ? "choose" : "open their profile and choose"} Athlete permissions.
      Select “Allow athlete self-recording” and save. No new payment is needed.
    </p>
  );
}

export function FamilyProfileCard({
  expanded,
  player,
  client,
  parent,
  children,
}: {
  expanded: boolean;
  player: PrivatePlayer;
  client: SupabaseClient;
  parent: boolean;
  children: ReactNode;
}) {
  const [verifiedPlan, setVerifiedPlan] = useState("");
  const [open,setOpen]=useState(false);
  const [summaryRetry,retrySummary]=useState(0);
  const [summary,setSummary]=useState<{plan:string|null;week:number|null;failed:boolean}|null>(null);
  useEffect(()=>{
    if(!open || !parent)return;
    let active=true;
    const controller=new AbortController();
    withProgressDeadline(controller,Promise.all([
      client.rpc("family_progress_package",{athlete:player.id}),
      client.rpc("parent_iq_calendar",{athlete:player.id})
    ])).then(([plan,progress])=>{
      if(active)setSummary({plan:plan.data,week:progress.data?.week,failed:!!(plan.error||progress.error)});
    }).catch(()=>{if(active)setSummary({plan:null,week:null,failed:true});});
    return ()=>{active=false;controller.abort();};
  },[open,parent,client,player.id,verifiedPlan,summaryRetry]);
  const [photo, setPhoto] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    if (parent)
      void client
        .from("family_profile_photos")
        .select("thumbnail")
        .eq("profile_id", player.id)
        .maybeSingle()
        .then(({ data, error }) => {
          if (active) {
            setPhoto(data?.thumbnail || "");
            setReady(true);
            if (error) setMessage("Could not load the profile photo.");
          }
        });
    return () => {
      active = false;
    };
  }, [client, parent, player.id]);
  async function save(file: File | null) {
    setBusy(true);
    setMessage("");
    try {
      const image = file ? await thumbnail(file) : "";
      const table = client.from("family_profile_photos");
      const { error } = image
        ? await table.upsert({ profile_id: player.id, thumbnail: image })
        : await table.delete().eq("profile_id", player.id);
      if (error) throw Error("Could not save the change. Please try again.");
      setPhoto(image);
      setMessage(image ? "Photo saved." : "Photo removed.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Unable to read that image.");
    } finally {
      setBusy(false);
    }
  }
  if (!expanded) return (
    <details className="family-control-row" name="family-athlete" onToggle={e=>setOpen(e.currentTarget.open)}>
      <summary>
        <span className="family-control-initial" aria-hidden="true">
          {photo ? (
            <img src={photo} alt="" />
          ) : (
            player.nickname.slice(0, 1).toUpperCase()
          )}
        </span>
        <strong>{player.nickname}{verifiedPlan && (
          <small style={{ display: "block", fontSize: "0.9rem", color: "#e7c980" }}>
            {verifiedPlan} · Training active
          </small>
        )}</strong>
      </summary>
      <div className="family-control-body">
        {parent && player.age_group === "18+" && (
          <SandboxCheckout key={"checkout-" + player.id} client={client} player={player} onVerified={setVerifiedPlan} />
        )}
        {parent && open && verifiedPlan && (
          <PaidProgressNotice key={"progress-" + player.id} client={client} player={player} expanded={false} />
        )}
        {parent && (summary?.failed ? <p>Training summary unavailable. <button type="button" onClick={()=>{setSummary(null);retrySummary(x=>x+1);}}>Retry summary</button></p> : !summary ? <p>Loading training summary…</p> : <dl className="family-card-facts"><div><dt>Package</dt><dd>{summary.plan || "No active package"}</dd></div>{summary.plan && summary.week && <div><dt>Training week</dt><dd>Week {summary.week}</dd></div>}</dl>)}
        <a className="button secondary" href={familyControlsHref(player.id)} aria-label={"Open "+player.nickname+" profile"}>Open profile</a></div>
    </details>
  );
  return (
      <section className="panel private-player family-profile-content">
        {photo && <img className="family-detail-photo" src={photo} alt={player.nickname}/>}
        {parent && (
          <div className="family-photo-actions">
            <label className="button secondary">
              {photo ? "Change photo" : "Add photo"}
              <input
                aria-label={"Choose photo for " + player.nickname}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={!ready || busy}
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0];
                  e.currentTarget.value = "";
                  if (file) void save(file);
                }}
              />
            </label>
            {photo && (
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() => void save(null)}
              >
                Remove photo
              </button>
            )}
            <small role="status">{busy ? "Saving…" : message}</small>
          </div>
        )}
        {parent && player.age_group === "18+" && (
          <SandboxCheckout key={"checkout-" + player.id} client={client} player={player} onVerified={setVerifiedPlan} />
        )}
        {parent && verifiedPlan && (
          <PaidProgressNotice key={"progress-" + player.id} client={client} player={player} expanded />
        )}
        {parent && <FamilyPermissions key={"permissions-" + player.id} client={client} athlete={player.id} />}
        {children}
      </section>
  );
}

type Permissions = {
  status: "adult" | "unverified" | "verified" | "expired" | "withdrawn";
  login: boolean;
  updates: boolean;
  can_withdraw: boolean;
  expires: string | null;
};

function FamilyPermissions({client, athlete}: { client: SupabaseClient; athlete: string }) {
  const [record, setRecord] = useState<Permissions | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [shown, setShown] = useState(false);
  const labels = {
    adult: "Adult profile. Child permissions do not apply.",
    unverified: "Guardian verification is incomplete.",
    verified: "Guardian permissions on file",
    expired: "Permissions expired.",
    withdrawn: "Permissions withdrawn.",
  };

  async function refresh(withdraw = false) {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    setConfirm(false);
    setRecord(null);
    try {
      if (withdraw) {
        const result = await client.rpc("withdraw_fictional_child_access", { athlete });
        if (result.error) throw Error();
      }
      const { data, error } = await client.rpc("fictional_family_permissions", { athlete });
      if (error || !data || !Object.hasOwn(labels, data.status) ||
          [data.login,data.updates,data.can_withdraw].some(value => typeof value !== "boolean") ||
          (data.expires !== null && !Number.isFinite(Date.parse(data.expires))) ||
          (withdraw && data.can_withdraw)) throw Error();
      setRecord(data);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details onToggle={event => {
      const open=event.currentTarget.open;
      setShown(open);
      setConfirm(false);
      if (open) void refresh();
    }}>
      <summary style={{minHeight:44,cursor:"pointer",paddingBlock:12,fontWeight:700}}>Privacy and permissions</summary>
      {shown && <>
        <p>Under-18 enrollment, child sign-in and youth video uploads are closed. Do not submit a child’s information or identity documents.</p>
        <div role="status" aria-live="polite">
          {busy && <p>Checking permissions…</p>}
          {failed && <p>We couldn’t confirm the current permissions. Check again before assuming a change took effect.</p>}
          {record && <p><strong>{labels[record.status]}</strong></p>}
        </div>
        {failed && <button type="button" className="button secondary" onClick={()=>void refresh()}>Check again</button>}
        {record && record.status !== "adult" && <>
          <p>Child sign-in and progress messages to a parent require separate permission. Payment alone cannot grant either one.</p>
          {record.status==="verified" && <>
            <p>Child sign-in permission · {record.login ? "Granted" : "Off"}<br/>
            Parent progress messages · {record.updates ? "Granted" : "Off"}</p>
            {record.expires && <p>Expires {new Date(record.expires).toLocaleString()}</p>}
          </>}
          {record.can_withdraw && <>
            <p>Withdrawing turns off both permissions and cancels unused invitations. It keeps the training record and subscription. New permission requires a fresh review.</p>
            {confirm ? <div>
              <p>Withdraw both permissions for this athlete?</p>
              <button type="button" className="button secondary" onClick={()=>setConfirm(false)}>Keep permissions</button>{" "}
              <button type="button" className="button" onClick={()=>void refresh(true)}>Confirm withdrawal</button>
            </div> : <button type="button" className="button secondary" onClick={()=>setConfirm(true)}>Withdraw permissions</button>}
          </>}
        </>}
      </>}
    </details>
  );
}
