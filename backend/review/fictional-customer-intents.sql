create function public.fictional_customer_intents(customer_ref text)
returns uuid[] language sql stable security definer set search_path='' as $$
 select coalesce(array_agg(i.intent_id),'{}'::uuid[])
 from paid_iq_staging.initial_receipts i join paid_iq_staging.windows w on w.intent=i.intent_id
 where i.customer_id=customer_ref and not w.closed
$$;
revoke all on function public.fictional_customer_intents(text) from public,anon,authenticated;
grant execute on function public.fictional_customer_intents(text) to service_role;
