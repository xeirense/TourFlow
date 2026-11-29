-- ============================================================
--  Hotel catalog seed — 102 verified hotels
--  Run in Supabase SQL Editor (safe to re-run: ON CONFLICT DO NOTHING)
-- ============================================================

INSERT INTO public.hotels (name, city, country, stars, default_meal, source, verified, usage_count)
VALUES
  ('Rixos Premium Belek',                        'Belek',           'Türkiyə',    5, 'UAI', 'seed', true, 0),
  ('Regnum Carya Golf & Spa Resort',             'Belek',           'Türkiyə',    5, 'UAI', 'seed', true, 0),
  ('Titanic Mardan Palace',                      'Antalya',         'Türkiyə',    5, 'UAI', 'seed', true, 0),
  ('Calista Luxury Resort',                      'Belek',           'Türkiyə',    5, 'UAI', 'seed', true, 0),
  ('Concorde De Luxe Resort',                    'Antalya',         'Türkiyə',    5, 'UAI', 'seed', true, 0),
  ('Papillon Zeugma Relaxury',                   'Antalya',         'Türkiyə',    5, 'UAI', 'seed', true, 0),
  ('Crystal Sunrise Queen Luxury Resort',        'Side',            'Türkiyə',    5, 'UAI', 'seed', true, 0),
  ('Granada Luxury Belek',                       'Belek',           'Türkiyə',    5, 'UAI', 'seed', true, 0),
  ('Susesi Luxury Resort',                       'Antalya',         'Türkiyə',    5, 'UAI', 'seed', true, 0),
  ('Cornelia Diamond Golf Resort & Spa',         'Belek',           'Türkiyə',    5, 'UAI', 'seed', true, 0),
  ('Voyage Belek Golf & Spa',                    'Belek',           'Türkiyə',    5, 'UAI', 'seed', true, 0),
  ('Sirene Belek Hotel',                         'Belek',           'Türkiyə',    5, 'UAI', 'seed', true, 0),
  ('Papillon Belvil',                            'Belek',           'Türkiyə',    5, 'AI',  'seed', true, 0),
  ('Alva Donna Exclusive Hotel & Spa',           'Antalya',         'Türkiyə',    5, 'UAI', 'seed', true, 0),
  ('Crystal Paraiso Verde',                      'Antalya',         'Türkiyə',    5, 'UAI', 'seed', true, 0),
  ('Rixos Sungate',                              'Kemer',           'Türkiyə',    5, 'UAI', 'seed', true, 0),
  ('Rixos Premium Tekirova',                     'Kemer',           'Türkiyə',    5, 'UAI', 'seed', true, 0),
  ('Amara Dolce Vita Luxury Hotel',              'Kemer',           'Türkiyə',    5, 'UAI', 'seed', true, 0),
  ('Nirvana Cosmopolitan Luxury Hotel',          'Kemer',           'Türkiyə',    5, 'UAI', 'seed', true, 0),
  ('Phaselis Rise Hotel',                        'Kemer',           'Türkiyə',    5, 'AI',  'seed', true, 0),
  ('Club Yali Hotels & Resort',                  'Alanya',          'Türkiyə',    5, 'UAI', 'seed', true, 0),
  ('Eftalia Aqua Resort',                        'Alanya',          'Türkiyə',    5, 'UAI', 'seed', true, 0),
  ('Saphir Hotel & Villas',                      'Alanya',          'Türkiyə',    5, 'UAI', 'seed', true, 0),
  ('Incekum Beach Resort',                       'Alanya',          'Türkiyə',    5, 'AI',  'seed', true, 0),
  ('Throne Seagate Belek Hotel',                 'Belek',           'Türkiyə',    5, 'UAI', 'seed', true, 0),
  ('Swissôtel Bodrum Beach',                     'Bodrum',          'Türkiyə',    5, 'BB',  'seed', true, 0),
  ('Mandarin Oriental Bodrum',                   'Bodrum',          'Türkiyə',    5, 'BB',  'seed', true, 0),
  ('D-Hotel Maris',                              'Marmaris',        'Türkiyə',    5, 'AI',  'seed', true, 0),
  ('Hilton Dalaman Sarigerme Resort & Spa',      'Marmaris',        'Türkiyə',    5, 'AI',  'seed', true, 0),
  ('Sentido Lykia Resort & Spa',                 'Fethiye',         'Türkiyə',    5, 'AI',  'seed', true, 0),
  ('Letoonia Golf Resort',                       'Fethiye',         'Türkiyə',    5, 'AI',  'seed', true, 0),
  ('Four Seasons Hotel Istanbul at the Bosphorus','İstanbul',       'Türkiyə',    5, 'BB',  'seed', true, 0),
  ('Çırağan Palace Kempinski Istanbul',          'İstanbul',        'Türkiyə',    5, 'BB',  'seed', true, 0),
  ('Raffles Istanbul',                           'İstanbul',        'Türkiyə',    5, 'BB',  'seed', true, 0),
  ('The Ritz-Carlton Istanbul',                  'İstanbul',        'Türkiyə',    5, 'BB',  'seed', true, 0),
  ('Shangri-La Bosphorus Istanbul',              'İstanbul',        'Türkiyə',    5, 'BB',  'seed', true, 0),
  ('Atlantis The Palm',                          'Dubai',           'BƏƏ',        5, 'BB',  'seed', true, 0),
  ('Burj Al Arab Jumeirah',                      'Dubai',           'BƏƏ',        5, 'BB',  'seed', true, 0),
  ('Jumeirah Al Naseem',                         'Dubai',           'BƏƏ',        5, 'BB',  'seed', true, 0),
  ('Jumeirah Beach Hotel',                       'Dubai',           'BƏƏ',        5, 'BB',  'seed', true, 0),
  ('Waldorf Astoria Dubai Palm Jumeirah',        'Dubai',           'BƏƏ',        5, 'BB',  'seed', true, 0),
  ('One&Only Royal Mirage',                      'Dubai',           'BƏƏ',        5, 'BB',  'seed', true, 0),
  ('Address Downtown Dubai',                     'Dubai',           'BƏƏ',        5, 'BB',  'seed', true, 0),
  ('Palazzo Versace Dubai',                      'Dubai',           'BƏƏ',        5, 'BB',  'seed', true, 0),
  ('Sofitel Dubai The Palm',                     'Dubai',           'BƏƏ',        5, 'BB',  'seed', true, 0),
  ('Rixos Premium Dubai JBR',                    'Dubai',           'BƏƏ',        5, 'UAI', 'seed', true, 0),
  ('Jaz Almaza Beach Resort',                    'Hurgada',         'Misir',      5, 'AI',  'seed', true, 0),
  ('Steigenberger Pure Lifestyle',               'Hurgada',         'Misir',      5, 'AI',  'seed', true, 0),
  ('Jaz Makadi Oasis',                           'Hurgada',         'Misir',      5, 'AI',  'seed', true, 0),
  ('Pickalbatros Palace Resort',                 'Hurgada',         'Misir',      5, 'AI',  'seed', true, 0),
  ('Albatros Citadel Resort',                    'Hurgada',         'Misir',      5, 'UAI', 'seed', true, 0),
  ('Premier Le Reve Hotel & Spa',                'Hurgada',         'Misir',      5, 'AI',  'seed', true, 0),
  ('Sunrise Grand Select Crystal Bay Resort',    'Hurgada',         'Misir',      5, 'UAI', 'seed', true, 0),
  ('Rixos Premium Seagate Sharm',                'Şarm əş-Şeyx',   'Misir',      5, 'UAI', 'seed', true, 0),
  ('Royal Savoy Sharm El Sheikh',                'Şarm əş-Şeyx',   'Misir',      5, 'UAI', 'seed', true, 0),
  ('Sunrise Arabian Beach Resort',               'Şarm əş-Şeyx',   'Misir',      5, 'UAI', 'seed', true, 0),
  ('Jaz Crystal Beach',                          'Şarm əş-Şeyx',   'Misir',      4, 'AI',  'seed', true, 0),
  ('Sheraton Batumi Hotel',                      'Batumi',          'Gürcüstan',  5, 'BB',  'seed', true, 0),
  ('Radisson Blu Hotel Batumi',                  'Batumi',          'Gürcüstan',  5, 'BB',  'seed', true, 0),
  ('Wyndham Grand Batumi',                       'Batumi',          'Gürcüstan',  5, 'BB',  'seed', true, 0),
  ('Hotel Colosseum Batumi',                     'Batumi',          'Gürcüstan',  4, 'BB',  'seed', true, 0),
  ('Marriott Tbilisi',                           'Tbilisi',         'Gürcüstan',  5, 'BB',  'seed', true, 0),
  ('The Biltmore Hotel Tbilisi',                 'Tbilisi',         'Gürcüstan',  5, 'BB',  'seed', true, 0),
  ('Rooms Hotel Tbilisi',                        'Tbilisi',         'Gürcüstan',  5, 'BB',  'seed', true, 0),
  ('Stamba Hotel Tbilisi',                       'Tbilisi',         'Gürcüstan',  5, 'BB',  'seed', true, 0),
  ('Gudauri Hut Hotel',                          'Gudauri',         'Gürcüstan',  4, 'BB',  'seed', true, 0),
  ('Ayada Maldives',                             'Maldiv adaları',  'Maldiv',     5, 'FB',  'seed', true, 0),
  ('Sun Island Resort & Spa',                    'Maldiv adaları',  'Maldiv',     5, 'AI',  'seed', true, 0),
  ('Sheraton Maldives Full Moon Resort & Spa',   'Maldiv adaları',  'Maldiv',     5, 'FB',  'seed', true, 0),
  ('Kandima Maldives',                           'Maldiv adaları',  'Maldiv',     5, 'FB',  'seed', true, 0),
  ('Nova Maldives',                              'Maldiv adaları',  'Maldiv',     4, 'FB',  'seed', true, 0),
  ('Oblu Select Lobigili',                       'Maldiv adaları',  'Maldiv',     5, 'AI',  'seed', true, 0),
  ('Heritance Aarah',                            'Maldiv adaları',  'Maldiv',     5, 'AI',  'seed', true, 0),
  ('JW Marriott Absheron Baku',                  'Bakı',            'Azərbaycan', 5, 'BB',  'seed', true, 0),
  ('Four Seasons Hotel Baku',                    'Bakı',            'Azərbaycan', 5, 'BB',  'seed', true, 0),
  ('Fairmont Baku Flame Towers',                 'Bakı',            'Azərbaycan', 5, 'BB',  'seed', true, 0),
  ('Hilton Baku',                                'Bakı',            'Azərbaycan', 5, 'BB',  'seed', true, 0),
  ('Boulevard Hotel Baku',                       'Bakı',            'Azərbaycan', 5, 'BB',  'seed', true, 0),
  ('Shah Palace Hotel',                          'Bakı',            'Azərbaycan', 5, 'BB',  'seed', true, 0),
  ('Park Inn by Radisson Baku',                  'Bakı',            'Azərbaycan', 4, 'BB',  'seed', true, 0),
  ('Excelsior Hotel & Spa Baku',                 'Bakı',            'Azərbaycan', 5, 'BB',  'seed', true, 0),
  ('Quba Palace Hotel',                          'Quba',            'Azərbaycan', 4, 'BB',  'seed', true, 0),
  ('Şahdağ Hotel & Spa',                         'Şahdağ',          'Azərbaycan', 5, 'BB',  'seed', true, 0),
  ('Qəbələ Park Otel',                           'Qəbələ',          'Azərbaycan', 4, 'BB',  'seed', true, 0),
  ('Naftalan Medical Resort',                    'Naftalan',        'Azərbaycan', 4, 'FB',  'seed', true, 0),
  ('Lənkəran Nature Resort',                     'Lənkəran',        'Azərbaycan', 4, 'BB',  'seed', true, 0),
  ('Ramada Baku',                                'Bakı',            'Azərbaycan', 4, 'BB',  'seed', true, 0),
  ('Dusit Thani Laguna Phuket',                  'Phuket',          'Tailand',    5, 'BB',  'seed', true, 0),
  ('Anantara Layan Phuket Resort',               'Phuket',          'Tailand',    5, 'BB',  'seed', true, 0),
  ('Avani+ Khao Lak Resort',                     'Khao Lak',        'Tailand',    5, 'AI',  'seed', true, 0),
  ('Rixos Premium Phuket',                       'Phuket',          'Tailand',    5, 'UAI', 'seed', true, 0),
  ('Mazagan Beach & Golf Resort',                'El Jadida',       'Mərakeş',    5, 'AI',  'seed', true, 0),
  ('Sofitel Marrakech Lounge & Spa',             'Mərakeş',         'Mərakeş',    5, 'BB',  'seed', true, 0),
  ('Regent Porto Montenegro',                    'Tivat',           'Monteneqro', 5, 'BB',  'seed', true, 0),
  ('Porto Montenegro Yacht Club Hotel',          'Tivat',           'Monteneqro', 5, 'BB',  'seed', true, 0),
  ('Dukley Hotels & Resort',                     'Budva',           'Monteneqro', 5, 'BB',  'seed', true, 0),
  ('Lesante Cape Resort & Villas',               'Zakinthos',       'Yunanıstan', 5, 'BB',  'seed', true, 0),
  ('Ikos Oceania',                               'Halkidiki',       'Yunanıstan', 5, 'UAI', 'seed', true, 0),
  ('Sani Resort',                                'Halkidiki',       'Yunanıstan', 5, 'AI',  'seed', true, 0),
  ('Gran Meliá Don Pepe',                        'Marbella',        'İspaniya',   5, 'BB',  'seed', true, 0),
  ('Corinthia Hotel Budapest',                   'Budapeşt',        'Macarıstan', 5, 'BB',  'seed', true, 0)
ON CONFLICT (normalized_name, lower(city)) DO NOTHING;
-- ============================================================
--  Hotel Aliases & Chain seed (V10)
--  Idempotent — safe to re-run AFTER v10_improvements.sql.
-- ============================================================

-- ── Rixos ─────────────────────────────────────────────────────────────────────
UPDATE public.hotels SET chain = 'Rixos'
  WHERE lower(name) LIKE '%rixos%' AND (chain IS NULL OR chain = '');

UPDATE public.hotels SET aliases = ARRAY(SELECT DISTINCT unnest(aliases || ARRAY['Sungate','Rixos Sungate','Sungate Port Royal','Rixos Kemer']))
  WHERE lower(name) LIKE '%rixos%' AND lower(name) LIKE '%sungate%';

UPDATE public.hotels SET aliases = ARRAY(SELECT DISTINCT unnest(aliases || ARRAY['Rixos Belek','Rixos Premium']))
  WHERE lower(name) LIKE '%rixos%' AND lower(name) LIKE '%belek%';

UPDATE public.hotels SET aliases = ARRAY(SELECT DISTINCT unnest(aliases || ARRAY['Rixos Downtown','Rixos Antalya']))
  WHERE lower(name) LIKE '%rixos%' AND lower(name) LIKE '%downtown%';

-- ── Delphin ───────────────────────────────────────────────────────────────────
UPDATE public.hotels SET chain = 'Delphin'
  WHERE lower(name) LIKE '%delphin%' AND (chain IS NULL OR chain = '');

UPDATE public.hotels SET aliases = ARRAY(SELECT DISTINCT unnest(aliases || ARRAY['Delphin Imperial','Delphin Lara']))
  WHERE lower(name) LIKE '%delphin%' AND lower(name) LIKE '%imperial%';

-- ── Titanic ───────────────────────────────────────────────────────────────────
UPDATE public.hotels SET chain = 'Titanic'
  WHERE lower(name) LIKE '%titanic%' AND (chain IS NULL OR chain = '');

UPDATE public.hotels SET aliases = ARRAY(SELECT DISTINCT unnest(aliases || ARRAY['titanik','Titanic Hotel','Mardan Palace']))
  WHERE lower(name) LIKE '%titanic%' AND lower(name) LIKE '%mardan%';

UPDATE public.hotels SET aliases = ARRAY(SELECT DISTINCT unnest(aliases || ARRAY['titanik','Titanic Lara']))
  WHERE lower(name) LIKE '%titanic%' AND lower(name) LIKE '%lara%';

-- ── Regnum ────────────────────────────────────────────────────────────────────
UPDATE public.hotels SET chain='Regnum',
  aliases = ARRAY(SELECT DISTINCT unnest(aliases || ARRAY['Regnum Carya','Regnum Golf']))
  WHERE lower(name) LIKE '%regnum%' AND (chain IS NULL OR chain='');

-- ── Susesi ────────────────────────────────────────────────────────────────────
UPDATE public.hotels SET chain='Susesi',
  aliases = ARRAY(SELECT DISTINCT unnest(aliases || ARRAY['Susesi Luxury','Susesi Belek']))
  WHERE lower(name) LIKE '%susesi%' AND (chain IS NULL OR chain='');

-- ── Hilton, Sheraton, Marriott ────────────────────────────────────────────────
UPDATE public.hotels SET chain='Hilton'   WHERE lower(name) LIKE '%hilton%'   AND (chain IS NULL OR chain='');
UPDATE public.hotels SET chain='Sheraton' WHERE lower(name) LIKE '%sheraton%' AND (chain IS NULL OR chain='');
UPDATE public.hotels SET chain='Marriott' WHERE lower(name) LIKE '%marriott%' AND (chain IS NULL OR chain='');

-- ── Upsert key test hotels ────────────────────────────────────────────────────
INSERT INTO public.hotels (name,city,country,stars,default_meal,source,verified,chain,aliases)
VALUES ('Rixos Sungate Port Royal','Kemer','Türkiyə',5,'UAI','seed',true,'Rixos',ARRAY['Sungate','Rixos Sungate','Sungate Port Royal','Rixos Kemer'])
ON CONFLICT (normalized_name, lower(city)) DO UPDATE SET
  chain=EXCLUDED.chain, verified=true,
  aliases=ARRAY(SELECT DISTINCT unnest(public.hotels.aliases || EXCLUDED.aliases));

INSERT INTO public.hotels (name,city,country,stars,default_meal,source,verified,chain,aliases)
VALUES ('Rixos Premium Belek','Belek','Türkiyə',5,'UAI','seed',true,'Rixos',ARRAY['Rixos Belek','Rixos Premium'])
ON CONFLICT (normalized_name, lower(city)) DO UPDATE SET
  chain=EXCLUDED.chain, verified=true,
  aliases=ARRAY(SELECT DISTINCT unnest(public.hotels.aliases || EXCLUDED.aliases));

INSERT INTO public.hotels (name,city,country,stars,default_meal,source,verified,chain,aliases)
VALUES ('Delphin Imperial Hotel','Lara','Türkiyə',5,'UAI','seed',true,'Delphin',ARRAY['Delphin Imperial','Delphin Lara'])
ON CONFLICT (normalized_name, lower(city)) DO UPDATE SET
  chain=EXCLUDED.chain, verified=true,
  aliases=ARRAY(SELECT DISTINCT unnest(public.hotels.aliases || EXCLUDED.aliases));

INSERT INTO public.hotels (name,city,country,stars,default_meal,source,verified,chain,aliases)
VALUES ('Titanic Mardan Palace','Antalya','Türkiyə',5,'UAI','seed',true,'Titanic',ARRAY['titanik','Titanic Hotel','Mardan Palace','Titanic Lara'])
ON CONFLICT (normalized_name, lower(city)) DO UPDATE SET
  chain=EXCLUDED.chain, verified=true,
  aliases=ARRAY(SELECT DISTINCT unnest(public.hotels.aliases || EXCLUDED.aliases));
