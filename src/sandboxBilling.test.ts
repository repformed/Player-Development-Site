import {expect,it} from "vitest";
import {allowedPortal,billingDestination,billingRequest,portalConfig} from "../backend/functions/athlete-test-checkout/portal";
import {origin} from "../backend/functions/athlete-test-checkout/policy";

const reservation = {parent_id:"a",profile_id:"p",plan:"Foundation",cadence:"year",
  session_id:"cs_test_abc",intent_id:"i",retired_at:null};
const binding={parent:"a",profile:"p",plan:"Foundation",interval:"year",customer:"cus_12",subscription:"sub_34"};
const previous={paidAt:100,expiresAt:500,binding};
const state={closed:false,previous};
const request=(r:unknown,s:unknown)=>billingRequest("a","p",r,s,120);
it("uses one server-owned customer and a fixed return page",()=>{
 expect(request(reservation,state)).toEqual({customer:"cus_12",configuration:portalConfig,return_url:origin+"/#profiles"});
 for(const patch of [{parent_id:"b"},{profile_id:"sibling"},{session_id:"cs_live_abc"},{retired_at:"yesterday"},{intent_id:null}])
  expect(request({...reservation,...patch},state)).toBeNull();
 for(const patch of [{parent:"b"},{profile:"sibling"},{plan:"Fundamentals"},{interval:"month"},{customer:""},{subscription:null}])
  expect(request(reservation,{...state,previous:{...previous,binding:{...binding,...patch}}})).toBeNull();
 for(const patch of [{paidAt:121},{expiresAt:120},{expiresAt:NaN}])
  expect(request(reservation,{...state,previous:{...previous,...patch}})).toBeNull();
 expect(request(reservation,{...state,closed:true})).toBeNull();
 expect(request(reservation,null)).toBeNull();
});
it("only allows the configured test portal with end-of-period cancellation",()=>{
 const on={enabled:true},off={enabled:false};
 const features={payment_method_update:on,invoice_history:on,customer_update:off,subscription_update:off,
   subscription_cancel:{enabled:true,mode:"at_period_end"}};
 const config={id:portalConfig,active:true,livemode:false,login_page:off,features,
   default_return_url:origin+"/#profiles",metadata:{scope:"repformed_fictional_family_v1"}};
 expect(allowedPortal(config)).toBe(true);
 for(const patch of [{id:"other"},{active:false},{livemode:true},{login_page:on},{metadata:{}},
  {default_return_url:"https://example.org"},{features:{...features,subscription_update:on}},
  {features:{...features,subscription_cancel:{enabled:true,mode:"immediately"}}}])
  expect(allowedPortal({...config,...patch})).toBe(false);
});
it("rejects live links, extra destinations and untrusted domains",()=>{
 const good="https://billing.stripe.com/p/session?secret=test_fixture";
 expect(billingDestination(good)).toBe(good);
 for (const bad of [good.replace("test_","live_"),good+"&next=elsewhere",good.replace(".com/",".com.example/"),good.replace("https","http"),undefined])
  expect(billingDestination(bad)).toBeNull();
});
