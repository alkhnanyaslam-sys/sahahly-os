-- أمن 3 متابعة (2026-12-28): سقف عالمي لمحاولات دخول بوابة الإدارة
-- لكل بريد، فوق حد الزوج (IP + بريد) الحالي في 004.
-- اختبار حي أظهر أن تدوير عناوين IP يلتف على حد الزوج وحده.
-- باقي جسم الدالة كما هو حرفيًا من 004.

begin;

create or replace function public.claim_owner_login_attempt(
  p_email_fingerprint bytea,
  p_ip_address inet,
  p_user_agent text,
  p_request_id uuid
)
returns table (attempt_id uuid, locked_until timestamptz)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_now timestamptz := pg_catalog.now();
  v_locked_until timestamptz;
  v_attempt_count integer;
  v_global_count integer;
  v_attempt_id uuid;
begin
  if p_email_fingerprint is null or pg_catalog.octet_length(p_email_fingerprint) <> 32 then
    raise exception 'Invalid email fingerprint';
  end if;

  if p_ip_address is null or p_request_id is null then
    raise exception 'Missing login attempt context';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      p_ip_address::text || ':' || pg_catalog.encode(p_email_fingerprint, 'hex'),
      0
    )
  );

  select pg_catalog.max(la.locked_until)
    into v_locked_until
    from public.login_attempts as la
   where la.ip_address = p_ip_address
     and la.email_fingerprint = p_email_fingerprint
     and la.locked_until > v_now;

  if v_locked_until is null then
    select pg_catalog.count(*)::integer
      into v_attempt_count
      from public.login_attempts as la
     where la.ip_address = p_ip_address
       and la.email_fingerprint = p_email_fingerprint
       and la.attempted_at >= v_now - interval '15 minutes'
       and la.attempt_type in ('pending', 'failure');

    -- سقف عالمي لكل بريد (25 محاولة فاشلة/معلقة في 15 دقيقة من كل
    -- العناوين): حد الزوج (IP+بريد) وحده بيتلتف عليه بتدوير العناوين.
    -- المقايضة: مهاجم يعرف البريد يقدر يقفل الدخول 15 دقيقة، وده
    -- أهون من تخمين موزع بلا سقف، والمالك يقدر يستنى أو يدخل بجلسة قائمة.
    select pg_catalog.count(*)::integer
      into v_global_count
      from public.login_attempts as la
     where la.email_fingerprint = p_email_fingerprint
       and la.attempted_at >= v_now - interval '15 minutes'
       and la.attempt_type in ('pending', 'failure');

    if v_attempt_count < 5 and v_global_count < 25 then
      insert into public.login_attempts (
        email_fingerprint,
        ip_address,
        user_agent,
        request_id,
        attempt_type,
        attempted_at
      )
      values (
        p_email_fingerprint,
        p_ip_address,
        left(p_user_agent, 512),
        p_request_id,
        'pending',
        v_now
      )
      returning id into v_attempt_id;

      return query select v_attempt_id, null::timestamptz;
      return;
    end if;

    v_locked_until := v_now + interval '15 minutes';

    insert into public.login_attempts (
      email_fingerprint,
      ip_address,
      user_agent,
      request_id,
      attempt_type,
      attempted_at,
      locked_until
    )
    values (
      p_email_fingerprint,
      p_ip_address,
      left(p_user_agent, 512),
      p_request_id,
      'locked',
      v_now,
      v_locked_until
    );
  else
    insert into public.login_attempts (
      email_fingerprint,
      ip_address,
      user_agent,
      request_id,
      attempt_type,
      attempted_at,
      locked_until
    )
    values (
      p_email_fingerprint,
      p_ip_address,
      left(p_user_agent, 512),
      p_request_id,
      'locked',
      v_now,
      v_locked_until
    );
  end if;

  insert into public.admin_audit_log (
    action,
    entity_type,
    ip_address,
    user_agent,
    outcome,
    details
  )
  values (
    'owner.login',
    'owner_auth',
    p_ip_address,
    left(p_user_agent, 512),
    'blocked',
    pg_catalog.jsonb_build_object('request_id', p_request_id)
  );

  return query select null::uuid, v_locked_until;
end;
$function$;

revoke all on function public.claim_owner_login_attempt(bytea, inet, text, uuid)
  from public, anon, authenticated;
grant execute on function public.claim_owner_login_attempt(bytea, inet, text, uuid)
  to service_role;

commit;
