import {expect,it} from "vitest";
import {checkoutReadiness} from "../backend/review/checkoutReadiness";
import {catalog,courseTaxCode} from "../backend/functions/athlete-test-checkout/policy";
function ready():Parameters<typeof checkoutReadiness>[0]{
 return {
  account:"qa",expectedAccount:"qa",charges:true,payouts:true,cardPayments:"active",completeLists:true,
  products:Object.keys(catalog).map(name=>({name,id:name,active:true,livemode:true,tax_code:courseTaxCode})),
  prices:Object.entries(catalog).flatMap(([product,amounts])=>amounts.map((unit_amount,i)=>({
    id:product+i,product,unit_amount,active:true,livemode:true,currency:"usd",billing_scheme:"per_unit",
    tax_behavior:"exclusive",recurring:{interval:i?"year":"month",interval_count:1,usage_type:"licensed"}
  }))),
  taxActive:true,registrations:[{country:"US",livemode:true,status:"active",country_options:{us:{state:"TX",type:"state_sales_tax"}}}],
  portals:[{livemode:true,active:true,login_page:{enabled:false},features:{
    subscription_cancel:{enabled:true,mode:"at_period_end"},subscription_update:{enabled:false},
    invoice_history:{enabled:true},payment_method_update:{enabled:true}
  }}],
  webhooks:[{livemode:true,status:"enabled",url:"https://iilbulpqbuknhdpmtrvm.supabase.co/functions/v1/family-stripe-events",enabled_events:["*"]}],
  verifiedCheckout:true,verifiedFulfillment:true,verifiedParentFlow:true
 };
}
it("requires a complete review of the intended account",()=>{
 expect(checkoutReadiness(ready())).toEqual([]);
 expect(checkoutReadiness({...ready(),account:"other",completeLists:false})).toEqual(["incomplete provider inventory","account"]);
});
it("flags each monthly and annual price independently",()=>{
 for(let i=0;i<8;i++){
  const x=ready();x.prices[i].unit_amount=1;
  expect(checkoutReadiness(x)).toEqual([x.prices[i].product+(i%2?" year":" month")]);
 }
 const x=ready();x.products[0].active=false;x.prices.push(x.prices[3]);
 expect(checkoutReadiness(x)).toEqual(["Foundation product","Fundamentals year"]);
});
it("rejects incomplete events, sandbox settings and missing workflow evidence",()=>{
 const x=ready();x.portals[0].livemode=false;x.registrations[0].status="scheduled";
 x.webhooks[0].enabled_events=["checkout.session.completed"];
 expect(checkoutReadiness({...x,verifiedCheckout:false,verifiedFulfillment:false,verifiedParentFlow:false})).toEqual([
 "Texas registration in Stripe","subscription webhook","family billing portal","checkout service",
 "verified paid access and revocation","parent verification"]);
});
