-- Allow commissioner-recorded split tickets against one weekly decision.
-- submit_weekly_ticket still locks the season and rejects any existing active/placed proposal.
-- Keep at most one pending submission per decision.
drop index public.weekly_one_active_proposal;
create unique index weekly_one_active_proposal on public.bet_proposals(weekly_decision_id)
where weekly_decision_id is not null and status in ('SUBMITTED','AWAITING_COMMISSIONER_PLACEMENT');
