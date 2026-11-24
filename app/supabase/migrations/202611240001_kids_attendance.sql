begin;

do $$
declare v_constraint text;
begin
  select conname into v_constraint
  from pg_constraint
  where conrelid = 'public.access_grants'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%coordinator%volunteer%';
  if v_constraint is not null then
    execute format('alter table public.access_grants drop constraint %I', v_constraint);
  end if;
end;
$$;

alter table public.access_grants add constraint access_grants_role_check
  check (role in ('admin', 'coordinator', 'observer', 'volunteer'));

create table if not exists public.kids_attendance (
  id uuid primary key default gen_random_uuid(),
  occurrence_id uuid unique references public.occurrences(id) on delete set null,
  service_date date not null,
  start_time time not null,
  service_name text not null check (length(btrim(service_name)) between 1 and 60),
  babies integer not null default 0 check (babies between 0 and 500),
  kinder integer not null default 0 check (kinder between 0 and 500),
  kids integer not null default 0 check (kids between 0 and 500),
  preteens integer not null default 0 check (preteens between 0 and 500),
  note text not null default '' check (length(note) <= 300),
  version integer not null default 1,
  updated_at timestamptz not null default now()
);

-- Compatibilidad si la tabla se creó con una versión preliminar vinculada solo por occurrence_id
alter table public.kids_attendance alter column occurrence_id drop not null;
alter table public.kids_attendance add column if not exists service_date date;
alter table public.kids_attendance add column if not exists start_time time;
alter table public.kids_attendance add column if not exists service_name text;
update public.kids_attendance k
  set service_date = o.service_date,
      start_time = o.start_time,
      service_name = o.name
  from public.occurrences o
  where k.occurrence_id = o.id
    and (k.service_date is null or k.start_time is null or k.service_name is null);
alter table public.kids_attendance alter column service_date set not null;
alter table public.kids_attendance alter column start_time set not null;
alter table public.kids_attendance alter column service_name set not null;
create unique index if not exists kids_attendance_date_time on public.kids_attendance(service_date, start_time);

drop policy if exists member_read on public.kids_attendance;
drop policy if exists attendance_read on public.kids_attendance;
drop function if exists public.save_attendance(uuid, integer, integer, integer, integer, text, integer);
drop function if exists public.can_view_attendance(uuid);
drop function if exists public.can_record_attendance(uuid);

create or replace function public.workspace_today()
returns date language sql stable security definer set search_path = '' as $$
  select (now() at time zone (select timezone from public.workspace_settings where id))::date;
$$;

create or replace function public.can_view_attendance_date(p_date date)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.members m
    join public.access_grants g on g.id = m.grant_id
    where m.user_id = auth.uid()
      and g.active
      and (
        g.role in ('admin', 'coordinator', 'observer')
        or (
          g.role = 'volunteer'
          and g.volunteer_id is not null
          and p_date = public.workspace_today()
          and exists (
            select 1
            from public.assignments a
            join public.occurrences o on o.id = a.occurrence_id
            where a.area_id = 'checkin'
              and a.volunteer_id = g.volunteer_id
              and o.service_date = public.workspace_today()
          )
        )
      )
  );
$$;

create or replace function public.can_record_attendance_date(p_date date)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.members m
    join public.access_grants g on g.id = m.grant_id
    where m.user_id = auth.uid()
      and g.active
      and (
        g.role = 'admin'
        or (
          g.role = 'coordinator'
          and date_trunc('month', p_date) = date_trunc('month', public.workspace_today())
        )
        or (
          g.role = 'volunteer'
          and g.volunteer_id is not null
          and p_date = public.workspace_today()
          and exists (
            select 1
            from public.assignments a
            join public.occurrences o on o.id = a.occurrence_id
            where a.area_id = 'checkin'
              and a.volunteer_id = g.volunteer_id
              and o.service_date = public.workspace_today()
          )
        )
      )
  );
$$;

create or replace function public.save_attendance(
  p_date date,
  p_time time,
  p_service_name text,
  p_babies integer,
  p_kinder integer,
  p_kids integer,
  p_preteens integer,
  p_note text,
  p_version integer
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_role text;
  v_old public.kids_attendance;
  v_occ_id uuid;
  v_occ_name text;
  v_name text;
  v_id uuid;
  v_total integer;
begin
  perform public.require_member();
  perform public.lock_workspace();
  if p_date is null or p_time is null then
    raise exception 'Indica una fecha y horario válidos.';
  end if;
  select g.role into v_role
  from public.members m
  join public.access_grants g on g.id = m.grant_id
  where m.user_id = auth.uid();

  if not public.can_record_attendance_date(p_date) then
    if v_role = 'coordinator' then
      raise exception 'Coordinación solo puede registrar o editar asistencia del mes corriente.' using errcode = '42501';
    end if;
    raise exception 'Solo administración (cualquier fecha), coordinación (mes corriente) o un voluntario rolado en Check-in hoy puede registrar esta asistencia.' using errcode = '42501';
  end if;

  select o.id, o.name into v_occ_id, v_occ_name
  from public.occurrences o
  where o.service_date = p_date and o.start_time = p_time;

  if v_role = 'volunteer' and v_occ_id is null then
    raise exception 'Como voluntario en Check-in solo puedes registrar reuniones programadas del día de hoy.' using errcode = '42501';
  end if;

  v_name := coalesce(nullif(btrim(p_service_name), ''), v_occ_name, 'Reunión');
  if length(v_name) not between 1 and 60 then
    raise exception 'El nombre de la reunión debe tener entre 1 y 60 caracteres.';
  end if;
  if p_babies is null or p_babies < 0 or p_babies > 500 or
     p_kinder is null or p_kinder < 0 or p_kinder > 500 or
     p_kids is null or p_kids < 0 or p_kids > 500 or
     p_preteens is null or p_preteens < 0 or p_preteens > 500 then
    raise exception 'Las cantidades deben ser números enteros entre 0 y 500.';
  end if;
  if p_note is null or length(p_note) > 300 then
    raise exception 'La nota debe tener como máximo 300 caracteres.';
  end if;

  select * into v_old
  from public.kids_attendance
  where service_date = p_date and start_time = p_time;

  v_total := p_babies + p_kinder + p_kids + p_preteens;
  if not found then
    if coalesce(p_version, 0) <> 0 then
      raise exception 'La asistencia cambió; vuelve a abrirla.' using errcode = '40001';
    end if;
    insert into public.kids_attendance(occurrence_id, service_date, start_time, service_name, babies, kinder, kids, preteens, note)
      values (v_occ_id, p_date, p_time, v_name, p_babies, p_kinder, p_kids, p_preteens, btrim(p_note))
      returning id into v_id;
  else
    if v_old.version is distinct from p_version then
      raise exception 'La asistencia cambió; cierra y vuelve a intentarlo.' using errcode = '40001';
    end if;
    update public.kids_attendance
      set occurrence_id = coalesce(v_occ_id, v_old.occurrence_id),
          service_name = v_name,
          babies = p_babies,
          kinder = p_kinder,
          kids = p_kids,
          preteens = p_preteens,
          note = btrim(p_note),
          version = version + 1,
          updated_at = now()
      where id = v_old.id
      returning id into v_id;
  end if;

  perform public.record_change(
    'Se registró asistencia Kids (' || v_total || ').',
    p_date::text || ' · ' || v_name || ' ' || to_char(p_time, 'HH24:MI') ||
      ' (Babies ' || p_babies || ', Kinder ' || p_kinder || ', Kids ' || p_kids || ', Preteens ' || p_preteens || ')',
    to_jsonb(v_old),
    jsonb_build_object('id', v_id, 'date', p_date, 'time', to_char(p_time, 'HH24:MI'), 'service_name', v_name, 'babies', p_babies, 'kinder', p_kinder, 'kids', p_kids, 'preteens', p_preteens, 'note', btrim(p_note))
  );
  return v_id;
end;
$$;

create or replace function public.read_workspace() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_grant public.access_grants; v_result jsonb;
begin
  perform public.require_member();
  select g.* into v_grant from public.members m join public.access_grants g on g.id=m.grant_id where m.user_id=auth.uid();
  select jsonb_build_object(
    'revision', (select revision from public.workspace_version where id),
    'actor', jsonb_build_object('id',auth.uid(),'role',v_grant.role,'areas',v_grant.area_ids,'volunteerId',v_grant.volunteer_id),
    'settings', (select jsonb_build_object('name',name,'timezone',timezone,'version',version) from public.workspace_settings where id),
    'volunteers', coalesce((select jsonb_agg(jsonb_build_object(
      'id',v.id,'name',v.name,'active',v.active,'areas',v.area_ids,'note',v.note,'version',v.version) order by v.name) from public.volunteers v),'[]'),
    'services', coalesce((select jsonb_agg(jsonb_build_object(
      'id',s.id,'name',s.name,'day',s.weekday,'time',to_char(s.start_time,'HH24:MI'),'active',s.active,'version',s.version) order by s.weekday,s.start_time) from public.services s),'[]'),
    'positions', coalesce((select jsonb_agg(jsonb_build_object(
      'id',p.id,'areaId',p.area_id,'name',p.name,'active',p.active,'version',p.version) order by p.area_id,p.sort_order) from public.positions p),'[]'),
    'occurrences', coalesce((select jsonb_agg(jsonb_build_object(
      'id',o.id,'serviceId',o.service_id,'date',o.service_date,'time',to_char(o.start_time,'HH24:MI'),'name',o.name) order by o.service_date,o.start_time) from public.occurrences o),'[]'),
    'assignments', coalesce((select jsonb_agg(jsonb_build_object(
      'id',a.id,'occurrenceId',a.occurrence_id,'areaId',a.area_id,'positionId',a.position_id,
      'volunteerId',a.volunteer_id,'note',a.note,'version',a.version) order by a.occurrence_id,a.area_id,p.sort_order)
      from public.assignments a join public.positions p on p.id=a.position_id),'[]'),
    'attendance', coalesce((select jsonb_agg(jsonb_build_object(
      'id',k.id,'occurrenceId',k.occurrence_id,'date',k.service_date,'time',to_char(k.start_time,'HH24:MI'),
      'serviceName',k.service_name,'babies',k.babies,'kinder',k.kinder,'kids',k.kids,'preteens',k.preteens,
      'note',k.note,'version',k.version) order by k.service_date,k.start_time)
      from public.kids_attendance k
      where public.can_view_attendance_date(k.service_date)),'[]'),
    'activity', case when v_grant.role='observer' then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object(
      'id',l.id::text,'at',l.at,'actor',l.actor_label,'text',l.message,'detail',l.detail) order by l.id desc)
      from (select * from public.audit_log order by id desc limit 100) l),'[]') end,
    'grants', case when v_grant.role='admin' then coalesce((select jsonb_agg(jsonb_build_object(
      'id',g.id,'email',g.email,'role',g.role,'areas',g.area_ids,'volunteerId',g.volunteer_id,'active',g.active,'version',g.version) order by g.email) from public.access_grants g),'[]') else '[]'::jsonb end
  ) into v_result;
  return v_result;
end;
$$;

alter table public.kids_attendance enable row level security;
create policy attendance_read on public.kids_attendance for select to authenticated using (public.can_view_attendance_date(service_date));

revoke all on public.kids_attendance from anon, authenticated;
grant select on public.kids_attendance to authenticated;
revoke execute on function public.workspace_today(), public.can_view_attendance_date(date), public.can_record_attendance_date(date),
  public.save_attendance(date, time, text, integer, integer, integer, integer, text, integer) from public, anon, authenticated;
grant execute on function public.can_view_attendance_date(date), public.can_record_attendance_date(date),
  public.save_attendance(date, time, text, integer, integer, integer, integer, text, integer) to authenticated;

commit;
