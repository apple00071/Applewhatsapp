-- Apple Interiors WhatsApp Manager - Row Level Security Policies
-- Enforces role-based access control at the database layer.
-- Never rely on user_metadata; use public.user_roles + auth.uid() checks.

-- Helper function in private/internal check (SECURITY DEFINER in public? Better: SECURITY INVOKER with user_roles select policy for own row!)
-- Since every authenticated user can SELECT their own user_roles row, SECURITY INVOKER works cleanly without bypassing RLS!
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  SELECT role FROM public.user_roles WHERE user_id = (SELECT auth.uid()) LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_active_employee()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = (SELECT auth.uid()) AND is_active = TRUE
  );
$$;

-- Enable RLS on all public tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_custom_fields ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_custom_values ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppression_list ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversation_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.message_status_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.internal_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quick_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.template_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.segments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_executions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.automation_execution_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scheduled_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_integration ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.integration_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.whatsapp_flows ENABLE ROW LEVEL SECURITY;

-- Profiles: users can always read their own profile; active employees can view team profiles (no self-referential recursion)
CREATE POLICY "profiles_select_own" ON public.profiles
  FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()));

CREATE POLICY "profiles_select_team" ON public.profiles
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = (SELECT auth.uid())
    )
  );

CREATE POLICY "profiles_update_self_or_admin" ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid()) OR public.current_user_role() = 'SUPER_ADMIN')
  WITH CHECK (id = (SELECT auth.uid()) OR public.current_user_role() = 'SUPER_ADMIN');

-- User roles: users can read own role (non-recursive); SUPER_ADMIN writes via service role or non-recursive write policies
CREATE POLICY "user_roles_select_own" ON public.user_roles
  FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));

CREATE POLICY "user_roles_admin_insert" ON public.user_roles
  FOR INSERT TO authenticated
  WITH CHECK (public.current_user_role() = 'SUPER_ADMIN');

CREATE POLICY "user_roles_admin_update" ON public.user_roles
  FOR UPDATE TO authenticated
  USING (public.current_user_role() = 'SUPER_ADMIN')
  WITH CHECK (public.current_user_role() = 'SUPER_ADMIN');

CREATE POLICY "user_roles_admin_delete" ON public.user_roles
  FOR DELETE TO authenticated
  USING (public.current_user_role() = 'SUPER_ADMIN');

-- Contacts: SUPER_ADMIN, MANAGER, CAMPAIGN_MANAGER see all; SALES_EXECUTIVE sees assigned or unassigned; VIEWER read-only
CREATE POLICY "contacts_select" ON public.contacts
  FOR SELECT TO authenticated
  USING (
    public.is_active_employee() AND (
      public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'CAMPAIGN_MANAGER', 'VIEWER')
      OR assigned_to = (SELECT auth.uid())
      OR assigned_to IS NULL
    )
  );

CREATE POLICY "contacts_insert" ON public.contacts
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_active_employee() AND public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'CAMPAIGN_MANAGER', 'SALES_EXECUTIVE')
  );

CREATE POLICY "contacts_update" ON public.contacts
  FOR UPDATE TO authenticated
  USING (
    public.is_active_employee() AND (
      public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'CAMPAIGN_MANAGER')
      OR assigned_to = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    public.is_active_employee() AND (
      public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'CAMPAIGN_MANAGER')
      OR assigned_to = (SELECT auth.uid())
    )
  );

CREATE POLICY "contacts_delete" ON public.contacts
  FOR DELETE TO authenticated
  USING (public.is_active_employee() AND public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER'));

-- Tags & Contact Tags
CREATE POLICY "tags_select" ON public.tags FOR SELECT TO authenticated USING (public.is_active_employee());
CREATE POLICY "tags_write" ON public.tags FOR ALL TO authenticated
  USING (public.is_active_employee() AND public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'CAMPAIGN_MANAGER', 'SALES_EXECUTIVE'))
  WITH CHECK (public.is_active_employee() AND public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'CAMPAIGN_MANAGER', 'SALES_EXECUTIVE'));

CREATE POLICY "contact_tags_select" ON public.contact_tags FOR SELECT TO authenticated USING (public.is_active_employee());
CREATE POLICY "contact_tags_write" ON public.contact_tags FOR ALL TO authenticated
  USING (public.is_active_employee() AND public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'CAMPAIGN_MANAGER', 'SALES_EXECUTIVE'))
  WITH CHECK (public.is_active_employee() AND public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'CAMPAIGN_MANAGER', 'SALES_EXECUTIVE'));

-- Custom fields & consents & suppression
CREATE POLICY "custom_fields_select" ON public.contact_custom_fields FOR SELECT TO authenticated USING (public.is_active_employee());
CREATE POLICY "custom_fields_admin" ON public.contact_custom_fields FOR ALL TO authenticated
  USING (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER'))
  WITH CHECK (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER'));

CREATE POLICY "custom_values_select" ON public.contact_custom_values FOR SELECT TO authenticated USING (public.is_active_employee());
CREATE POLICY "custom_values_write" ON public.contact_custom_values FOR ALL TO authenticated
  USING (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'CAMPAIGN_MANAGER', 'SALES_EXECUTIVE'))
  WITH CHECK (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'CAMPAIGN_MANAGER', 'SALES_EXECUTIVE'));

CREATE POLICY "consents_select" ON public.contact_consents FOR SELECT TO authenticated USING (public.is_active_employee());
CREATE POLICY "consents_insert" ON public.contact_consents FOR INSERT TO authenticated
  WITH CHECK (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'CAMPAIGN_MANAGER', 'SALES_EXECUTIVE'));

CREATE POLICY "suppression_select" ON public.suppression_list FOR SELECT TO authenticated USING (public.is_active_employee());
CREATE POLICY "suppression_write" ON public.suppression_list FOR ALL TO authenticated
  USING (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'CAMPAIGN_MANAGER'))
  WITH CHECK (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'CAMPAIGN_MANAGER'));

-- Conversations & Messages: SALES_EXECUTIVE sees assigned or unassigned; MANAGER/SUPER_ADMIN see all
CREATE POLICY "conversations_select" ON public.conversations
  FOR SELECT TO authenticated
  USING (
    public.is_active_employee() AND (
      public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'VIEWER')
      OR assigned_to = (SELECT auth.uid())
      OR assigned_to IS NULL
    )
  );

CREATE POLICY "conversations_write" ON public.conversations
  FOR ALL TO authenticated
  USING (
    public.is_active_employee() AND (
      public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER')
      OR assigned_to = (SELECT auth.uid())
      OR assigned_to IS NULL
    )
  )
  WITH CHECK (
    public.is_active_employee() AND public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'SALES_EXECUTIVE')
  );

CREATE POLICY "conv_assignments_select" ON public.conversation_assignments FOR SELECT TO authenticated USING (public.is_active_employee());
CREATE POLICY "conv_assignments_insert" ON public.conversation_assignments FOR INSERT TO authenticated
  WITH CHECK (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'SALES_EXECUTIVE'));

CREATE POLICY "messages_select" ON public.messages
  FOR SELECT TO authenticated
  USING (
    public.is_active_employee() AND EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = conversation_id AND (
        public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'VIEWER')
        OR c.assigned_to = (SELECT auth.uid())
        OR c.assigned_to IS NULL
      )
    )
  );

CREATE POLICY "messages_insert" ON public.messages
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_active_employee() AND public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'SALES_EXECUTIVE')
  );

CREATE POLICY "attachments_select" ON public.message_attachments FOR SELECT TO authenticated USING (public.is_active_employee());
CREATE POLICY "attachments_insert" ON public.message_attachments FOR INSERT TO authenticated
  WITH CHECK (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'SALES_EXECUTIVE'));

CREATE POLICY "status_events_select" ON public.message_status_events FOR SELECT TO authenticated USING (public.is_active_employee());

CREATE POLICY "internal_notes_select" ON public.internal_notes FOR SELECT TO authenticated USING (public.is_active_employee());
CREATE POLICY "internal_notes_insert" ON public.internal_notes FOR INSERT TO authenticated
  WITH CHECK (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'SALES_EXECUTIVE') AND author_id = (SELECT auth.uid()));

CREATE POLICY "quick_replies_select" ON public.quick_replies FOR SELECT TO authenticated USING (public.is_active_employee());
CREATE POLICY "quick_replies_write" ON public.quick_replies FOR ALL TO authenticated
  USING (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'SALES_EXECUTIVE'))
  WITH CHECK (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'SALES_EXECUTIVE'));

-- Templates
CREATE POLICY "templates_select" ON public.templates FOR SELECT TO authenticated USING (public.is_active_employee());
CREATE POLICY "templates_write" ON public.templates FOR ALL TO authenticated
  USING (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'CAMPAIGN_MANAGER'))
  WITH CHECK (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'CAMPAIGN_MANAGER'));

CREATE POLICY "template_versions_select" ON public.template_versions FOR SELECT TO authenticated USING (public.is_active_employee());

-- Segments & Campaigns
CREATE POLICY "segments_select" ON public.segments FOR SELECT TO authenticated USING (public.is_active_employee());
CREATE POLICY "segments_write" ON public.segments FOR ALL TO authenticated
  USING (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'CAMPAIGN_MANAGER'))
  WITH CHECK (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'CAMPAIGN_MANAGER'));

CREATE POLICY "campaigns_select" ON public.campaigns FOR SELECT TO authenticated USING (public.is_active_employee());
CREATE POLICY "campaigns_write" ON public.campaigns FOR ALL TO authenticated
  USING (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'CAMPAIGN_MANAGER'))
  WITH CHECK (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'CAMPAIGN_MANAGER'));

CREATE POLICY "campaign_recipients_select" ON public.campaign_recipients FOR SELECT TO authenticated USING (public.is_active_employee());
CREATE POLICY "campaign_recipients_write" ON public.campaign_recipients FOR ALL TO authenticated
  USING (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'CAMPAIGN_MANAGER'))
  WITH CHECK (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER', 'CAMPAIGN_MANAGER'));

-- Automations
CREATE POLICY "automations_select" ON public.automations FOR SELECT TO authenticated USING (public.is_active_employee());
CREATE POLICY "automations_write" ON public.automations FOR ALL TO authenticated
  USING (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER'))
  WITH CHECK (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER'));

CREATE POLICY "automation_versions_select" ON public.automation_versions FOR SELECT TO authenticated USING (public.is_active_employee());
CREATE POLICY "automation_executions_select" ON public.automation_executions FOR SELECT TO authenticated USING (public.is_active_employee());
CREATE POLICY "automation_steps_select" ON public.automation_execution_steps FOR SELECT TO authenticated USING (public.is_active_employee());

-- Scheduled jobs, webhooks, CRM, audit, settings (restricted)
CREATE POLICY "scheduled_jobs_admin" ON public.scheduled_jobs FOR SELECT TO authenticated
  USING (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER'));

CREATE POLICY "webhook_events_admin" ON public.webhook_events FOR SELECT TO authenticated
  USING (public.current_user_role() = 'SUPER_ADMIN');

CREATE POLICY "crm_integration_select" ON public.crm_integration FOR SELECT TO authenticated
  USING (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER'));
CREATE POLICY "crm_integration_admin" ON public.crm_integration FOR ALL TO authenticated
  USING (public.current_user_role() = 'SUPER_ADMIN')
  WITH CHECK (public.current_user_role() = 'SUPER_ADMIN');

CREATE POLICY "integration_events_admin" ON public.integration_events FOR SELECT TO authenticated
  USING (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER'));

CREATE POLICY "audit_logs_admin" ON public.audit_logs FOR SELECT TO authenticated
  USING (public.current_user_role() = 'SUPER_ADMIN');

CREATE POLICY "notifications_own" ON public.notifications FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

CREATE POLICY "usage_records_select" ON public.usage_records FOR SELECT TO authenticated USING (public.is_active_employee());

CREATE POLICY "app_settings_select" ON public.app_settings FOR SELECT TO authenticated USING (public.is_active_employee());
CREATE POLICY "app_settings_admin" ON public.app_settings FOR ALL TO authenticated
  USING (public.current_user_role() = 'SUPER_ADMIN')
  WITH CHECK (public.current_user_role() = 'SUPER_ADMIN');

CREATE POLICY "whatsapp_flows_select" ON public.whatsapp_flows FOR SELECT TO authenticated USING (public.is_active_employee());
CREATE POLICY "whatsapp_flows_write" ON public.whatsapp_flows FOR ALL TO authenticated
  USING (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER'))
  WITH CHECK (public.current_user_role() IN ('SUPER_ADMIN', 'MANAGER'));

-- Storage RLS for whatsapp-media private bucket
CREATE POLICY "whatsapp_media_select" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'whatsapp-media' AND public.is_active_employee());

CREATE POLICY "whatsapp_media_insert" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'whatsapp-media' AND public.is_active_employee());

CREATE POLICY "whatsapp_media_update" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'whatsapp-media' AND public.is_active_employee())
  WITH CHECK (bucket_id = 'whatsapp-media' AND public.is_active_employee());
