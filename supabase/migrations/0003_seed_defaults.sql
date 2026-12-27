-- Apple Interiors WhatsApp Manager - Default Seed Data
-- Seeds default settings, CRM configuration, approved template placeholder, quick replies, and 6 disabled draft automations.

INSERT INTO public.app_settings (key, value) VALUES
  ('business', '{"name":"Apple Interiors Hyderabad","tagline":"We build your Dream","timezone":"Asia/Kolkata","default_language":"en","office_hours":{"days":["Mon","Tue","Wed","Thu","Fri","Sat"],"start":"09:30","end":"19:00"},"away_message":"Thank you for contacting Apple Interiors Hyderabad! Our team is currently outside business hours (Mon-Sat, 9:30 AM - 7:00 PM IST). We will respond to your enquiry first thing in the morning.","auto_assign_strategy":"round_robin"}'::jsonb),
  ('pricing', '{"currency":"INR","marketing_rate":0.88,"utility_rate":0.125,"authentication_rate":0.125,"service_rate":0.0,"note":"Estimated Meta India conversation rates. Update to match your current Meta rate card."}'::jsonb),
  ('compliance', '{"opt_out_keywords":["STOP","UNSUBSCRIBE","CANCEL","OPTOUT","OPT OUT"],"data_retention_days":730,"require_explicit_consent":true}'::jsonb)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.crm_integration (base_url, is_enabled, sync_contacts, sync_leads, sync_appointments, sync_project_updates)
SELECT 'https://app.appleinteriors.in', TRUE, TRUE, TRUE, TRUE, TRUE
WHERE NOT EXISTS (SELECT 1 FROM public.crm_integration);

INSERT INTO public.templates (name, language, category, status, components)
VALUES (
  'new_lead_welcome',
  'en',
  'MARKETING',
  'APPROVED',
  '[{"type":"BODY","text":"Hello {{1}}, welcome to Apple Interiors Hyderabad! We build your Dream. Our interior design team has received your enquiry and will connect with you shortly.","example":{"body_text":[["Customer"]]}}]'::jsonb
)
ON CONFLICT (name, language) DO NOTHING;

INSERT INTO public.quick_replies (shortcut, title, body, category) VALUES
  ('/welcome', 'Welcome Greeting', 'Hello! Welcome to Apple Interiors Hyderabad — We build your Dream. How can we help with your home interiors today?', 'greeting'),
  ('/visit', 'Schedule Consultation', 'We would love to schedule a free interior consultation at our Hyderabad studio or your site. What date and time works best for you?', 'consultation'),
  ('/portfolio', 'Share Portfolio Info', 'We specialize in Full Home Interiors, Modular Kitchens, Wardrobes, and False Ceilings across Hyderabad. Would you like to see our recent 2BHK/3BHK projects?', 'sales')
ON CONFLICT (shortcut) DO NOTHING;

-- 6 Sample Apple Interiors Automations (Disabled Drafts)
INSERT INTO public.automations (name, description, trigger_type, is_active, is_draft_template, nodes, edges) VALUES
(
  'New Customer Welcome',
  'Welcomes first-time WhatsApp enquiries, captures property details (Full Home, Modular Kitchen, Individual Room, Consultation), creates a CRM lead, and assigns a sales executive.',
  'first_customer_message',
  FALSE,
  TRUE,
  '[
    {"id":"n1","type":"trigger","position":{"x":100,"y":50},"data":{"label":"First Customer Message","triggerType":"first_customer_message"}},
    {"id":"n2","type":"action","position":{"x":100,"y":180},"data":{"label":"Send Welcome Interactive Menu","actionType":"send_interactive_buttons","body":"Welcome to Apple Interiors!\n\nThank you for contacting us. Please select how we can assist you.","buttons":["Full Home Interiors","Modular Kitchen","Book Consultation"]}},
    {"id":"n3","type":"flow_control","position":{"x":100,"y":320},"data":{"label":"Wait for Customer Response","flowType":"wait_for_response","timeoutMinutes":60}},
    {"id":"n4","type":"action","position":{"x":100,"y":460},"data":{"label":"Create CRM Lead","actionType":"create_crm_lead"}},
    {"id":"n5","type":"action","position":{"x":100,"y":600},"data":{"label":"Assign Sales Executive","actionType":"assign_conversation","strategy":"round_robin"}}
  ]'::jsonb,
  '[
    {"id":"e1","source":"n1","target":"n2"},
    {"id":"e2","source":"n2","target":"n3"},
    {"id":"e3","source":"n3","target":"n4"},
    {"id":"e4","source":"n4","target":"n5"}
  ]'::jsonb
),
(
  'New CRM Lead Follow-up',
  'Sends new_lead_welcome template when a lead is created in Apple Interiors Manager, waits, checks reply, and stops on reply/opt-out/close.',
  'crm_lead_created',
  FALSE,
  TRUE,
  '[
    {"id":"n1","type":"trigger","position":{"x":100,"y":50},"data":{"label":"CRM Lead Created","triggerType":"crm_lead_created"}},
    {"id":"n2","type":"condition","position":{"x":100,"y":180},"data":{"label":"Customer Opted In?","conditionType":"customer_opted_in"}},
    {"id":"n3","type":"action","position":{"x":100,"y":320},"data":{"label":"Send new_lead_welcome","actionType":"send_template","templateName":"new_lead_welcome"}},
    {"id":"n4","type":"flow_control","position":{"x":100,"y":460},"data":{"label":"Wait 24 Hours","flowType":"delay","delayMinutes":1440}},
    {"id":"n5","type":"condition","position":{"x":100,"y":600},"data":{"label":"Customer Replied?","conditionType":"customer_replied"}},
    {"id":"n6","type":"flow_control","position":{"x":350,"y":600},"data":{"label":"End Workflow","flowType":"end"}}
  ]'::jsonb,
  '[
    {"id":"e1","source":"n1","target":"n2"},
    {"id":"e2","source":"n2","target":"n3","label":"true"},
    {"id":"e3","source":"n3","target":"n4"},
    {"id":"e4","source":"n4","target":"n5"},
    {"id":"e5","source":"n5","target":"n6","label":"true"}
  ]'::jsonb
),
(
  'Business Hours Away Responder',
  'Sends a single away message outside configured office hours and notifies sales staff during working hours.',
  'new_incoming_message',
  FALSE,
  TRUE,
  '[
    {"id":"n1","type":"trigger","position":{"x":100,"y":50},"data":{"label":"New Incoming Message","triggerType":"new_incoming_message"}},
    {"id":"n2","type":"condition","position":{"x":100,"y":180},"data":{"label":"Within Business Hours?","conditionType":"business_hours"}},
    {"id":"n3","type":"action","position":{"x":320,"y":320},"data":{"label":"Send Away Message (Once)","actionType":"send_text","oncePerHours":12,"body":"Thank you for contacting Apple Interiors Hyderabad! Our office hours are Mon-Sat, 9:30 AM - 7:00 PM IST. We will reply shortly."}},
    {"id":"n4","type":"action","position":{"x":100,"y":320},"data":{"label":"Notify Assigned Sales Staff","actionType":"notify_employee"}}
  ]'::jsonb,
  '[
    {"id":"e1","source":"n1","target":"n2"},
    {"id":"e2","source":"n2","target":"n4","label":"true"},
    {"id":"e3","source":"n2","target":"n3","label":"false"}
  ]'::jsonb
),
(
  'Appointment Automation',
  'Sends appointment confirmation, pre-appointment reminder, and rescheduling updates; stops if cancelled.',
  'appointment_scheduled',
  FALSE,
  TRUE,
  '[
    {"id":"n1","type":"trigger","position":{"x":100,"y":50},"data":{"label":"Appointment Scheduled","triggerType":"appointment_scheduled"}},
    {"id":"n2","type":"action","position":{"x":100,"y":180},"data":{"label":"Send Confirmation","actionType":"send_template","templateName":"appointment_confirmation"}},
    {"id":"n3","type":"flow_control","position":{"x":100,"y":320},"data":{"label":"Wait Until 2h Before","flowType":"wait_until"}},
    {"id":"n4","type":"action","position":{"x":100,"y":460},"data":{"label":"Send Reminder","actionType":"send_template","templateName":"appointment_reminder"}}
  ]'::jsonb,
  '[
    {"id":"e1","source":"n1","target":"n2"},
    {"id":"e2","source":"n2","target":"n3"},
    {"id":"e3","source":"n3","target":"n4"}
  ]'::jsonb
),
(
  'Project Notifications',
  'Sends milestone updates from Apple Interiors Manager (Design Approved, Site Work Started, Progress, Installation, Completed) respecting the 24h window.',
  'external_webhook_received',
  FALSE,
  TRUE,
  '[
    {"id":"n1","type":"trigger","position":{"x":100,"y":50},"data":{"label":"CRM Project Milestone Event","triggerType":"external_webhook_received"}},
    {"id":"n2","type":"condition","position":{"x":100,"y":180},"data":{"label":"24h Window Active?","conditionType":"service_window_active"}},
    {"id":"n3","type":"action","position":{"x":100,"y":320},"data":{"label":"Send Milestone Text","actionType":"send_text"}},
    {"id":"n4","type":"action","position":{"x":340,"y":320},"data":{"label":"Send Approved Milestone Template","actionType":"send_template"}}
  ]'::jsonb,
  '[
    {"id":"e1","source":"n1","target":"n2"},
    {"id":"e2","source":"n2","target":"n3","label":"true"},
    {"id":"e3","source":"n2","target":"n4","label":"false"}
  ]'::jsonb
),
(
  'Festival Wishes Automation',
  'Scheduled festival greeting workflow (Sankranti, Ugadi, Diwali, Christmas, New Year) requiring admin approval before dispatch.',
  'scheduled_datetime',
  FALSE,
  TRUE,
  '[
    {"id":"n1","type":"trigger","position":{"x":100,"y":50},"data":{"label":"Scheduled Festival Date","triggerType":"scheduled_datetime"}},
    {"id":"n2","type":"condition","position":{"x":100,"y":180},"data":{"label":"Customer Opted In?","conditionType":"customer_opted_in"}},
    {"id":"n3","type":"action","position":{"x":100,"y":320},"data":{"label":"Send Festival Template","actionType":"send_template"}}
  ]'::jsonb,
  '[
    {"id":"e1","source":"n1","target":"n2"},
    {"id":"e2","source":"n2","target":"n3","label":"true"}
  ]'::jsonb
);
