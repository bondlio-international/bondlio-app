INSERT INTO public.lookups (type, name, name_en, parent_id, active, sort_order)
SELECT 'cities', capital.name, capital.name_en, country.id, true, 1
FROM (VALUES
  ('Bangladesh', 'Dakka', 'Dhaka'),
  ('Qatar', 'Doha', 'Doha'),
  ('Kyrgyzstan', 'Bişkek', 'Bishkek'),
  ('Kuwait', 'Kuveyt Şehri', 'Kuwait City'),
  ('Nepal', 'Katmandu', 'Kathmandu'),
  ('Nigeria', 'Abuja', 'Abuja'),
  ('Uzbekistan', 'Taşkent', 'Tashkent'),
  ('Russia', 'Moskova', 'Moscow'),
  ('Uganda', 'Kampala', 'Kampala')
) AS capital(country_en, name, name_en)
JOIN public.lookups AS country
  ON country.type = 'countries' AND country.name_en = capital.country_en AND country.active
WHERE NOT EXISTS (
  SELECT 1 FROM public.lookups AS city
  WHERE city.type = 'cities' AND city.parent_id = country.id AND city.active
);
