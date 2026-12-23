-- Site başvuru formu: yasal duruma "Turist vizem var" ve "Legal olabilirim (af)" seçenekleri.
-- Mevcut başvurular değişmez; sadece izin verilen değerler genişler.

ALTER TABLE public.web_applications DROP CONSTRAINT web_applications_legal_status_check;
ALTER TABLE public.web_applications ADD CONSTRAINT web_applications_legal_status_check
  CHECK (legal_status = ANY (ARRAY['work_permit', 'residence', 'in_progress', 'tourist_visa', 'amnesty', 'none']));
