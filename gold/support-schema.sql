CREATE TABLE IF NOT EXISTS treasury.support_ticket (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), subject text NOT NULL,
 category text NOT NULL CHECK(category IN ('connect','agent','login','history','interface','other')),
 title text NOT NULL CHECK(length(title) BETWEEN 3 AND 120),
 status text NOT NULL DEFAULT 'submitted' CHECK(status IN ('submitted','in_review','needs_details','resolved')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 last_staff_at timestamptz, seen_at timestamptz
);
CREATE INDEX IF NOT EXISTS support_ticket_owner_date ON treasury.support_ticket(subject,updated_at DESC);
CREATE TABLE IF NOT EXISTS treasury.support_message (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), ticket_id uuid NOT NULL REFERENCES treasury.support_ticket(id),
 sender text NOT NULL CHECK(sender IN ('member','support')), content text NOT NULL CHECK(length(content) BETWEEN 1 AND 6000),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS support_message_ticket_date ON treasury.support_message(ticket_id,created_at);
ALTER TABLE treasury.support_ticket ENABLE ROW LEVEL SECURITY;
ALTER TABLE treasury.support_message ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON treasury.support_ticket,treasury.support_message FROM PUBLIC,anon,authenticated,treasury_app;
GRANT SELECT,INSERT,UPDATE ON treasury.support_ticket TO treasury_app;
GRANT SELECT,INSERT ON treasury.support_message TO treasury_app;
DROP POLICY IF EXISTS support_ticket_access ON treasury.support_ticket;
CREATE POLICY support_ticket_access ON treasury.support_ticket TO treasury_app USING(subject=NULLIF(current_setting('treasury.lab_subject',true),'') OR current_setting('treasury.support_admin',true)='on') WITH CHECK(subject=NULLIF(current_setting('treasury.lab_subject',true),'') OR current_setting('treasury.support_admin',true)='on');
DROP POLICY IF EXISTS support_message_access ON treasury.support_message;
CREATE POLICY support_message_access ON treasury.support_message TO treasury_app USING(EXISTS(SELECT 1 FROM treasury.support_ticket t WHERE t.id=ticket_id)) WITH CHECK(EXISTS(SELECT 1 FROM treasury.support_ticket t WHERE t.id=ticket_id));
