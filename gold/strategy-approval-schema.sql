CREATE TABLE IF NOT EXISTS treasury.strategy_paper_approval (strategy_id uuid NOT NULL, revision integer NOT NULL, author_subject text NOT NULL, approved_at timestamptz NOT NULL DEFAULT now(), evidence text NOT NULL CHECK(evidence IN ('fixture','completed_paper')), PRIMARY KEY(strategy_id,revision), FOREIGN KEY(strategy_id,revision) REFERENCES treasury.treasury_strategy_revision(strategy_id,revision));
REVOKE ALL ON treasury.strategy_paper_approval FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT ON treasury.strategy_paper_approval TO treasury_app;
