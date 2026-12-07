-- ============================================================
--  V24 – A manager sees the earlier offers of a client handed to them
--
--  When the owner moves a client from one manager to another, the new manager
--  must see what the client was already sent (which hotel they chose, what they
--  said about the price). Read-only: editing and deleting stay with the sender
--  and the owner. Reassigning itself stays owner-only (protect_client_assignment).
--  Idempotent: safe to run more than once.
-- ============================================================

-- SECURITY DEFINER so the check can read agency_members, which a manager's own
-- row-level policies don't fully expose.
CREATE OR REPLACE FUNCTION public.can_read_assigned_client_offer(p_client text, p_sender uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.clients c
      JOIN public.agency_members me
        ON me.owner_id       = c.agency_owner_id
       AND me.member_user_id = auth.uid()
       AND me.status         = 'active'
     WHERE c.id                  = p_client
       AND c.assigned_manager_id = auth.uid()
       -- the offer was sent from the same agency (owner or one of its managers)
       AND (p_sender = c.agency_owner_id
            OR EXISTS (SELECT 1 FROM public.agency_members s
                        WHERE s.owner_id = c.agency_owner_id AND s.member_user_id = p_sender))
  );
$$;
REVOKE EXECUTE ON FUNCTION public.can_read_assigned_client_offer(text, uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.can_read_assigned_client_offer(text, uuid) TO authenticated;

DROP POLICY IF EXISTS "Manager reads offers of assigned clients" ON public.offers;
CREATE POLICY "Manager reads offers of assigned clients"
  ON public.offers
  FOR SELECT
  TO authenticated
  USING (client_id IS NOT NULL AND public.can_read_assigned_client_offer(client_id, agency_id));
