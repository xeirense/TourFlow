-- ─────────────────────────────────────────────────────────────────────────────
--  DEMO DATA for presentations — one agency per plan.
--  Safe to re-run: it first removes the demo agencies' own offers, clients,
--  reminders, templates and team invites, then creates them again.
--
--  Starter → kheyransahuseynli@gmail.com   (Səyyah Travel)
--  Growth  → huseynlixeyrense@gmail.com    (Karvan Tur)
--  Pro     → elnure.huseynova28@gmail.com  (Atlas Travel Group)
--
--  Phone numbers use the unassigned 555 range; team invites use @example.com.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.tf_seed_demo(
  p_email text, p_agency text, p_manager text, p_wa text, p_plan text,
  p_clients int, p_offers int
) RETURNS text LANGUAGE plpgsql AS $$
DECLARE
  v_owner   uuid;
  v_rich    boolean := p_plan IN ('growth', 'pro');
  v_client  text[] := '{}';
  v_cid     text;
  v_oid     text;
  v_alt     text;
  v_cl      jsonb;
  v_of      jsonb;
  v_hotels  jsonb;
  v_created timestamptz;
  v_views   int;
  v_state   text;
  v_i       int := 0;
  v_month   int := 0;

  clients jsonb := '[
    {"n":"Leyla Həsənova",   "p":"+994505550101","s":"instagram","t":["VIP","Ailə"],      "d":["Antalya"],  "bmin":3000,"bmax":5000,"note":"Uşaqlı ailə, aquapark olan otel istəyir"},
    {"n":"Tural Babayev",    "p":"+994555550102","s":"whatsapp", "t":["Bal ayı"],         "d":["Maldiv"],   "bmin":6000,"bmax":9000,"note":"İyunda toy, bal ayı səfəri"},
    {"n":"Günel Rzayeva",    "p":"+994705550103","s":"referral", "t":["Ailə"],            "d":["Dubay"],    "bmin":4000,"bmax":6000,"note":"Leyla xanımın tövsiyəsi ilə gəlib"},
    {"n":"Orxan Quliyev",    "p":"+994505550104","s":"walk-in",  "t":["Korporativ"],      "d":["İstanbul"], "bmin":1500,"bmax":2500,"note":"Şirkət üçün 4 nəfərlik səfər"},
    {"n":"Səbinə Kərimova",  "p":"+994515550105","s":"instagram","t":["Erkən rezerv"],    "d":["Hurqada"],  "bmin":2000,"bmax":3000,"note":null},
    {"n":"Elvin Məmmədli",   "p":"+994555550106","s":"whatsapp", "t":["VIP"],             "d":["Dubay"],    "bmin":7000,"bmax":12000,"note":"Yalnız 5* və Palm ərazisi"},
    {"n":"Nərmin Əhmədova",  "p":"+994705550107","s":"referral", "t":["Ailə"],            "d":["Kemer"],    "bmin":3500,"bmax":5000,"note":null},
    {"n":"Kamran Hüseynov",  "p":"+994505550108","s":"other",    "t":["Erkən rezerv"],    "d":["Tbilisi"],  "bmin":800, "bmax":1500,"note":"Həftəsonu turu"},
    {"n":"Aytən Novruzova",  "p":"+994775550109","s":"instagram","t":["Bal ayı","VIP"],   "d":["Maldiv"],   "bmin":8000,"bmax":12000,"note":null},
    {"n":"Fərid Sadıqov",    "p":"+994555550110","s":"whatsapp", "t":["Korporativ"],      "d":["Belek"],    "bmin":3000,"bmax":4500,"note":"Golf sevir"}
  ]';

  -- c = client index, ago = days ago, st = outcome
  offers jsonb := '[
    {"c":0,"dest":"Antalya, Türkiyə","nights":7,"dates":"14–21 iyun","pax":"2 böyük, 2 uşaq","ago":1, "st":"new",
     "h":[["Titanic Mardan Palace",5,"UAI",1890,"Antalya"],["Concorde De Luxe Resort",5,"UAI",1640,"Antalya"],["Crystal Paraiso Verde",5,"UAI",1420,"Belek"]]},
    {"c":1,"dest":"Maldiv adaları","nights":7,"dates":"20–27 iyun","pax":"2 böyük","ago":2,"st":"interested",
     "h":[["Kandima Maldives",5,"FB",4250,"Maldiv adaları"],["Sun Island Resort & Spa",5,"AI",3980,"Maldiv adaları"],["Nova Maldives",4,"FB",3350,"Maldiv adaları"]]},
    {"c":2,"dest":"Dubay, BƏƏ","nights":5,"dates":"3–8 may","pax":"2 böyük, 1 uşaq","ago":3,"st":"price_high",
     "h":[["Atlantis The Palm",5,"BB",3120,"Dubai"],["Sofitel Dubai The Palm",5,"BB",2480,"Dubai"]]},
    {"c":3,"dest":"İstanbul, Türkiyə","nights":4,"dates":"12–16 mart","pax":"4 böyük","ago":4,"st":"selected",
     "h":[["Raffles Istanbul",5,"BB",1350,"İstanbul"],["Shangri-La Bosphorus Istanbul",5,"BB",1190,"İstanbul"]]},
    {"c":4,"dest":"Hurqada, Misir","nights":7,"dates":"1–8 aprel","pax":"2 böyük","ago":0,"st":"expiring",
     "h":[["Jaz Makadi Oasis",5,"AI",1290,"Hurgada"],["Albatros Citadel Resort",5,"UAI",1180,"Hurgada"],["Premier Le Reve Hotel & Spa",5,"AI",1450,"Hurgada"]]},
    {"c":5,"dest":"Dubay, BƏƏ","nights":6,"dates":"22–28 fevral","pax":"2 böyük","ago":6,"st":"viewed",
     "h":[["Rixos Premium Dubai JBR",5,"UAI",3650,"Dubai"],["Atlantis The Palm",5,"BB",3890,"Dubai"]]},
    {"c":6,"dest":"Kemer, Türkiyə","nights":10,"dates":"5–15 iyul","pax":"2 böyük, 2 uşaq","ago":8,"st":"selected",
     "h":[["Rixos Sungate",5,"UAI",2150,"Kemer"],["Amara Dolce Vita Luxury Hotel",5,"UAI",1980,"Kemer"]]},
    {"c":7,"dest":"Tbilisi, Gürcüstan","nights":3,"dates":"6–9 yanvar","pax":"2 böyük","ago":10,"st":"not_interested",
     "h":[["Stamba Hotel Tbilisi",5,"BB",690,"Tbilisi"],["Rooms Hotel Tbilisi",5,"BB",540,"Tbilisi"]]},
    {"c":8,"dest":"Maldiv adaları","nights":8,"dates":"10–18 sentyabr","pax":"2 böyük","ago":13,"st":"interested",
     "h":[["Kandima Maldives",5,"FB",4550,"Maldiv adaları"],["Sun Island Resort & Spa",5,"AI",4120,"Maldiv adaları"]]},
    {"c":9,"dest":"Belek, Türkiyə","nights":7,"dates":"18–25 may","pax":"2 böyük","ago":16,"st":"selected",
     "h":[["Rixos Premium Belek",5,"UAI",2390,"Belek"],["Calista Luxury Resort",5,"UAI",2210,"Belek"],["Voyage Belek Golf & Spa",5,"UAI",1990,"Belek"]]},
    {"c":0,"dest":"Kemer, Türkiyə","nights":7,"dates":"1–8 avqust","pax":"2 böyük, 2 uşaq","ago":19,"st":"expired",
     "h":[["Rixos Sungate",5,"UAI",2050,"Kemer"]]},
    {"c":2,"dest":"İstanbul, Türkiyə","nights":3,"dates":"20–23 dekabr","pax":"2 böyük","ago":24,"st":"selected",
     "h":[["Raffles Istanbul",5,"BB",1100,"İstanbul"],["Shangri-La Bosphorus Istanbul",5,"BB",980,"İstanbul"]]},
    {"c":5,"dest":"Maldiv adaları","nights":7,"dates":"2–9 noyabr","pax":"2 böyük","ago":33,"st":"selected",
     "h":[["Sun Island Resort & Spa",5,"AI",3990,"Maldiv adaları"]]},
    {"c":3,"dest":"Dubay, BƏƏ","nights":4,"dates":"10–14 oktyabr","pax":"3 böyük","ago":40,"st":"not_interested",
     "h":[["Sofitel Dubai The Palm",5,"BB",2300,"Dubai"]]},
    {"c":6,"dest":"Antalya, Türkiyə","nights":7,"dates":"20–27 sentyabr","pax":"2 böyük, 1 uşaq","ago":47,"st":"selected",
     "h":[["Concorde De Luxe Resort",5,"UAI",1720,"Antalya"],["Crystal Paraiso Verde",5,"UAI",1490,"Belek"]]},
    {"c":1,"dest":"Hurqada, Misir","nights":7,"dates":"5–12 sentyabr","pax":"2 böyük","ago":54,"st":"interested",
     "h":[["Albatros Citadel Resort",5,"UAI",1250,"Hurgada"]]}
  ]';
BEGIN
  SELECT id INTO v_owner FROM auth.users WHERE email = p_email;
  IF v_owner IS NULL THEN RETURN p_email || ': user not found'; END IF;

  -- clean previous demo rows of this agency
  DELETE FROM public.offers          WHERE agency_id = v_owner;
  DELETE FROM public.clients         WHERE agency_owner_id = v_owner;
  DELETE FROM public.offer_templates WHERE agency_id = v_owner;
  DELETE FROM public.agency_members  WHERE owner_id = v_owner;

  UPDATE public.agency_profiles
     SET agency_name = p_agency, whatsapp = p_wa, manager_name = p_manager, plan_tier = p_plan
   WHERE id = v_owner;

  -- clients
  FOR v_cl IN SELECT * FROM jsonb_array_elements(clients) LIMIT p_clients LOOP
    INSERT INTO public.clients (agency_owner_id, assigned_manager_id, full_name, phone, tags,
                                budget_min, budget_max, currency, preferred_destinations, source, notes, created_at)
    VALUES (v_owner, v_owner, v_cl->>'n', v_cl->>'p',
            ARRAY(SELECT jsonb_array_elements_text(v_cl->'t')),
            (v_cl->>'bmin')::numeric, (v_cl->>'bmax')::numeric, 'AZN',
            ARRAY(SELECT jsonb_array_elements_text(v_cl->'d')),
            v_cl->>'s', v_cl->>'note', now() - interval '70 days' + (random() * interval '5 days'))
    RETURNING id INTO v_cid;
    v_client := v_client || v_cid;
  END LOOP;

  -- offers
  FOR v_of IN SELECT * FROM jsonb_array_elements(offers) LIMIT p_offers LOOP
    v_i := v_i + 1;
    v_cid := v_client[ ((v_of->>'c')::int % p_clients) + 1 ];
    SELECT full_name INTO v_cl FROM (SELECT to_jsonb(full_name) AS full_name FROM public.clients WHERE id = v_cid) x;
    v_created := now() - make_interval(days => (v_of->>'ago')::int, hours => (v_i * 3) % 9);
    IF v_created >= date_trunc('month', now()) THEN v_month := v_month + 1; END IF;
    v_state := v_of->>'st';

    SELECT jsonb_agg(jsonb_build_object(
             'name', h->>0, 'stars', (h->>1)::int, 'mealType', h->>2,
             'price', (h->>3)::numeric, 'currency', 'AZN', 'priceType', 'per_person',
             'city', h->>4))
      INTO v_hotels FROM jsonb_array_elements(v_of->'h') h;

    v_views := CASE v_state WHEN 'new' THEN 0 WHEN 'expiring' THEN 0 WHEN 'not_interested' THEN 1
                            WHEN 'expired' THEN 1 WHEN 'viewed' THEN 2 WHEN 'price_high' THEN 2
                            WHEN 'interested' THEN 3 ELSE 4 END;

    INSERT INTO public.offers (agency_id, created_by, agency_name, manager_name, manager_whatsapp,
                               client_name, client_phone, client_id, destination, date_range, nights, passengers,
                               includes, hotels, created_at, expires_at, views_count, last_viewed_at,
                               status, selected_hotel, customer_response, customer_favorites, customer_note)
    VALUES (v_owner, v_owner, p_agency, p_manager, p_wa,
            v_cl #>> '{}', (SELECT phone FROM public.clients WHERE id = v_cid), v_cid,
            v_of->>'dest', v_of->>'dates', (v_of->>'nights')::int, v_of->>'pax',
            '["flight","hotel","meal","transfer","insurance"]'::jsonb, v_hotels,
            v_created,
            CASE v_state WHEN 'expiring' THEN now() + interval '14 hours'
                         WHEN 'expired'  THEN now() - interval '5 days'
                         WHEN 'new'      THEN now() + interval '6 days'
                         ELSE v_created + interval '30 days' END,
            v_views,
            CASE WHEN v_views > 0 THEN v_created + interval '3 hours' END,
            CASE WHEN v_state = 'selected' THEN 'selected' ELSE 'pending' END,
            CASE WHEN v_state = 'selected' THEN v_hotels->0->>'name' END,
            CASE WHEN v_state IN ('selected','interested') THEN 'interested'
                 WHEN v_state IN ('price_high','not_interested') THEN v_state END,
            CASE WHEN v_rich AND v_state IN ('interested','selected') AND jsonb_array_length(v_hotels) > 1
                 THEN jsonb_build_array(v_hotels->0->>'name', v_hotels->1->>'name') ELSE '[]'::jsonb END,
            CASE WHEN v_rich AND v_state = 'interested' THEN 'Uşaqlar üçün ayrıca otaq mümkündürmü? Transfer saat neçədə olacaq?'
                 WHEN v_rich AND v_state = 'price_high' THEN 'Bir az daha sərfəli variant olarmı?' END)
    RETURNING id INTO v_oid;

    INSERT INTO public.client_activities (client_id, type, payload, created_at)
    VALUES (v_cid, 'offer_sent', jsonb_build_object('offer_id', v_oid, 'destination', v_of->>'dest'), v_created);
    IF v_views > 0 THEN
      INSERT INTO public.client_activities (client_id, type, payload, created_at)
      VALUES (v_cid, 'viewed', jsonb_build_object('offer_id', v_oid), v_created + interval '3 hours');
    END IF;
    IF v_state IN ('interested','price_high','not_interested','selected') THEN
      INSERT INTO public.client_activities (client_id, type, payload, created_at)
      VALUES (v_cid, 'responded', jsonb_build_object('offer_id', v_oid, 'response',
              CASE WHEN v_state = 'selected' THEN 'interested' ELSE v_state END), v_created + interval '5 hours');
    END IF;
    IF v_state = 'selected' THEN
      INSERT INTO public.client_activities (client_id, type, payload, created_at)
      VALUES (v_cid, 'selected', jsonb_build_object('offer_id', v_oid, 'hotel', v_hotels->0->>'name'), v_created + interval '1 day');
    END IF;

    -- Growth/Pro: a cheaper alternative for the "price is high" offer
    IF v_rich AND v_state = 'price_high' THEN
      INSERT INTO public.offers (agency_id, created_by, agency_name, manager_name, manager_whatsapp,
                                 client_name, client_phone, client_id, destination, date_range, nights, passengers,
                                 includes, hotels, created_at, expires_at, views_count, last_viewed_at, status, parent_offer_id)
      VALUES (v_owner, v_owner, p_agency, p_manager, p_wa,
              v_cl #>> '{}', (SELECT phone FROM public.clients WHERE id = v_cid), v_cid,
              v_of->>'dest', v_of->>'dates', (v_of->>'nights')::int, v_of->>'pax',
              '["flight","hotel","meal","transfer"]'::jsonb,
              '[{"name":"Jumeirah Beach Hotel","stars":5,"mealType":"BB","price":2190,"currency":"AZN","priceType":"per_person","city":"Dubai"},
                {"name":"Address Downtown Dubai","stars":5,"mealType":"BB","price":1990,"currency":"AZN","priceType":"per_person","city":"Dubai"}]'::jsonb,
              v_created + interval '1 day', v_created + interval '8 days', 1, v_created + interval '1 day 2 hours', 'pending', v_oid);
      IF v_created + interval '1 day' >= date_trunc('month', now()) THEN v_month := v_month + 1; END IF;
    END IF;
  END LOOP;

  -- notes, calls, a paid trip
  INSERT INTO public.client_activities (client_id, type, payload, created_at)
  SELECT v_client[1], 'call', '{"text":"Zəng edildi: uşaqlar üçün aquapark vacibdir, büdcə 5000 ₼-a qədər"}'::jsonb, now() - interval '2 days'
  UNION ALL SELECT v_client[2], 'note', '{"text":"Toy tarixi dəqiqləşdi — 18 iyun. Bal ayı 20 iyundan"}'::jsonb, now() - interval '1 day'
  UNION ALL SELECT v_client[4], 'paid', '{"text":"Avans ödənildi — 2 000 ₼"}'::jsonb, now() - interval '3 days';

  -- reminders (overdue, today, tomorrow, done)
  INSERT INTO public.reminders (client_id, manager_id, due_at, kind, text, done_at) VALUES
    (v_client[3], v_owner, now() - interval '1 day',  'manual', 'Günel xanıma ucuz Dubay variantını göndər', NULL),
    (v_client[2], v_owner, date_trunc('day', now()) + interval '15 hours', 'manual', 'Tural bəyə zəng: Maldiv otelini təsdiqləsin', NULL),
    (v_client[5], v_owner, now() + interval '1 day',  'manual', 'Səbinə xanımın passport məlumatlarını al', NULL),
    (v_client[1], v_owner, now() - interval '3 days', 'manual', 'Leyla xanıma Antalya variantlarını göndər', now() - interval '3 days');

  -- Growth/Pro: tour templates
  IF v_rich THEN
    INSERT INTO public.offer_templates (agency_id, name, destination, nights, includes, note) VALUES
      (v_owner, 'Antalya · ailə · 7 gecə', 'Antalya, Türkiyə', 7, '["flight","hotel","meal","transfer","insurance"]', 'Ultra all inclusive, aquapark'),
      (v_owner, 'Dubay · 5 gecə',          'Dubay, BƏƏ',       5, '["flight","hotel","transfer"]',                      'Palm Jumeirah otelləri'),
      (v_owner, 'Maldiv · bal ayı',        'Maldiv adaları',   7, '["flight","hotel","meal","transfer","insurance"]', 'Su villası, full board');
  END IF;

  -- Pro: team invites (example.com — no e-mails are sent)
  IF p_plan = 'pro' THEN
    INSERT INTO public.agency_members (owner_id, invited_email, display_name, role, status) VALUES
      (v_owner, 'lale.mammadova@example.com', 'Lalə Məmmədova', 'agent', 'invited'),
      (v_owner, 'ramin.aliyev@example.com',   'Ramin Əliyev',   'agent', 'invited'),
      (v_owner, 'sevinc.hasanli@example.com', 'Sevinc Həsənli', 'agent', 'invited');
  END IF;

  -- the monthly counter follows the offers created this month
  UPDATE public.agency_profiles SET monthly_offers_used = v_month WHERE id = v_owner;

  RETURN p_email || ': ' || p_plan || ', ' || array_length(v_client, 1) || ' clients, '
         || (SELECT count(*) FROM public.offers WHERE agency_id = v_owner) || ' offers, '
         || v_month || ' this month';
END;
$$;

SELECT public.tf_seed_demo('kheyransahuseynli@gmail.com',  'Səyyah Travel',      'Aysel Məmmədova', '+994505550011', 'starter', 6,  8)
UNION ALL
SELECT public.tf_seed_demo('huseynlixeyrense@gmail.com',   'Karvan Tur',         'Rəşad Əliyev',    '+994555550022', 'growth',  8,  12)
UNION ALL
SELECT public.tf_seed_demo('elnure.huseynova28@gmail.com', 'Atlas Travel Group', 'Nigar Quliyeva',  '+994705550033', 'pro',     10, 16);

DROP FUNCTION public.tf_seed_demo(text, text, text, text, text, int, int);

-- Manager notes show their author: sign the demo notes with the assigned manager
UPDATE public.client_activities a
   SET payload = a.payload || jsonb_build_object('author_id', p.id, 'author_name', p.manager_name)
  FROM public.clients c
  JOIN public.agency_profiles p ON p.id = coalesce(c.assigned_manager_id, c.agency_owner_id)
 WHERE a.client_id = c.id AND a.type IN ('note', 'call') AND NOT (a.payload ? 'author_name');
