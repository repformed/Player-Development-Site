import { expect, it } from "vitest";
import { athleteSignedIn } from "../backend/functions/athlete-test-checkout/athleteLogin";

const now = Date.parse("2026-12-25T13:00:00Z");
const valid = {
  id:"fixture", aud:"authenticated", role:"authenticated",
  email_confirmed_at:"2026-12-21T10:00:00Z",
  last_sign_in_at:"2026-12-24T10:00:00Z",
  identities:[{provider:"email",user_id:"fixture"}],
};
it("allows a confirmed athlete with an email identity and sign-in", () => {
  expect(athleteSignedIn("fixture",valid,now)).toBe(true);
});
it("rejects a missing Auth user", () => {
  expect(athleteSignedIn("fixture",null,now)).toBe(false);
});
it.each([
  {aud:""}, {id:"sibling"}, {role:"anon"}, {is_anonymous:true},
  {email_confirmed_at:""}, {last_sign_in_at:""}, {last_sign_in_at:"invalid"},
  {last_sign_in_at:"2027-01-01T00:00:00Z"}, {identities:[]},
  {identities:[{provider:"email",user_id:"sibling"}]},
  {identities:[{provider:"phone",user_id:"fixture"}]},
  {banned_until:"2027-01-01T00:00:00Z"}, {deleted_at:"2026-12-25T12:00:00Z"}
])("blocks an unready login %j", patch => {
  expect(athleteSignedIn("fixture",{...valid,...patch},now)).toBe(false);
});
