import {catalog, courseTaxCode} from "../functions/athlete-test-checkout/policy.ts";

// Server review only. No key handling, provider mutations or permission grants.
type Product={id:string;name:string;active:boolean;livemode:boolean;tax_code:string|null};
type Price={id:string;product:string;active:boolean;livemode:boolean;currency:string;unit_amount:number|null;
  tax_behavior:string|null;billing_scheme:string;recurring:null|{interval:string;interval_count:number;usage_type:string}};
type Endpoint={url:string;status:string;livemode:boolean;enabled_events:string[]};
type Portal={active:boolean;livemode:boolean;login_page?:{enabled:boolean};features:{
  subscription_cancel:{enabled:boolean;mode:string};subscription_update:{enabled:boolean};
  invoice_history:{enabled:boolean};payment_method_update:{enabled:boolean}}};
type Registration={livemode:boolean;status:string;country:string;country_options:{us?:{type:string;state:string}}};
type Review={
  account:string;expectedAccount:string;charges:boolean;payouts:boolean;cardPayments:string;
  completeLists:boolean;products:Product[];prices:Price[];webhooks:Endpoint[];portals:Portal[];
  taxActive:boolean;registrations:Registration[];
  verifiedCheckout:boolean;verifiedFulfillment:boolean;verifiedParentFlow:boolean;
};
const events=["checkout.session.completed","checkout.session.expired","invoice.paid",
 "invoice.payment_failed","customer.subscription.updated","customer.subscription.deleted",
 "charge.refunded","charge.dispute.created"];
const webhook="https://iilbulpqbuknhdpmtrvm.supabase.co/functions/v1/family-stripe-events";
export function checkoutReadiness(input:Review) {
 const blockers:string[]=[];
 if(!input.completeLists)blockers.push("incomplete provider inventory");
 if(!input.account || input.account!==input.expectedAccount || !input.charges || !input.payouts ||
    input.cardPayments!=="active") blockers.push("account");
 for(const [name,amounts] of Object.entries(catalog)){
  const products=input.products.filter(p=>p.name===name && p.active && p.livemode);
  if(products.length!==1||products[0].tax_code!==courseTaxCode){
    blockers.push(name+" product");continue;
  }
  const prices=input.prices.filter(p=>p.active && p.livemode && p.product===products[0].id);
  for(const [index,interval] of ["month","year"].entries()){
    const matching=prices.filter(p=>p.recurring?.interval===interval);
    const p=matching[0];
    if(matching.length!==1 || !p.id || p.currency!=="usd" || p.unit_amount!==amounts[index] ||
       p.tax_behavior!=="exclusive" || p.billing_scheme!=="per_unit" ||
       p.recurring?.interval_count!==1 || p.recurring.usage_type!=="licensed")
      blockers.push(name+" "+interval);
  }
 }
 if(!input.taxActive)blockers.push("tax settings");
 // Repformed launch policy. Do not register or change collection from this review.
 if(!input.registrations.some(x=>x.livemode && x.status==="active" && x.country==="US" &&
   x.country_options.us?.type==="state_sales_tax" && x.country_options.us.state==="TX"))
   blockers.push("Texas registration in Stripe");
 if(!input.webhooks.some(x=>x.livemode && x.status==="enabled" && x.url===webhook &&
   events.every(e=>x.enabled_events.includes(e)||x.enabled_events.includes("*"))))
   blockers.push("subscription webhook");
 if(!input.portals.some(x=>x.livemode && x.active && x.login_page?.enabled===false &&
    x.features.invoice_history.enabled && x.features.payment_method_update.enabled &&
    !x.features.subscription_update.enabled && x.features.subscription_cancel.enabled &&
    x.features.subscription_cancel.mode==="at_period_end"))blockers.push("family billing portal");
 if(!input.verifiedCheckout)blockers.push("checkout service");
 if(!input.verifiedFulfillment)blockers.push("verified paid access and revocation");
 if(!input.verifiedParentFlow)blockers.push("parent verification");
 return blockers;
}
