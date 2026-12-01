-- Faz 2e — "Getiren aracı": işvereni / adayı bize getiren aracı kişinin kendi kaydında tutulur
-- * Aracı kartında henüz hiçbir talebe girmemiş işveren ve adaylar da görünür.
-- * Yeni talepte işveren tarafı aracısı, yerleştirmede aday tarafı aracısı buradan otomatik önerilir.
-- * Mevcut veriden doldurulur: yerleşmelerdeki (en yenisi) ve taleplerdeki aracılar.
-- Tek transaction; mevcut sütunlara dokunmaz.

ALTER TABLE public.employers  ADD COLUMN agent_id bigint REFERENCES public.agents(id) ON DELETE SET NULL;
ALTER TABLE public.candidates ADD COLUMN agent_id bigint REFERENCES public.agents(id) ON DELETE SET NULL;
CREATE INDEX employers_agent_idx  ON public.employers (agent_id);
CREATE INDEX candidates_agent_idx ON public.candidates (agent_id);

-- İşveren: en yeni yerleşmedeki işveren tarafı aracısı, yoksa en yeni talepteki
UPDATE public.employers e SET agent_id = x.agent_id
FROM (
  SELECT DISTINCT ON (employer_id) employer_id, agent_id FROM (
    SELECT employer_id, employer_agent_id AS agent_id, coalesce(start_date::timestamptz, created_at) AS at, 1 AS pri FROM public.matches WHERE employer_agent_id IS NOT NULL
    UNION ALL
    SELECT employer_id, employer_agent_id, created_at, 2 FROM public.requests WHERE employer_agent_id IS NOT NULL
  ) s ORDER BY employer_id, pri, at DESC
) x
WHERE e.id = x.employer_id AND e.agent_id IS NULL;

-- Aday: en yeni yerleşmedeki aday tarafı aracısı
UPDATE public.candidates c SET agent_id = x.agent_id
FROM (
  SELECT DISTINCT ON (candidate_id) candidate_id, candidate_agent_id AS agent_id
  FROM public.matches WHERE candidate_agent_id IS NOT NULL AND candidate_id IS NOT NULL
  ORDER BY candidate_id, coalesce(start_date::timestamptz, created_at) DESC
) x
WHERE c.id = x.candidate_id AND c.agent_id IS NULL;
