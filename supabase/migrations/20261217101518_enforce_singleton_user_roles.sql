WITH ranked AS (
  SELECT
    ctid,
    ROW_NUMBER() OVER (ORDER BY user_id) AS role_number
  FROM public.user_roles
  WHERE role IN ('diocesan_secretary', 'human_resource_officer')
)
DELETE FROM public.user_roles
WHERE ctid IN (
  SELECT ctid
  FROM ranked
  WHERE role_number > 1
);

DROP INDEX IF EXISTS public.user_roles_singleton_role_key;

CREATE UNIQUE INDEX IF NOT EXISTS user_roles_single_pdf_signature_role_key
ON public.user_roles ((role IS NOT NULL))
WHERE role IN ('diocesan_secretary', 'human_resource_officer');
