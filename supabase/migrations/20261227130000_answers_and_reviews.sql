-- Keeps an answer and what it does to the review, both or neither. What comes next is worked out by the app
-- (src/lib/review) from the state it read. If that has changed since, nothing is kept and the app looks again.
--
-- Definer's rights, because nobody may write these tables through the API. So it checks itself whose question it is.
-- States: {"step": 1, "due_on": "2026-01-06", "finished": false}, or null for a question that isn't in review.
create function public.answer_question(
  p_attempt_id uuid, p_question_id uuid, p_response text, p_is_correct boolean, p_before jsonb, p_after jsonb
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_owner uuid := auth.uid();
  v_question public.questions;
  v_now jsonb;
  v_before jsonb := nullif(p_before, 'null'::jsonb);
  v_after jsonb := nullif(p_after, 'null'::jsonb);
begin
  -- The lock makes a second answer to the same question wait.
  select * into v_question from public.questions q where q.id = p_question_id and q.owner_id = v_owner for no key update;
  if not found then
    raise exception 'no such question' using errcode = '42501';
  end if;
  -- Sent again because the reply was lost.
  if exists (
    select 1 from public.attempts a
    where a.id = p_attempt_id and a.question_id = p_question_id and a.owner_id = v_owner
  ) then
    return true;
  end if;
  if v_question.kind = 'choice' and (
    p_response !~ '^[0-4]$' or p_response::int >= jsonb_array_length(v_question.options)
    or p_is_correct is distinct from (p_response = v_question.answer)
  ) then
    raise exception 'the answer and its result do not fit the question' using errcode = '22023';
  end if;
  select jsonb_build_object('step', r.step, 'due_on', r.due_on, 'finished', r.finished_at is not null) into v_now
  from public.review_items r where r.question_id = p_question_id and r.owner_id = v_owner;
  if v_now is distinct from v_before then
    return false;
  end if;
  if v_after is null and (v_now is not null or not p_is_correct) then
    raise exception 'a question that is in review, or was answered wrong, has a next step' using errcode = '22023';
  end if;
  insert into public.attempts (id, owner_id, question_id, response, is_correct)
  values (p_attempt_id, v_owner, p_question_id, p_response, p_is_correct);
  if v_after is distinct from v_now then
    insert into public.review_items as r (owner_id, question_id, step, due_on, finished_at)
    values (
      v_owner, p_question_id, (v_after ->> 'step')::int, (v_after ->> 'due_on')::date,
      case when (v_after ->> 'finished')::boolean then now() end
    )
    on conflict (question_id, owner_id) do update
      set step = excluded.step, due_on = excluded.due_on, finished_at = excluded.finished_at;
  end if;
  return true;
end
$$;
revoke execute on function public.answer_question from public, anon;
grant execute on function public.answer_question to authenticated;
