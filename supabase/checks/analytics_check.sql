-- ─────────────────────────────────────────────────────────────────────────────
--  ANALYTICS CROSS-CHECK — recomputes the Analytics page numbers straight from
--  the database, for every agency (owner + active team), so the page can be
--  compared with an independent calculation. Read-only; safe to run anytime.
--
--  Change the period in the first line (days). Compare each row with
--  Analitika → same period, signed in as that agency's owner.
-- ─────────────────────────────────────────────────────────────────────────────
WITH params AS (SELECT 90 AS days),
agencies AS (
  SELECT p.id AS owner_id, u.email, p.agency_name, p.plan_tier
    FROM public.agency_profiles p
    JOIN auth.users u ON u.id = p.id
   WHERE NOT EXISTS (SELECT 1 FROM public.agency_members m WHERE m.member_user_id = p.id AND m.status = 'active')
),
team AS (
  SELECT owner_id, owner_id AS user_id FROM agencies
  UNION
  SELECT m.owner_id, m.member_user_id FROM public.agency_members m
   WHERE m.status = 'active' AND m.member_user_id IS NOT NULL
),
o AS (
  SELECT t.owner_id, x.*,
         (x.status = 'selected')                                         AS is_sold,
         -- price: chosen hotel, else cheapest AZN hotel (currency missing = AZN)
         COALESCE(
           (SELECT (h->>'price')::numeric FROM jsonb_array_elements(x.hotels) h
             WHERE h->>'name' = x.selected_hotel AND COALESCE(h->>'currency','AZN') = 'AZN'
               AND (h->>'price')::numeric > 0 LIMIT 1),
           (SELECT min((h->>'price')::numeric) FROM jsonb_array_elements(x.hotels) h
             WHERE COALESCE(h->>'currency','AZN') = 'AZN' AND (h->>'price')::numeric > 0)
         )                                                                AS price_azn
    FROM team t
    JOIN public.offers x ON x.agency_id = t.user_id
   WHERE x.created_at >= now() - make_interval(days => (SELECT days FROM params))
)
SELECT a.email,
       a.plan_tier,
       count(o.id)                                                                  AS sent,
       count(o.id) FILTER (WHERE o.views_count > 0)                                 AS viewed,
       round(100.0 * count(o.id) FILTER (WHERE o.views_count > 0) / NULLIF(count(o.id),0)) AS viewed_pct,
       count(o.id) FILTER (WHERE o.is_sold)                                         AS sold,
       round(100.0 * count(o.id) FILTER (WHERE o.is_sold) / NULLIF(count(o.id),0))  AS conversion_pct,
       round(avg(o.price_azn) FILTER (WHERE o.is_sold AND o.selected_hotel IS NOT NULL
             AND EXISTS (SELECT 1 FROM jsonb_array_elements(o.hotels) h
                          WHERE h->>'name' = o.selected_hotel AND COALESCE(h->>'currency','AZN') = 'AZN'))) AS avg_deal_azn,
       -- where unsold offers were lost (one reason each)
       count(o.id) FILTER (WHERE NOT o.is_sold AND o.customer_response = 'price_high')               AS lost_price_high,
       count(o.id) FILTER (WHERE NOT o.is_sold AND o.customer_response = 'not_interested')           AS lost_not_interested,
       count(o.id) FILTER (WHERE NOT o.is_sold AND o.customer_response = 'interested')               AS lost_interested_not_chosen,
       count(o.id) FILTER (WHERE NOT o.is_sold AND COALESCE(o.customer_response,'') NOT IN ('price_high','not_interested','interested') AND COALESCE(o.views_count,0) = 0) AS lost_never_opened,
       count(o.id) FILTER (WHERE NOT o.is_sold AND COALESCE(o.customer_response,'') NOT IN ('price_high','not_interested','interested') AND o.views_count > 0) AS lost_viewed_silent
  FROM agencies a
  LEFT JOIN o ON o.owner_id = a.owner_id
 GROUP BY a.email, a.plan_tier
 ORDER BY sent DESC;
