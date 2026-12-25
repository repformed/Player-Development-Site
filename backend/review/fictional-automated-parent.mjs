// Server-only KWS sandbox adapter. No live transport, live recipients or youth enrollment.
// The provider verifies adulthood. The parent separately chooses each permission.
// Use a dedicated product and webhook secret for the sandbox. Never log the raw body.
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";

const notice = "fictional-review-v1";
function requireValid(condition) {
  if (!condition) throw new Error("Parent verification unavailable");
}
function parentValid(parent) {
  return parent?.role === "parent" && parent.confirmed === true &&
    parent.closing === false && !!parent.id &&
    /^[^@\s]+@repformed-fixture\.invalid$/.test(parent.email);
}

// Bindings must be supplied by trusted server code, never request parameters.
// Store operations must compare the expected state and change it atomically.
export function automatedParent({ orgId, productId, secrets, store, clock = Date.now }) {
  requireValid(orgId && productId && Array.isArray(secrets) && secrets.length &&
    secrets.every(s => typeof s === "string" && s.length >= 24));
  async function checkParent(parent, id, state) {
    requireValid(parentValid(parent));
    const row = await store.find(id);
    requireValid(row && row.state === state && row.parentId === parent.id &&
      row.email === parent.email && row.notice === notice && row.expires > clock());
    return row;
  }
  return {
    async begin(parent, versionSeen) {
      requireValid(parentValid(parent) && versionSeen === notice);
      const id = randomUUID();
      const started = clock();
      await store.replacePending({id, parentId:parent.id, email:parent.email, notice,
        started, expires:started+15*60_000, state:"pending"});
      // Only the opaque correlation value goes into externalPayload.
      return { parentEmail:parent.email, externalPayload:JSON.stringify({id}) };
    },
    async webhook(raw, header) {
      requireValid(Buffer.isBuffer(raw) && raw.length <= 16384 &&
        typeof header === "string" && header.length <= 1024);
      const parts = header.split(",").map(x=>x.trim());
      const times = parts.filter(x=>/^t=(?:\d{10}|\d{13})$/.test(x));
      const signatures = parts.filter(x=>/^v1=[a-f0-9]{64}$/.test(x));
      requireValid(times.length===1 && signatures.length && parts.length===1+signatures.length);
      const timestamp=times[0].slice(2);
      const now=clock();
      const signedAt=Number(timestamp)*(timestamp.length===10 ? 1000 : 1);
      requireValid(Math.abs(now-signedAt)<=300000);
      const valid=secrets.some(secret=>{
        const expected=createHmac("sha256",secret).update(timestamp+".").update(raw).digest();
        return signatures.some(sig=>timingSafeEqual(expected,Buffer.from(sig.slice(3),"hex")));
      });
      requireValid(valid);
      const event=JSON.parse(raw.toString("utf8"));
      const body=event.payload;
      requireValid(event.name==="parent-verified" && event.orgId===orgId &&
        event.productId===productId && body?.status?.verified===true &&
        body.status.errorCode==null && typeof body.externalPayload==="string" &&
        typeof body.status.transactionId==="string" &&
        /^[a-zA-Z0-9_-]{1,180}$/.test(body.status.transactionId));
      const {id}=JSON.parse(body.externalPayload);
      requireValid(typeof id==="string" && /^[a-f0-9-]{36}$/.test(id));
      const row=await store.find(id);
      const eventTime=Date.parse(event.time);
      requireValid(row && row.email===body.parentEmail && row.notice===notice &&
        eventTime>=row.started-1000 && eventTime<=now+30000 && signedAt>=row.started-1000);
      if (row.transaction===body.status.transactionId) return "duplicate";
      requireValid(row.state==="pending" && row.expires>now);
      requireValid(await store.markVerified(id,body.status.transactionId,now));
      return "awaiting_parent_choice";
    },
    async choose(parent,id,choice) {
      const row=await checkParent(parent,id,"verified");
      requireValid(choice?.notice===notice && choice.guardian===true &&
        typeof choice.login==="boolean" && typeof choice.updates==="boolean" &&
        (choice.login || choice.updates));
      requireValid(await store.choose(row.id,parent.id,choice.login,choice.updates,clock()));
      return "choices_recorded";
    },
    async cancel(parent,id) {
      requireValid(parentValid(parent));
      return store.cancel(id,parent.id);
    }
  };
}
