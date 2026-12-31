CREATE SCHEMA analytics;
REVOKE ALL ON SCHEMA analytics FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA analytics TO authenticated;

CREATE VIEW analytics.orders_v WITH (security_invoker=true, security_barrier=true) AS
SELECT b.id, b.created_at, b.user_id AS customer_id, b.assigned_expert_id AS expert_id, b.city_id, b.zone_id,
 CASE WHEN c.slug LIKE 'solar-cleaning%' THEN 'solar' WHEN c.slug='car-bike-wash' THEN 'wash' ELSE 'clean' END AS service,
 CASE WHEN b.status IN ('accepted','confirmed','expert_assigned','on_the_way','arrived','in_progress','completed','cancelled') THEN b.status ELSE 'other' END AS status,
 b.service_duration_minutes/60.0 AS hours, coalesce(b.price,0) AS price, coalesce(b.discount_amount,0) AS discount, coalesce(b.gst_amount,0)+coalesce(b.travel_fee_gst,0) AS gst, coalesce(b.total_amount,0) AS total,
 coalesce(b.travel_fee,0) AS ancillary_revenue, (b.coupon_id IS NOT NULL) AS coupon_used,
 CASE WHEN b.razorpay_payment_id IS NOT NULL THEN 'online' WHEN b.paid_at IS NOT NULL OR b.total_amount=0 THEN 'wallet_or_free' ELSE 'unknown' END AS payment_method,
 (b.paid_at IS NOT NULL OR b.razorpay_payment_id IS NOT NULL OR b.total_amount=0) AS paid,
 b.expert_assigned_at AS assigned_at,b.on_the_way_at,b.arrived_at,b.started_at,
 CASE WHEN b.status='completed' THEN b.updated_at END AS completed_at,b.cancelled_at,
 CASE WHEN b.cancellation_reason IS NULL THEN 'unspecified' WHEN lower(b.cancellation_reason) LIKE '%expert%' THEN 'expert_unavailable' WHEN lower(b.cancellation_reason) LIKE '%customer%' THEN 'customer_request' WHEN lower(b.cancellation_reason) LIKE '%payment%' THEN 'payment' WHEN lower(b.cancellation_reason) LIKE '%timeout%' OR lower(b.cancellation_reason) LIKE '%accept%' THEN 'timeout' ELSE 'other' END AS cancel_reason,
 CASE WHEN b.cancelled_by IN ('customer','staff','expert','system','auto') THEN b.cancelled_by ELSE 'other' END AS cancelled_by,
 b.slot_type='now' AS is_instant,
 CASE WHEN b.slot_type='now' THEN b.created_at WHEN b.scheduled_date IS NOT NULL AND b.scheduled_time_slot ~ '^([1-9]|1[0-2])(:[0-5][0-9])? (AM|PM)' THEN (b.scheduled_date + to_timestamp(substring(b.scheduled_time_slot FROM '^(([1-9]|1[0-2])(:[0-5][0-9])? (AM|PM))'),CASE WHEN split_part(b.scheduled_time_slot,' ',1) LIKE '%:%' THEN 'HH12:MI AM' ELSE 'HH12 AM' END)::time) AT TIME ZONE 'Asia/Kolkata' END AS scheduled_at,
 b.rating,coalesce(b.refund_amount,0) AS refund_amount,
 CASE WHEN b.refund_status IN ('pending','processing','refunded','failed') THEN b.refund_status ELSE 'none' END AS refund_status,
 b.snapshot_expert_payout AS expert_payout,b.snapshot_partner_payout AS partner_payout
FROM public.bookings b LEFT JOIN public.service_categories c ON c.id=b.service_category_id
WHERE b.deleted_at IS NULL AND NOT coalesce(b.is_training,false)
 AND public.is_active_staff(auth.uid(),ARRAY['super_admin','ops_manager','area_partner'])
 AND b.city_id=ANY(public.staff_allowed_city_ids())
 AND (public.staff_role()<>'area_partner' OR b.zone_id=ANY(public.staff_my_zone_ids()))
UNION ALL
SELECT o.id,o.created_at,o.user_id,NULL::uuid,o.city_id,m.zone_id,CASE WHEN m.service_type='food' THEN 'food' ELSE 'store' END,
 CASE WHEN o.status IN ('placed','accepted','ready','picked_up','delivered','completed','cancelled','rejected') THEN o.status ELSE 'other' END,
 NULL::numeric,coalesce(o.items_total,o.item_total,0),coalesce(o.coupon_discount,0),coalesce(o.gst_items,0)+coalesce(o.gst_delivery,0)+coalesce(o.gst_platform,0),coalesce(o.total_amount,o.total_payable,0),coalesce(o.delivery_fee,0)+coalesce(o.platform_fee,0),o.coupon_code IS NOT NULL,
 CASE WHEN o.payment_mode IN ('online','wallet','cash','cod') THEN o.payment_mode ELSE 'unknown' END,o.payment_status='paid',o.accepted_at,NULL::timestamptz,NULL::timestamptz,NULL::timestamptz,o.delivered_at,o.cancelled_at,
 CASE WHEN o.cancel_reason IS NULL AND o.reject_reason IS NULL THEN 'unspecified' ELSE 'other' END,'other',false,NULL::timestamptz,NULL::integer,coalesce(o.refund_amount,0),
 CASE WHEN o.refund_status IN ('pending','processing','refunded','failed') THEN o.refund_status ELSE 'none' END,o.rider_share_amount,NULL::numeric
FROM public.merchant_orders o JOIN public.merchants m ON m.id=o.merchant_id
WHERE NOT coalesce(o.is_training,false) AND public.is_active_staff(auth.uid(),ARRAY['super_admin','ops_manager']) AND o.city_id=ANY(public.staff_allowed_city_ids())
UNION ALL
SELECT o.id,o.created_at,o.customer_id,o.assigned_expert_id,o.city_id,o.zone_id,'courier',
 CASE WHEN o.status IN ('pending','accepted','assigned','arrived_pickup','picked_up','in_transit','delivered','completed','cancelled') THEN o.status ELSE 'other' END,
 NULL::numeric,coalesce(o.base_amount,0)+coalesce(o.extra_fee,0)+coalesce(o.stops_fee,0),coalesce(o.discount_amount,0),coalesce(o.gst_amount,0),coalesce(o.total_amount,0),coalesce(o.platform_fee,0),o.coupon_id IS NOT NULL,
 CASE WHEN o.razorpay_payment_id IS NOT NULL THEN 'online' WHEN coalesce(o.wallet_amount,0)>0 THEN 'wallet' ELSE 'unknown' END,o.payment_status='paid',o.assigned_at,NULL::timestamptz,o.arrived_pickup_at,o.picked_up_at,coalesce(o.completed_at,o.delivered_at),o.cancelled_at,
 CASE WHEN o.cancel_reason_code IN ('customer_request','no_rider','timeout','payment_failed') THEN o.cancel_reason_code ELSE 'other' END,
 CASE WHEN o.cancelled_by IN ('customer','staff','expert','system','auto') THEN o.cancelled_by ELSE 'other' END,true,o.created_at,NULL::integer,coalesce(o.refund_amount,0),
 CASE WHEN o.refund_status IN ('pending','processing','refunded','failed') THEN o.refund_status ELSE 'none' END,NULL::numeric,NULL::numeric
FROM public.courier_orders o WHERE o.store_order_id IS NULL AND o.merchant_order_id IS NULL AND NOT coalesce(o.is_training,false)
 AND public.is_active_staff(auth.uid(),ARRAY['super_admin','ops_manager']) AND o.city_id=ANY(public.staff_allowed_city_ids());

CREATE VIEW analytics.bookings_v WITH (security_invoker=true,security_barrier=true) AS SELECT * FROM analytics.orders_v WHERE service IN ('clean','wash','solar');
CREATE VIEW analytics.store_food_orders_v WITH (security_invoker=true,security_barrier=true) AS SELECT * FROM analytics.orders_v WHERE service IN ('store','food');
CREATE VIEW analytics.parcel_orders_v WITH (security_invoker=true,security_barrier=true) AS SELECT * FROM analytics.orders_v WHERE service='courier';
CREATE VIEW analytics.customers_v WITH (security_invoker=true,security_barrier=true) AS
 SELECT o.customer_id,u.created_at AS signup_at,(u.referred_by IS NOT NULL AND u.referred_by<>'') AS referred,min(o.created_at) AS first_booking_at,max(o.created_at) AS last_booking_at,count(*) AS total_bookings,coalesce(sum(o.total) FILTER(WHERE o.paid),0) AS total_spend
 FROM analytics.orders_v o LEFT JOIN public.users u ON u.id=o.customer_id WHERE o.customer_id IS NOT NULL GROUP BY o.customer_id,u.created_at,u.referred_by;
CREATE VIEW analytics.experts_v WITH (security_invoker=true,security_barrier=true) AS
 SELECT e.id AS expert_id,e.city_id,e.zone_id,e.created_at AS joined_at,e.status='active' AS active,e.is_online,
 (SELECT array_agg(DISTINCT CASE WHEN c.slug LIKE 'solar-cleaning%' THEN 'solar' WHEN c.slug='car-bike-wash' THEN 'wash' WHEN c.slug IN ('courier-delivery','bulk-delivery') THEN 'courier' ELSE 'clean' END) FROM public.partner_skills s JOIN public.service_categories c ON c.id=s.service_category_id WHERE s.expert_id=e.id AND s.status='approved') AS skills
 FROM public.experts e WHERE public.is_active_staff(auth.uid(),ARRAY['super_admin','ops_manager','area_partner']) AND e.city_id=ANY(public.staff_allowed_city_ids()) AND (public.staff_role()<>'area_partner' OR EXISTS(SELECT 1 FROM public.expert_zones ez WHERE ez.expert_id=e.id AND ez.zone_id=ANY(public.staff_my_zone_ids())) OR e.zone_id=ANY(public.staff_my_zone_ids()));
CREATE VIEW analytics.support_v WITH (security_invoker=true,security_barrier=true) AS
 SELECT t.id,t.created_at,t.resolved_at,t.city_id,o.zone_id,o.service,
 CASE WHEN t.category IN ('booking','payment','service','app','other') THEN t.category ELSE 'other' END AS category,
 CASE WHEN t.status IN ('open','answered','resolved','closed') THEN t.status ELSE 'other' END AS status
 FROM public.support_tickets t LEFT JOIN analytics.orders_v o ON o.id=t.booking_id
 WHERE public.is_active_staff(auth.uid(),ARRAY['super_admin','ops_manager','area_partner']) AND t.city_id=ANY(public.staff_allowed_city_ids()) AND (public.staff_role()<>'area_partner' OR o.zone_id=ANY(public.staff_my_zone_ids()));
CREATE VIEW analytics.wallet_ledger_v WITH (security_invoker=true,security_barrier=true) AS
 SELECT l.id,l.effective_at,l.amount,CASE WHEN l.type IN ('credit','debit') THEN l.type ELSE 'other' END AS type,
 CASE WHEN l.wallet_type IN ('earnings','delivery') THEN l.wallet_type ELSE 'other' END AS wallet_type,
 CASE WHEN l.owner_type IN ('expert','merchant') THEN l.owner_type ELSE 'other' END AS owner_type,
 coalesce(e.city_id,m.city_id) AS city_id,coalesce(e.zone_id,m.zone_id) AS zone_id
 FROM public.wallet_ledger l LEFT JOIN analytics.experts_v e ON l.owner_type='expert' AND l.owner_id=e.expert_id LEFT JOIN public.merchants m ON l.owner_type='merchant' AND l.owner_id=m.id AND public.staff_role() IN ('super_admin','ops_manager')
 WHERE public.is_active_staff(auth.uid(),ARRAY['super_admin','ops_manager','area_partner']) AND coalesce(e.city_id,m.city_id)=ANY(public.staff_allowed_city_ids()) AND (public.staff_role()<>'area_partner' OR e.zone_id=ANY(public.staff_my_zone_ids()));
CREATE VIEW analytics.broadcasts_v WITH (security_invoker=true,security_barrier=true) AS
 SELECT r.id,r.broadcast_id,r.sent_at,r.booked_at,o.city_id,o.zone_id,o.service,r.status='sent' AS sent,r.booking_id IS NOT NULL AS attributed
 FROM public.wa_broadcast_recipients r JOIN analytics.orders_v o ON o.id=r.booking_id
 WHERE public.is_active_staff(auth.uid(),ARRAY['super_admin','ops_manager']);
CREATE VIEW analytics.lucky_draw_v WITH (security_invoker=true,security_barrier=true) AS
 SELECT c.id,c.created_at,c.winners_published,(SELECT count(*) FROM public.lucky_draw_prizes p WHERE p.campaign_id=c.id) AS prize_types,(SELECT coalesce(sum(p.quantity),0) FROM public.lucky_draw_prizes p WHERE p.campaign_id=c.id) AS prizes,(SELECT count(*) FROM public.lucky_draw_winners w WHERE w.campaign_id=c.id) AS winners
 FROM public.lucky_draw_campaigns c WHERE public.is_active_staff(auth.uid(),ARRAY['super_admin','ops_manager']);
GRANT SELECT ON ALL TABLES IN SCHEMA analytics TO authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA analytics FROM anon, PUBLIC;

CREATE TABLE public.mcp_access_log(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),tool_name text NOT NULL,outcome text NOT NULL,row_count integer NOT NULL DEFAULT 0);
GRANT SELECT ON public.mcp_access_log TO authenticated;
GRANT ALL ON public.mcp_access_log TO service_role;
ALTER TABLE public.mcp_access_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY mcp_log_super_admin_read ON public.mcp_access_log FOR SELECT TO authenticated USING(public.is_active_staff(auth.uid(),ARRAY['super_admin']));
CREATE FUNCTION public.mcp_log_call(_tool text,_outcome text,_rows integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT public.is_active_staff(auth.uid(),ARRAY['super_admin','ops_manager','area_partner']) THEN RAISE EXCEPTION 'Staff access required' USING ERRCODE='42501'; END IF;
 IF _tool NOT IN ('get_overview','get_bookings_trend','get_customer_metrics','get_expert_metrics','get_ops_sla','get_finance','get_marketing','get_cancellations','get_support','list_available_reports') OR _outcome NOT IN ('started','success','error') OR _rows IS NULL OR _rows<0 OR _rows>500 THEN RAISE EXCEPTION 'Invalid call metadata'; END IF;
 INSERT INTO public.mcp_access_log(tool_name,outcome,row_count) VALUES(_tool,_outcome,_rows);
END; $$;
REVOKE ALL ON FUNCTION public.mcp_log_call(text,text,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.mcp_log_call(text,text,integer) TO authenticated;

CREATE FUNCTION public.mcp_analytics_report(_report text,_from date,_to date,_city uuid DEFAULT NULL,_service text DEFAULT NULL,_zone uuid DEFAULT NULL,_group text DEFAULT 'day') RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path=public,analytics SET statement_timeout='10s' AS $$
DECLARE result jsonb; a timestamptz; z timestamptz; days integer; global_scope boolean;
BEGIN
 IF NOT public.is_active_staff(auth.uid(),ARRAY['super_admin','ops_manager','area_partner']) THEN RAISE EXCEPTION 'Staff access required' USING ERRCODE='42501'; END IF;
 IF _from IS NULL OR _to IS NULL OR _from>_to OR _to-_from>365 THEN RAISE EXCEPTION 'Invalid date range (maximum 366 days)'; END IF;
 IF _city IS NOT NULL AND NOT (_city=ANY(public.staff_allowed_city_ids())) THEN RAISE EXCEPTION 'City not allowed' USING ERRCODE='42501'; END IF;
 IF _zone IS NOT NULL AND (public.staff_role()='area_partner' AND NOT(_zone=ANY(public.staff_my_zone_ids())) OR NOT EXISTS(SELECT 1 FROM public.zones zz WHERE zz.id=_zone AND zz.city_id=ANY(public.staff_allowed_city_ids()))) THEN RAISE EXCEPTION 'Zone not allowed' USING ERRCODE='42501'; END IF;
 IF _service IS NOT NULL AND _service NOT IN ('clean','wash','solar','store','food','courier') THEN RAISE EXCEPTION 'Unknown service'; END IF;
 IF _group NOT IN ('day','week','hour','weekday','service','area') THEN RAISE EXCEPTION 'Unknown grouping'; END IF;
 a:=_from::timestamp AT TIME ZONE 'Asia/Kolkata'; z:=(_to+1)::timestamp AT TIME ZONE 'Asia/Kolkata'; days:=_to-_from+1;
 global_scope:=public.staff_role() IN ('super_admin','ops_manager') AND _city IS NULL AND _zone IS NULL AND _service IS NULL AND public.cc_visible_cities() IS NULL AND NOT EXISTS(SELECT 1 FROM public.cities c WHERE NOT(c.id=ANY(public.staff_allowed_city_ids())));
 IF _report='get_overview' THEN
 WITH base AS (SELECT o.*,CASE WHEN o.created_at>=a THEN 'current' ELSE 'previous' END AS period FROM analytics.orders_v o WHERE o.created_at>=a-days*interval '1 day' AND o.created_at<z AND (_city IS NULL OR o.city_id=_city) AND (_zone IS NULL OR o.zone_id=_zone) AND (_service IS NULL OR o.service=_service)), agg AS (
 SELECT period,count(*) AS bookings,coalesce(sum(total) FILTER(WHERE paid),0) AS gmv,coalesce(sum(price-discount+ancillary_revenue) FILTER(WHERE paid),0) AS net_revenue,coalesce(avg(total) FILTER(WHERE paid),0) AS aov,count(DISTINCT customer_id) AS customers,count(DISTINCT expert_id) AS working_experts,round(100.0*count(*) FILTER(WHERE status IN ('cancelled','rejected'))/nullif(count(*),0),2) AS cancellation_percent,
 count(DISTINCT customer_id) FILTER(WHERE NOT EXISTS(SELECT 1 FROM analytics.orders_v old WHERE old.customer_id=base.customer_id AND old.created_at<CASE WHEN base.period='current' THEN a ELSE a-days*interval '1 day' END AND (_city IS NULL OR old.city_id=_city) AND (_zone IS NULL OR old.zone_id=_zone) AND (_service IS NULL OR old.service=_service))) AS new_customers
 FROM base GROUP BY period)
 SELECT jsonb_build_object('periods',coalesce(jsonb_agg(to_jsonb(agg)||jsonb_build_object('repeat_customers',customers-new_customers)),'[]'::jsonb),'active_experts',(SELECT count(*) FROM analytics.experts_v e WHERE e.active AND (_city IS NULL OR e.city_id=_city) AND (_zone IS NULL OR e.zone_id=_zone) AND (_service IS NULL OR _service=ANY(e.skills)))) INTO result FROM agg;
 ELSIF _report='get_bookings_trend' THEN
 SELECT jsonb_build_object('rows',coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb)) INTO result FROM (SELECT CASE _group WHEN 'day' THEN to_char(o.created_at AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD') WHEN 'week' THEN to_char(date_trunc('week',o.created_at AT TIME ZONE 'Asia/Kolkata'),'YYYY-MM-DD') WHEN 'hour' THEN to_char(o.created_at AT TIME ZONE 'Asia/Kolkata','HH24') WHEN 'weekday' THEN to_char(o.created_at AT TIME ZONE 'Asia/Kolkata','ID') WHEN 'service' THEN o.service ELSE coalesce(zz.name,'Unknown area') END AS bucket,count(*) AS bookings,coalesce(sum(o.total) FILTER(WHERE o.paid),0) AS gmv FROM analytics.orders_v o LEFT JOIN public.zones zz ON zz.id=o.zone_id WHERE o.created_at>=a AND o.created_at<z AND (_city IS NULL OR o.city_id=_city) AND (_zone IS NULL OR o.zone_id=_zone) AND (_service IS NULL OR o.service=_service) GROUP BY 1 ORDER BY 1 LIMIT 500) t;
 ELSIF _report='get_customer_metrics' THEN
 WITH scoped AS (SELECT o.customer_id,min(o.created_at) AS first_at,max(o.created_at) AS last_at,count(*) FILTER(WHERE o.created_at>=a AND o.created_at<z) AS jobs FROM analytics.orders_v o WHERE o.created_at<z AND (_city IS NULL OR o.city_id=_city) AND (_zone IS NULL OR o.zone_id=_zone) AND (_service IS NULL OR o.service=_service) GROUP BY o.customer_id)
 SELECT jsonb_build_object('customers',count(*) FILTER(WHERE jobs>0),'new',count(*) FILTER(WHERE first_at>=a),'repeat',count(*) FILTER(WHERE jobs>0 AND first_at<a),'repeat_rate_percent',round(100.0*count(*) FILTER(WHERE jobs>0 AND first_at<a)/nullif(count(*) FILTER(WHERE jobs>0),0),2),'churned_30_days',count(*) FILTER(WHERE last_at<z-interval '30 days')) INTO result FROM scoped;
 WITH co AS (SELECT DISTINCT o.customer_id,to_char(c.signup_at AT TIME ZONE 'Asia/Kolkata','YYYY-MM') AS signup_month,to_char(o.created_at AT TIME ZONE 'Asia/Kolkata','YYYY-MM') AS activity_month FROM analytics.orders_v o JOIN analytics.customers_v c ON c.customer_id=o.customer_id WHERE c.signup_at IS NOT NULL AND o.created_at>=a AND o.created_at<z AND (_city IS NULL OR o.city_id=_city) AND (_zone IS NULL OR o.zone_id=_zone) AND (_service IS NULL OR o.service=_service)), cohorts AS (SELECT signup_month,activity_month,count(*) AS active_customers,(SELECT count(*) FROM analytics.customers_v c WHERE to_char(c.signup_at AT TIME ZONE 'Asia/Kolkata','YYYY-MM')=co.signup_month AND EXISTS(SELECT 1 FROM analytics.orders_v o WHERE o.customer_id=c.customer_id AND (_city IS NULL OR o.city_id=_city) AND (_zone IS NULL OR o.zone_id=_zone) AND (_service IS NULL OR o.service=_service))) AS cohort_customers FROM co GROUP BY 1,2 ORDER BY 1,2 LIMIT 400)
 SELECT result||jsonb_build_object('cohorts',coalesce(jsonb_agg(to_jsonb(cohorts)||jsonb_build_object('retention_percent',round(100.0*active_customers/nullif(cohort_customers,0),2))),'[]'::jsonb),'signup_scope','Customers with an accessible order only; unbooked signups have no city/zone attribution. Signup cohorts unavailable where profile RLS denies access.') INTO result FROM cohorts;
 SELECT result||jsonb_build_object('top_areas',coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb)) INTO result FROM (SELECT coalesce(zz.name,'Unknown area') AS area,count(DISTINCT o.customer_id) AS customers FROM analytics.orders_v o LEFT JOIN public.zones zz ON zz.id=o.zone_id WHERE o.created_at>=a AND o.created_at<z AND (_city IS NULL OR o.city_id=_city) AND (_zone IS NULL OR o.zone_id=_zone) AND (_service IS NULL OR o.service=_service) GROUP BY 1 ORDER BY 2 DESC LIMIT 20) t;
 ELSIF _report='get_expert_metrics' THEN
 SELECT jsonb_build_object('rows',coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb),'online_hours',NULL,'utilisation',NULL,'note','Historical online hours and no-show events are not tracked in these sources. Earnings are order payout snapshots, not settlement transfers.') INTO result FROM (SELECT o.expert_id,count(*) AS jobs,count(*) FILTER(WHERE o.status IN ('completed','delivered')) AS completed_jobs,coalesce(sum(o.hours) FILTER(WHERE o.status='completed'),0) AS hours,sum(o.expert_payout) FILTER(WHERE o.status IN ('completed','delivered')) AS earnings,count(*) FILTER(WHERE o.status IN ('cancelled','rejected')) AS cancellations,avg(o.rating) AS rating,NULL::integer AS no_shows FROM analytics.orders_v o WHERE o.expert_id IS NOT NULL AND o.created_at>=a AND o.created_at<z AND (_city IS NULL OR o.city_id=_city) AND (_zone IS NULL OR o.zone_id=_zone) AND (_service IS NULL OR o.service=_service) GROUP BY 1 ORDER BY 2 DESC,1 LIMIT 500) t;
 ELSIF _report='get_ops_sla' THEN
 WITH scoped AS (SELECT * FROM analytics.orders_v o WHERE o.created_at>=a AND o.created_at<z AND (_city IS NULL OR o.city_id=_city) AND (_zone IS NULL OR o.zone_id=_zone) AND (_service IS NULL OR o.service=_service)) SELECT jsonb_build_object('time_to_assign_minutes',avg(extract(epoch FROM assigned_at-created_at)/60) FILTER(WHERE assigned_at>=created_at),'time_to_arrive_minutes',avg(extract(epoch FROM arrived_at-created_at)/60) FILTER(WHERE arrived_at>=created_at AND is_instant),'instant_30_minute_promise_percent',100.0*count(*) FILTER(WHERE arrived_at<=created_at+interval '30 minutes' AND arrived_at>=created_at AND is_instant)/nullif(count(*) FILTER(WHERE arrived_at>=created_at AND is_instant),0),'arrival_sample',count(*) FILTER(WHERE arrived_at>=created_at AND is_instant),'on_time_percent',100.0*count(*) FILTER(WHERE arrived_at<=scheduled_at AND NOT is_instant)/nullif(count(*) FILTER(WHERE arrived_at IS NOT NULL AND scheduled_at IS NOT NULL AND NOT is_instant),0),'note','Parcel arrival is pickup arrival. Store/Food have no arrival timestamp. Scheduled arrival is compared with slot start; missing timestamps are excluded.') INTO result FROM scoped;
 SELECT result||jsonb_build_object('delays',coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb)) INTO result FROM (SELECT coalesce(zz.name,'Unknown area') AS area,to_char(o.created_at AT TIME ZONE 'Asia/Kolkata','HH24') AS hour,count(*) AS sample,avg(extract(epoch FROM o.arrived_at-o.scheduled_at)/60) AS average_delay_minutes FROM analytics.orders_v o LEFT JOIN public.zones zz ON zz.id=o.zone_id WHERE o.created_at>=a AND o.created_at<z AND o.arrived_at IS NOT NULL AND o.scheduled_at IS NOT NULL AND o.arrived_at>o.scheduled_at AND (_city IS NULL OR o.city_id=_city) AND (_zone IS NULL OR o.zone_id=_zone) AND (_service IS NULL OR o.service=_service) GROUP BY 1,2 ORDER BY 3 DESC LIMIT 500) t;
 ELSIF _report='get_finance' THEN
 SELECT jsonb_build_object('gmv',coalesce(sum(o.total) FILTER(WHERE o.paid),0),'net_sales_before_gst',coalesce(sum(o.price-o.discount+o.ancillary_revenue) FILTER(WHERE o.paid),0),'gst',coalesce(sum(o.gst) FILTER(WHERE o.paid),0),'discounts',coalesce(sum(o.discount) FILTER(WHERE o.paid),0),'coupon_cost',coalesce(sum(o.discount) FILTER(WHERE o.paid AND o.coupon_used),0),'refunds_completed',coalesce(sum(o.refund_amount) FILTER(WHERE o.refund_status='refunded'),0),'refunds_pending',coalesce(sum(o.refund_amount) FILTER(WHERE o.refund_status IN ('pending','processing')),0),'expert_payout_snapshots',sum(o.expert_payout) FILTER(WHERE o.status IN ('completed','delivered')),'partner_payout_snapshots',sum(o.partner_payout) FILTER(WHERE o.status IN ('completed','delivered')),'margin',NULL,'note','Net sales is not HQ profit. Courier payout snapshots and operating costs are unavailable here; margin is not fabricated. Refunds are grouped by order creation date.') INTO result FROM analytics.orders_v o WHERE o.created_at>=a AND o.created_at<z AND (_city IS NULL OR o.city_id=_city) AND (_zone IS NULL OR o.zone_id=_zone) AND (_service IS NULL OR o.service=_service);
 SELECT result||jsonb_build_object('wallet_movements',coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb)) INTO result FROM (SELECT l.owner_type,l.wallet_type,l.type,sum(l.amount) AS amount,count(*) AS entries FROM analytics.wallet_ledger_v l WHERE l.effective_at>=a AND l.effective_at<z AND (_city IS NULL OR l.city_id=_city) AND (_zone IS NULL OR l.zone_id=_zone) AND (_service IS NULL OR EXISTS(SELECT 1 FROM analytics.orders_v o WHERE o.service=_service AND o.city_id=l.city_id AND o.zone_id IS NOT DISTINCT FROM l.zone_id)) GROUP BY 1,2,3) t;
 SELECT result||jsonb_build_object('gateway_fees',coalesce(sum(g.fee),0),'gateway_fee_tax',coalesce(sum(g.tax),0),'gateway_note','Settled fees matched to accessible orders; unsettled fees are not included.') INTO result FROM public.gateway_settlement_items g WHERE EXISTS(SELECT 1 FROM analytics.orders_v o LEFT JOIN public.bookings b ON b.id=o.id LEFT JOIN public.merchant_orders m ON m.id=o.id LEFT JOIN public.courier_orders c ON c.id=o.id WHERE g.entity_id=coalesce(b.razorpay_payment_id,m.razorpay_payment_id,c.razorpay_payment_id) AND o.created_at>=a AND o.created_at<z AND (_city IS NULL OR o.city_id=_city) AND (_zone IS NULL OR o.zone_id=_zone) AND (_service IS NULL OR o.service=_service));
 ELSIF _report='get_marketing' THEN
 SELECT jsonb_build_object('signups_by_day',coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb),'signup_scope','Booked customers only; unbooked signups have no city/zone attribution.') INTO result FROM (SELECT to_char(c.signup_at AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD') AS day,count(*) AS signups,count(*) FILTER(WHERE c.referred) AS referred FROM analytics.customers_v c WHERE c.signup_at>=a AND c.signup_at<z AND EXISTS(SELECT 1 FROM analytics.orders_v o WHERE o.customer_id=c.customer_id AND (_city IS NULL OR o.city_id=_city) AND (_zone IS NULL OR o.zone_id=_zone) AND (_service IS NULL OR o.service=_service)) GROUP BY 1 ORDER BY 1 LIMIT 366) t;
 SELECT result||jsonb_build_object('coupon_orders',count(*) FILTER(WHERE o.coupon_used),'coupon_discount',coalesce(sum(o.discount) FILTER(WHERE o.coupon_used),0)) INTO result FROM analytics.orders_v o WHERE o.created_at>=a AND o.created_at<z AND (_city IS NULL OR o.city_id=_city) AND (_zone IS NULL OR o.zone_id=_zone) AND (_service IS NULL OR o.service=_service);
 SELECT result||jsonb_build_object('attributed_broadcast_sends',count(*) FILTER(WHERE b.sent),'broadcast_bookings',count(*) FILTER(WHERE b.attributed),'broadcast_scope','Only recipients attributed to an accessible order; unlinked sends/clicks cannot be city/zone scoped.') INTO result FROM analytics.broadcasts_v b WHERE coalesce(b.booked_at,b.sent_at)>=a AND coalesce(b.booked_at,b.sent_at)<z AND (_city IS NULL OR b.city_id=_city) AND (_zone IS NULL OR b.zone_id=_zone) AND (_service IS NULL OR b.service=_service);
 IF global_scope THEN
 SELECT result||jsonb_build_object('broadcast_sends',(SELECT count(*) FROM public.wa_broadcast_recipients r WHERE r.sent_at>=a AND r.sent_at<z),'broadcast_clicks',(SELECT count(*) FROM public.wa_link_clicks c WHERE c.clicked_at>=a AND c.clicked_at<z),'lucky_draw',(SELECT coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) FROM (SELECT * FROM analytics.lucky_draw_v WHERE created_at>=a AND created_at<z ORDER BY created_at LIMIT 100) t)) INTO result;
 ELSE result:=result||jsonb_build_object('broadcast_sends',NULL,'broadcast_clicks',NULL,'lucky_draw',NULL,'global_marketing_note','Unattributed sends, clicks and global campaigns are available only to unrestricted staff with no city/service/zone filter.'); END IF;
 ELSIF _report='get_cancellations' THEN
 SELECT jsonb_build_object('rows',coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb),'note','Reasons and actors are normalized categories; free-text reasons are never returned.') INTO result FROM (SELECT o.cancel_reason,o.cancelled_by,o.service,to_char(o.created_at AT TIME ZONE 'Asia/Kolkata','HH24') AS hour,count(*) AS cancellations FROM analytics.orders_v o WHERE o.status IN ('cancelled','rejected') AND o.created_at>=a AND o.created_at<z AND (_city IS NULL OR o.city_id=_city) AND (_zone IS NULL OR o.zone_id=_zone) AND (_service IS NULL OR o.service=_service) GROUP BY 1,2,3,4 ORDER BY 5 DESC LIMIT 500) t;
 ELSIF _report='get_support' THEN
 SELECT jsonb_build_object('rows',coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb),'note','No subject, message, notes or contact information is returned; unlinked tickets are excluded for area partners and service filters.') INTO result FROM (SELECT s.category,s.status,count(*) AS tickets,avg(extract(epoch FROM s.resolved_at-s.created_at)/3600) FILTER(WHERE s.resolved_at>=s.created_at) AS resolution_hours FROM analytics.support_v s WHERE s.created_at>=a AND s.created_at<z AND (_city IS NULL OR s.city_id=_city) AND (_zone IS NULL OR s.zone_id=_zone) AND (_service IS NULL OR s.service=_service) GROUP BY 1,2 ORDER BY 1,2 LIMIT 100) t;
 ELSE RAISE EXCEPTION 'Unknown report'; END IF;
 RETURN jsonb_build_object('report',_report,'from',_from,'to',_to,'timezone','Asia/Kolkata','currency','INR','scope','Existing RLS plus staff allowed cities/zones; current Command Center city selection still applies.','data',result);
END; $$;
REVOKE ALL ON FUNCTION public.mcp_analytics_report(text,date,date,uuid,text,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.mcp_analytics_report(text,date,date,uuid,text,uuid,text) TO authenticated;
