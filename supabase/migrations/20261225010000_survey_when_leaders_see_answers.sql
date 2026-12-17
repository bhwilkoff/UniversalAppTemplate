-- When leaders see a survey's answers is the leader's choice, made before the
-- survey is sent (Ben, December 17, 2026: "There is no reason why '3 people'
-- have to respond for me to be able to see the responses. This limit is
-- arbitrary and should be able to be removed."). reveal_after is 1 (answers
-- show as they come in) or 3 (answers show once three have answered, as every
-- survey before this one promised). Never with a name: a name still shows only
-- where the person chose a follow-up. The respondent's page says which rule
-- applies, so nobody is told one thing and shown another, which is why the
-- choice cannot change once the survey is sent.
alter table public.surveys add column reveal_after int not null default 3 check (reveal_after in (1, 3));

do $do$
declare d text; was text;
begin
  d := pg_get_functiondef('private.survey_rules()'::regprocedure); was := d;
  d := replace(d, 'if old.sent_at is not null and (new.questions <> old.questions or new.title <> old.title) then',
    E'if old.sent_at is not null and new.reveal_after is distinct from old.reveal_after then\n    raise exception ''When leaders see the answers is set before a survey is sent.'';\n  end if;\n  if old.sent_at is not null and (new.questions <> old.questions or new.title <> old.title) then');
  if d = was then raise exception 'survey_rules did not change'; end if;
  execute d;
  d := pg_get_functiondef('public.survey_results(uuid)'::regprocedure); was := d;
  d := replace(replace(d, 'n >= 3', 'n >= v.reveal_after'), 'n < 3', 'n < v.reveal_after');
  if d = was or d like '%n >= 3%' or d like '%n < 3%' then raise exception 'survey_results did not change as planned'; end if;
  execute d;
end $do$;
