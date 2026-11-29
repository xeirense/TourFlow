-- ─────────────────────────────────────────────────────────────────────────────
--  DEMO MANAGERS for the Pro agency (Atlas Travel Group) — run after demo_data.sql.
--  Adds 3 active managers with their own clients and offers at different
--  performance levels, plus 1 pending invite, so the owner panel has something
--  to compare. Manager accounts use @example.com and an unknown random
--  password: nobody can sign in to them. Safe to re-run.
-- ─────────────────────────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.tf_seed_managers(p_owner_email text) RETURNS text
LANGUAGE plpgsql AS $$
DECLARE
  v_owner  uuid;
  v_agency text;
  v_wa     text;
  v_mgr    uuid;
  v_m      jsonb;
  v_cid    text;
  v_cids   text[];
  v_oid    text;
  v_dest   jsonb;
  v_hotels jsonb;
  v_state  text;
  v_ago    int;
  v_created timestamptz;
  v_views  int;
  v_i      int;
  v_total  int := 0;

  managers jsonb := '[
    {"email":"lale.mammadova@example.com","name":"Lalə Məmmədova","wa":"+994505550201",
     "clients":["Rəna Əlizadə","Murad Kazımov","Ülviyyə Tağıyeva","Samir Hacıyev"],
     "states":["selected","selected","interested","selected","viewed","selected","price_high","selected","interested","new"],
     "ago":[1,3,4,6,9,12,15,19,23,27], "prev":[33,38,44,52], "prevStates":["selected","viewed","selected","not_interested"], "overdue":0},
    {"email":"ramin.aliyev@example.com","name":"Ramin Əliyev","wa":"+994555550202",
     "clients":["Zaur Məmmədov","Lamiyə Rüstəmova","Cavid Abbasov"],
     "states":["viewed","selected","price_high","new","not_interested","interested","selected","expiring"],
     "ago":[0,2,5,8,11,16,21,26], "prev":[34,40,47,55,58], "prevStates":["selected","selected","viewed","interested","not_interested"], "overdue":2},
    {"email":"sevinc.hasanli@example.com","name":"Sevinc Həsənli","wa":"+994705550203",
     "clients":["Elnar Qasımov","Fidan Bağırova","Toğrul Nəsirov"],
     "states":["new","viewed","not_interested","new","price_high","viewed","expiring"],
     "ago":[1,4,7,10,14,20,0], "prev":[36,49], "prevStates":["viewed","new"], "overdue":3}
  ]';

  dests jsonb := '[
    {"d":"Antalya, Türkiyə","n":7,"dates":"14–21 iyun","h":[["Titanic Mardan Palace",5,"UAI",1890,"Antalya"],["Concorde De Luxe Resort",5,"UAI",1640,"Antalya"]]},
    {"d":"Dubay, BƏƏ","n":5,"dates":"3–8 may","h":[["Atlantis The Palm",5,"BB",3120,"Dubai"],["Sofitel Dubai The Palm",5,"BB",2480,"Dubai"]]},
    {"d":"İstanbul, Türkiyə","n":4,"dates":"12–16 mart","h":[["Raffles Istanbul",5,"BB",1350,"İstanbul"],["Shangri-La Bosphorus Istanbul",5,"BB",1190,"İstanbul"]]},
    {"d":"Maldiv adaları","n":7,"dates":"20–27 iyun","h":[["Kandima Maldives",5,"FB",4250,"Maldiv adaları"],["Sun Island Resort & Spa",5,"AI",3980,"Maldiv adaları"]]},
    {"d":"Kemer, Türkiyə","n":10,"dates":"5–15 iyul","h":[["Rixos Sungate",5,"UAI",2150,"Kemer"],["Amara Dolce Vita Luxury Hotel",5,"UAI",1980,"Kemer"]]},
    {"d":"Hurqada, Misir","n":7,"dates":"1–8 aprel","h":[["Jaz Makadi Oasis",5,"AI",1290,"Hurgada"],["Albatros Citadel Resort",5,"UAI",1180,"Hurgada"]]},
    {"d":"Tbilisi, Gürcüstan","n":3,"dates":"6–9 yanvar","h":[["Stamba Hotel Tbilisi",5,"BB",690,"Tbilisi"],["Rooms Hotel Tbilisi",5,"BB",540,"Tbilisi"]]}
  ]';
BEGIN
  SELECT id INTO v_owner FROM auth.users WHERE email = p_owner_email;
  IF v_owner IS NULL THEN RETURN p_owner_email || ': owner not found'; END IF;
  SELECT agency_name, whatsapp INTO v_agency, v_wa FROM public.agency_profiles WHERE id = v_owner;

  -- remove earlier demo managers (their offers, profiles and memberships go with them)
  DELETE FROM public.offers WHERE agency_id IN (SELECT id FROM auth.users WHERE email IN
    (SELECT m->>'email' FROM jsonb_array_elements(managers) m));
  DELETE FROM public.clients WHERE agency_owner_id = v_owner AND assigned_manager_id IN
    (SELECT id FROM auth.users WHERE email IN (SELECT m->>'email' FROM jsonb_array_elements(managers) m));
  DELETE FROM auth.users WHERE email IN (SELECT m->>'email' FROM jsonb_array_elements(managers) m);
  DELETE FROM public.agency_members WHERE owner_id = v_owner;

  FOR v_m IN SELECT * FROM jsonb_array_elements(managers) LOOP
    -- account nobody can sign in to (random unknown password)
    v_mgr := gen_random_uuid();
    INSERT INTO auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, recovery_token, email_change_token_new, email_change)
    VALUES ('00000000-0000-0000-0000-000000000000', v_mgr, 'authenticated', 'authenticated', v_m->>'email',
            extensions.crypt(gen_random_uuid()::text, extensions.gen_salt('bf')), now(),
            '{"provider":"email","providers":["email"]}', '{"demo":true}', now() - interval '70 days', now(),
            '', '', '', '');
    UPDATE public.agency_profiles SET agency_name = v_agency, manager_name = v_m->>'name', whatsapp = v_m->>'wa'
     WHERE id = v_mgr;

    INSERT INTO public.agency_members (owner_id, member_user_id, invited_email, display_name, role, status)
    VALUES (v_owner, v_mgr, v_m->>'email', v_m->>'name', 'agent', 'active');

    -- this manager's clients
    v_cids := '{}';
    FOR v_i IN 0 .. jsonb_array_length(v_m->'clients') - 1 LOOP
      INSERT INTO public.clients (agency_owner_id, assigned_manager_id, full_name, phone, currency, source, created_at)
      VALUES (v_owner, v_mgr, v_m->'clients'->>v_i,
              '+99450555' || lpad((300 + v_total + v_i)::text, 4, '0'), 'AZN',
              (ARRAY['instagram','whatsapp','referral','walk-in'])[1 + (v_i % 4)], now() - interval '70 days')
      RETURNING id INTO v_cid;
      v_cids := v_cids || v_cid;
    END LOOP;

    -- offers: current period (states/ago) + previous period (prevStates/prev)
    FOR v_i IN 0 .. jsonb_array_length(v_m->'states') + jsonb_array_length(v_m->'prev') - 1 LOOP
      IF v_i < jsonb_array_length(v_m->'states') THEN
        v_state := v_m->'states'->>v_i;  v_ago := (v_m->'ago'->>v_i)::int;
      ELSE
        v_state := v_m->'prevStates'->>(v_i - jsonb_array_length(v_m->'states'));
        v_ago   := (v_m->'prev'->>(v_i - jsonb_array_length(v_m->'states')))::int;
      END IF;
      v_total := v_total + 1;
      v_dest  := dests->((v_total * 3) % jsonb_array_length(dests));
      v_cid   := v_cids[1 + (v_i % array_length(v_cids, 1))];
      v_created := now() - make_interval(days => v_ago, hours => (v_i * 5) % 11);
      SELECT jsonb_agg(jsonb_build_object('name', h->>0, 'stars', (h->>1)::int, 'mealType', h->>2,
               'price', (h->>3)::numeric, 'currency', 'AZN', 'priceType', 'per_person', 'city', h->>4))
        INTO v_hotels FROM jsonb_array_elements(v_dest->'h') h;
      v_views := CASE v_state WHEN 'new' THEN 0 WHEN 'expiring' THEN 0 WHEN 'not_interested' THEN 1
                              WHEN 'viewed' THEN 2 WHEN 'price_high' THEN 2 WHEN 'interested' THEN 3 ELSE 4 END;

      INSERT INTO public.offers (agency_id, created_by, agency_name, manager_name, manager_whatsapp,
                                 client_name, client_phone, client_id, destination, date_range, nights, passengers,
                                 includes, hotels, created_at, expires_at, views_count, last_viewed_at,
                                 status, selected_hotel, customer_response, customer_favorites)
      VALUES (v_mgr, v_mgr, v_agency, v_m->>'name', v_m->>'wa',
              (SELECT full_name FROM public.clients WHERE id = v_cid), (SELECT phone FROM public.clients WHERE id = v_cid), v_cid,
              v_dest->>'d', v_dest->>'dates', (v_dest->>'n')::int, '2 böyük',
              '["flight","hotel","meal","transfer"]'::jsonb, v_hotels, v_created,
              CASE v_state WHEN 'expiring' THEN now() + interval '10 hours'
                           WHEN 'new'      THEN now() + interval '5 days'
                           ELSE v_created + interval '30 days' END,
              v_views, CASE WHEN v_views > 0 THEN v_created + interval '4 hours' END,
              CASE WHEN v_state = 'selected' THEN 'selected' ELSE 'pending' END,
              CASE WHEN v_state = 'selected' THEN v_hotels->0->>'name' END,
              CASE WHEN v_state IN ('selected','interested') THEN 'interested'
                   WHEN v_state IN ('price_high','not_interested') THEN v_state END,
              '[]'::jsonb)
      RETURNING id INTO v_oid;

      INSERT INTO public.client_activities (client_id, type, payload, created_at)
      VALUES (v_cid, 'offer_sent', jsonb_build_object('offer_id', v_oid, 'destination', v_dest->>'d'), v_created);
      IF v_state = 'selected' THEN
        INSERT INTO public.client_activities (client_id, type, payload, created_at)
        VALUES (v_cid, 'selected', jsonb_build_object('offer_id', v_oid, 'hotel', v_hotels->0->>'name'), v_created + interval '1 day');
      END IF;
    END LOOP;

    -- overdue follow-ups for this manager
    FOR v_i IN 1 .. (v_m->>'overdue')::int LOOP
      INSERT INTO public.reminders (client_id, manager_id, due_at, kind, text)
      VALUES (v_cids[1 + (v_i % array_length(v_cids, 1))], v_mgr, now() - make_interval(days => v_i),
              'manual', 'Müştəriyə zəng et — təklifə cavab yoxdur');
    END LOOP;
  END LOOP;

  -- one invite still waiting
  INSERT INTO public.agency_members (owner_id, invited_email, display_name, role, status)
  VALUES (v_owner, 'kamal.ismayilov@example.com', 'Kamal İsmayılov', 'agent', 'invited');

  RETURN 'managers: 3 active + 1 invited, ' || v_total || ' offers';
END;
$$;

SELECT public.tf_seed_managers('elnure.huseynova28@gmail.com');

DROP FUNCTION public.tf_seed_managers(text);
