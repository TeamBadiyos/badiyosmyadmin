CREATE FUNCTION public.staff_customer_map_pins(_staff_uid uuid,_city_id uuid DEFAULT NULL,_south numeric DEFAULT -90,_west numeric DEFAULT -180,_north numeric DEFAULT 90,_east numeric DEFAULT 180,_cursor text DEFAULT '') RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE s public.staff_users; cities_ uuid[]; zones_ uuid[]; result_ jsonb;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Server only' USING ERRCODE='42501'; END IF;
 SELECT * INTO s FROM public.staff_users WHERE auth_user_id=_staff_uid AND status='active' AND role IN ('super_admin','ops_manager','area_partner');
 IF s.id IS NULL THEN RAISE EXCEPTION 'Active staff only' USING ERRCODE='42501'; END IF;
 IF _south IS NULL OR _north IS NULL OR _west IS NULL OR _east IS NULL OR _south < -90 OR _north > 90 OR _west < -180 OR _east > 180 OR _south>_north THEN RAISE EXCEPTION 'Invalid map bounds'; END IF;
 SELECT array_agg(DISTINCT z) INTO zones_ FROM (SELECT s.zone_id z WHERE s.zone_id IS NOT NULL UNION SELECT sz.zone_id FROM public.staff_user_zones sz WHERE sz.staff_user_id=s.id) x;
 SELECT array_agg(city_id) INTO cities_ FROM public.staff_city_access WHERE staff_user_id=s.id;
 IF cities_ IS NULL THEN
 IF s.role IN ('super_admin','ops_manager') THEN SELECT array_agg(id) INTO cities_ FROM public.cities;
 ELSE SELECT array_agg(DISTINCT city_id) INTO cities_ FROM public.zones WHERE id=ANY(coalesce(zones_,ARRAY[]::uuid[])); END IF; END IF;
 IF _city_id IS NOT NULL AND NOT (_city_id=ANY(coalesce(cities_,ARRAY[]::uuid[]))) THEN RAISE EXCEPTION 'City unavailable' USING ERRCODE='42501'; END IF;
 WITH orders_ AS MATERIALIZED (
 SELECT b.user_id,b.city_id,coalesce(b.booking_lat,a.latitude) lat,coalesce(b.booking_lng,a.longitude) lng FROM public.bookings b LEFT JOIN public.addresses a ON a.id=b.address_id AND a.user_id=b.user_id WHERE b.city_id=ANY(cities_)
 UNION ALL SELECT m.user_id,m.city_id,coalesce(m.delivery_lat,a.latitude),coalesce(m.delivery_lng,a.longitude) FROM public.merchant_orders m LEFT JOIN public.addresses a ON a.id=m.address_id AND a.user_id=m.user_id WHERE m.city_id=ANY(cities_)
 UNION ALL SELECT c.customer_id,c.city_id,c.pickup_lat,c.pickup_lng FROM public.courier_orders c WHERE c.city_id=ANY(cities_) AND c.merchant_order_id IS NULL AND c.store_order_id IS NULL
 ), scoped_ AS MATERIALIZED (
 SELECT o.* FROM orders_ o WHERE (_city_id IS NULL OR o.city_id=_city_id) AND o.user_id IS NOT NULL AND (s.role<>'area_partner' OR EXISTS(SELECT 1 FROM public.zones z WHERE z.id=ANY(zones_) AND z.city_id=o.city_id AND extensions.ST_Covers(z.geom::extensions.geometry,extensions.ST_SetSRID(extensions.ST_MakePoint(o.lng::double precision,o.lat::double precision),4326))))
 ), counts_ AS (SELECT user_id,count(*) count_ FROM scoped_ GROUP BY user_id), locations_ AS (
 SELECT DISTINCT user_id,lat,lng FROM scoped_ WHERE lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180
 AND lat BETWEEN _south AND _north AND (CASE WHEN _west<=_east THEN lng BETWEEN _west AND _east ELSE lng>=_west OR lng<=_east END)
 ), pins_ AS (
 SELECT l.user_id::text||':'||l.lat::text||':'||l.lng::text id,l.lat,l.lng,u.full_name,CASE WHEN s.role='area_partner' THEN public.mask_phone(u.phone) ELSE u.phone END phone,c.count_ booking_count FROM locations_ l JOIN public.users u ON u.id=l.user_id JOIN counts_ c ON c.user_id=l.user_id
 ), page_ AS (SELECT * FROM pins_ WHERE id>coalesce(_cursor,'') ORDER BY id LIMIT 1001), shown_ AS (SELECT * FROM page_ ORDER BY id LIMIT 1000)
 SELECT jsonb_build_object('pins',coalesce((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id) FROM shown_ p),'[]'::jsonb),'nextCursor',CASE WHEN (SELECT count(*) FROM page_)>1000 THEN (SELECT max(id) FROM shown_) ELSE NULL END) INTO result_;
 RETURN result_;
END $$;
REVOKE ALL ON FUNCTION public.staff_customer_map_pins(uuid,uuid,numeric,numeric,numeric,numeric,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.staff_customer_map_pins(uuid,uuid,numeric,numeric,numeric,numeric,text) TO service_role;
DROP POLICY "Ops Managers read Lucky Draw coupon status" ON public.lucky_draw_coupon_awards;
ALTER POLICY reward_read ON public.lucky_draw_coupon_awards USING ((user_id=(select auth.uid())) OR (select public.is_super_admin_user()) OR (select public.is_active_staff(auth.uid(),ARRAY['ops_manager'])));