-- Comanda · Etapa 2: tablas, seguridad y PIN en el servidor.
-- Pegar completo en Supabase → SQL Editor → Run. Se puede ejecutar más de una vez sin perder datos.
begin;

do $$ begin
  if not exists (select 1 from auth.users) then
    raise exception 'Primero crea la cuenta de los equipos en Authentication → Users y vuelve a ejecutar.';
  end if;
end $$;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- «privado» no se publica en la API: aquí viven los PIN cifrados y las sesiones.
create schema if not exists privado;
revoke all on schema privado from public, anon, authenticated;
grant usage on schema privado to authenticated;

create table if not exists privado.miembros (user_id uuid primary key references auth.users (id) on delete cascade);
create table if not exists privado.pins (
  usuario_id text primary key, hash text not null, fallos int not null default 0, bloqueado_hasta timestamptz
);
create table if not exists privado.sesiones (
  token_hash text primary key, usuario_id text not null, user_id uuid not null, equipo text not null default '',
  creada timestamptz not null default now(), vence timestamptz not null
);
revoke all on all tables in schema privado from public, anon, authenticated;

-- Solo las cuentas que existen al instalar pueden usar el sistema, aunque después alguien logre registrarse.
insert into privado.miembros select id from auth.users where not exists (select 1 from privado.miembros);

create or replace function privado.es_equipo() returns boolean
language sql stable security definer set search_path = '' as
$$ select exists (select 1 from privado.miembros where user_id = auth.uid()) $$;

create sequence if not exists public.comanda_rev;
revoke all on sequence public.comanda_rev from public, anon, authenticated;
create or replace function privado.marcar_revision() returns trigger
language plpgsql security definer set search_path = '' as
$$ begin
  -- De a una escritura por vez: así ningún equipo puede saltarse un cambio que se confirmó tarde.
  perform pg_advisory_xact_lock(hashtext('comanda-rev'));
  new.rev := nextval('public.comanda_rev');
  new.actualizado_en := now();
  return new;
end $$;

-- Una tabla por cada lista de datos. Los equipos vinculados leen; nadie escribe directo: solo las funciones de abajo.
do $$
declare t text;
begin
  foreach t in array array['config','perfiles','usuarios','turnos','autorizaciones','estaciones','insumos','movimientos_stock',
    'categorias','productos','promociones','zonas','mesas','reservas','cuentas','comandas','cajas'] loop
    execute format('create table if not exists public.%I (
      id text primary key, datos jsonb not null, borrado boolean not null default false,
      rev bigint not null default 0, actualizado_en timestamptz not null default now())', t);
    execute format('create index if not exists %I on public.%I (rev)', t || '_rev', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists lectura_equipos on public.%I', t);
    execute format('create policy lectura_equipos on public.%I for select to authenticated using ((select privado.es_equipo()))', t);
    execute format('drop trigger if exists revision on public.%I', t);
    execute format('create trigger revision before insert or update on public.%I for each row execute function privado.marcar_revision()', t);
  end loop;
end $$;
alter table public.usuarios add column if not exists tiene_pin boolean not null default false;

create or replace function privado.puede(p_usuario text, p_permiso text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select coalesce(nullif(u.datos -> 'permisosPropios', 'null'::jsonb), p.datos -> 'permisos') ? p_permiso
    from public.usuarios u left join public.perfiles p on p.id = u.datos ->> 'perfilId' and not p.borrado
    where u.id = p_usuario and not u.borrado and (u.datos ->> 'activo')::boolean), false)
$$;

create or replace function privado.queda_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.usuarios u
    where u.tiene_pin and privado.puede(u.id, 'equipo') and privado.puede(u.id, 'configurar'))
$$;

create or replace function privado.problema_pin(p_pin text) returns text
language sql immutable set search_path = '' as $$
  select case
    when p_pin is null or p_pin !~ '^[0-9]{6}$' then 'El PIN debe tener exactamente 6 dígitos.'
    when p_pin ~ '^([0-9])\1{5}$' or p_pin in ('123456', '654321', '012345', '543210', '123123', '112233', '121212')
      then 'Ese PIN es muy fácil de adivinar. Elige otro.'
  end
$$;

create or replace function privado.poner_pin(p_usuario text, p_pin text) returns void
language plpgsql security definer set search_path = '' as $$ begin
  insert into privado.pins (usuario_id, hash) values (p_usuario, extensions.crypt(p_pin, extensions.gen_salt('bf', 10)))
    on conflict (usuario_id) do update set hash = excluded.hash, fallos = 0, bloqueado_hasta = null;
  update public.usuarios set tiene_pin = true where id = p_usuario;
end $$;

-- Devuelve el error, o null si el PIN es correcto. Cada 5 fallos bloquea: 30 s, 1 min, 2 min… hasta 15 min.
create or replace function privado.probar_pin(p_usuario text, p_pin text) returns text
language plpgsql security definer set search_path = '' as $$
declare p privado.pins; espera int; quedan int;
begin
  if not exists (select 1 from public.usuarios where id = p_usuario and not borrado and (datos ->> 'activo')::boolean) then
    return 'Perfil inactivo.';
  end if;
  select * into p from privado.pins where usuario_id = p_usuario for update;
  if not found then return 'Aún no tiene PIN. Un administrador debe asignarlo en Equipo.'; end if;
  if p.bloqueado_hasta > clock_timestamp() then
    return format('Demasiados intentos. Espera %s s.', ceil(extract(epoch from p.bloqueado_hasta - clock_timestamp())));
  end if;
  if p_pin ~ '^[0-9]{6}$' and p.hash = extensions.crypt(p_pin, p.hash) then
    update privado.pins set fallos = 0, bloqueado_hasta = null where usuario_id = p_usuario;
    return null;
  end if;
  p.fallos := p.fallos + 1;
  quedan := (5 - p.fallos % 5) % 5;
  espera := case when quedan = 0 then least(900, 30 * power(2, least(10, p.fallos / 5 - 1)))::int end;
  update privado.pins set fallos = p.fallos, bloqueado_hasta = clock_timestamp() + make_interval(secs => espera) where usuario_id = p_usuario;
  if espera is not null then return format('Demasiados intentos. Espera %s s.', espera); end if;
  return case when quedan = 1 then 'PIN incorrecto. Queda 1 intento.' else format('PIN incorrecto. Quedan %s intentos.', quedan) end;
end $$;

create or replace function privado.usuario_de(p_token text) returns text
language sql stable security definer set search_path = '' as $$
  select s.usuario_id from privado.sesiones s join public.usuarios u on u.id = s.usuario_id
  where s.token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex') and s.user_id = auth.uid()
    and s.vence > now() and not u.borrado and (u.datos ->> 'activo')::boolean
$$;

-- ---------- Funciones que usa la app ----------

create or replace function public.equipo_estado() returns jsonb
language sql stable security definer set search_path = '' as
$$ select jsonb_build_object('miembro', privado.es_equipo(), 'listo', privado.es_equipo() and exists (select 1 from public.usuarios)) $$;

-- Primera vez: sube el equipo de trabajo y deja con PIN solo a quien administra.
create or replace function public.iniciar_local(p_perfiles jsonb, p_usuarios jsonb, p_admin text, p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare problema text := privado.problema_pin(p_pin);
begin
  if not privado.es_equipo() then return jsonb_build_object('error', 'Esta cuenta no está autorizada.'); end if;
  if problema is not null then return jsonb_build_object('error', problema); end if;
  perform pg_advisory_xact_lock(hashtext('comanda-equipo'));
  if exists (select 1 from public.usuarios) then return jsonb_build_object('error', 'El local ya estaba creado. Vuelve a vincular este equipo.'); end if;
  begin
    insert into public.perfiles (id, datos) select x ->> 'id', x from jsonb_array_elements(p_perfiles) x;
    insert into public.usuarios (id, datos) select x ->> 'id', x - 'pinHash' - 'sal' - 'sinPin' from jsonb_array_elements(p_usuarios) x;
    perform privado.poner_pin(p_admin, p_pin);
    if not privado.queda_admin() then raise exception using errcode = 'P0001'; end if;
  exception when others then
    return jsonb_build_object('error', 'No se pudo crear el local. Entra con un perfil que pueda configurar y gestionar el equipo.');
  end;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.iniciar_turno(p_usuario text, p_pin text, p_equipo text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare problema text; v_token text; t public.turnos;
begin
  if not privado.es_equipo() then return jsonb_build_object('error', 'Este equipo no está autorizado.', 'codigo', 'equipo'); end if;
  problema := privado.probar_pin(p_usuario, p_pin);
  if problema is not null then return jsonb_build_object('error', problema); end if;
  delete from privado.sesiones where vence < now();
  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  insert into privado.sesiones (token_hash, usuario_id, user_id, equipo, vence)
    values (encode(extensions.digest(v_token, 'sha256'), 'hex'), p_usuario, auth.uid(), left(coalesce(p_equipo, ''), 80), now() + interval '16 hours');
  select * into t from public.turnos where datos ->> 'usuarioId' = p_usuario and datos ->> 'fin' is null order by datos ->> 'inicio' desc limit 1;
  if not found then
    insert into public.turnos (id, datos) select k, jsonb_build_object('id', k, 'usuarioId', p_usuario, 'inicio', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
      from (select gen_random_uuid()::text k) q returning * into t;
  end if;
  return jsonb_build_object('token', v_token, 'turno', t.datos);
end $$;

create or replace function public.cerrar_sesion(p_token text, p_terminar boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_usuario text := privado.usuario_de(p_token);
begin
  if v_usuario is null then return jsonb_build_object('ok', true); end if;
  perform pg_advisory_xact_lock(hashtext('comanda-rev'));
  delete from privado.sesiones where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
  if p_terminar then
    update public.turnos set datos = datos || jsonb_build_object('fin', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
      where datos ->> 'usuarioId' = v_usuario and datos ->> 'fin' is null;
  end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.autorizar_accion(p_token text, p_aprueba text, p_pin text, p_permiso text, p_detalle text, p_monto numeric default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_solicita text := privado.usuario_de(p_token); problema text; a jsonb; k text := gen_random_uuid()::text;
begin
  if v_solicita is null then return jsonb_build_object('error', 'Tu sesión venció. Bloquea y vuelve a entrar con tu PIN.', 'codigo', 'sesion'); end if;
  if coalesce(p_permiso, '') not like 'aut\_%' or not privado.puede(p_aprueba, p_permiso) then
    return jsonb_build_object('error', 'Esa persona no puede aprobar esta acción.');
  end if;
  problema := privado.probar_pin(p_aprueba, p_pin);
  a := jsonb_strip_nulls(jsonb_build_object('id', k, 'fecha', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'permiso', p_permiso,
    'detalle', left(p_detalle, 300), 'monto', p_monto, 'solicitaId', v_solicita, 'apruebaId', p_aprueba,
    'resultado', case when problema is null then 'aprobada' else 'rechazada' end, 'usada', false));
  insert into public.autorizaciones (id, datos) values (k, a);
  return jsonb_strip_nulls(jsonb_build_object('error', problema, 'autorizacion', a));
end $$;

create or replace function public.guardar_usuario(p_token text, p_usuario jsonb, p_pin text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_yo text := privado.usuario_de(p_token); k text := p_usuario ->> 'id'; problema text; v_activo boolean := coalesce((p_usuario ->> 'activo')::boolean, true);
begin
  if v_yo is null then return jsonb_build_object('error', 'Tu sesión venció. Bloquea y vuelve a entrar con tu PIN.', 'codigo', 'sesion'); end if;
  if not privado.puede(v_yo, 'equipo') then return jsonb_build_object('error', 'Tu perfil no puede gestionar el equipo.'); end if;
  if coalesce(trim(p_usuario ->> 'nombre'), '') = '' then return jsonb_build_object('error', 'Escribe un nombre.'); end if;
  if not exists (select 1 from public.perfiles where id = p_usuario ->> 'perfilId' and not borrado) then return jsonb_build_object('error', 'Elige un perfil.'); end if;
  if coalesce(jsonb_typeof(p_usuario -> 'permisosPropios'), 'null') not in ('null', 'array') then return jsonb_build_object('error', 'Permisos no válidos.'); end if;
  if p_pin is not null then
    problema := privado.problema_pin(p_pin);
    if problema is not null then return jsonb_build_object('error', problema); end if;
  elsif k is null then return jsonb_build_object('error', 'Asigna un PIN de 6 dígitos.');
  end if;
  if k = v_yo and not v_activo then return jsonb_build_object('error', 'No puedes desactivar tu propio perfil.'); end if;
  perform pg_advisory_xact_lock(hashtext('comanda-equipo'));
  if k is null then
    select '#' || lpad((coalesce(max(substring(id from '^#(\d+)$')::int), 0) + 1)::text, 2, '0') into k from public.usuarios;
  elsif not exists (select 1 from public.usuarios where id = k) then return jsonb_build_object('error', 'Esa persona ya no existe.');
  end if;
  begin
    insert into public.usuarios (id, datos)
      values (k, jsonb_strip_nulls(jsonb_build_object('id', k, 'nombre', left(trim(p_usuario ->> 'nombre'), 60), 'perfilId', p_usuario ->> 'perfilId',
        'activo', v_activo, 'permisosPropios', p_usuario -> 'permisosPropios')))
      on conflict (id) do update set datos = excluded.datos;
    if p_pin is not null then perform privado.poner_pin(k, p_pin); end if;
    if not privado.queda_admin() then raise exception using errcode = 'P0001', message = 'sin admin'; end if;
  exception when sqlstate 'P0001' then
    return jsonb_build_object('error', 'Debe quedar al menos una persona activa, con PIN, que pueda configurar y gestionar el equipo.');
  end;
  if not v_activo or (p_pin is not null and k <> v_yo) then delete from privado.sesiones where usuario_id = k; end if;
  return jsonb_build_object('id', k);
end $$;

create or replace function public.guardar_perfil(p_token text, p_perfil jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_yo text := privado.usuario_de(p_token);
begin
  if v_yo is null then return jsonb_build_object('error', 'Tu sesión venció. Bloquea y vuelve a entrar con tu PIN.', 'codigo', 'sesion'); end if;
  if not privado.puede(v_yo, 'equipo') then return jsonb_build_object('error', 'Tu perfil no puede gestionar el equipo.'); end if;
  if coalesce(trim(p_perfil ->> 'nombre'), '') = '' then return jsonb_build_object('error', 'Escribe un nombre para el perfil.'); end if;
  if coalesce(jsonb_typeof(p_perfil -> 'permisos'), '') <> 'array' then return jsonb_build_object('error', 'Permisos no válidos.'); end if;
  perform pg_advisory_xact_lock(hashtext('comanda-equipo'));
  begin
    update public.perfiles set datos = jsonb_build_object('id', id, 'nombre', left(trim(p_perfil ->> 'nombre'), 60), 'permisos', p_perfil -> 'permisos',
      'vistaSimple', coalesce((p_perfil ->> 'vistaSimple')::boolean, false)) where id = p_perfil ->> 'id' and not borrado;
    if not found then return jsonb_build_object('error', 'Ese perfil ya no existe.'); end if;
    if not privado.queda_admin() then raise exception using errcode = 'P0001', message = 'sin admin'; end if;
  exception when sqlstate 'P0001' then
    return jsonb_build_object('error', 'Debe quedar al menos una persona activa, con PIN, que pueda configurar y gestionar el equipo.');
  end;
  return jsonb_build_object('ok', true);
end $$;

-- Las funciones nacen abiertas a cualquiera: se cierran todas y se abren solo a los equipos con cuenta.
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as firma, n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'privado' or (n.nspname = 'public' and p.proname in
      ('equipo_estado','iniciar_local','iniciar_turno','cerrar_sesion','autorizar_accion','guardar_usuario','guardar_perfil')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.firma);
    if f.nspname = 'public' or f.proname = 'es_equipo' then execute format('grant execute on function %s to authenticated', f.firma); end if;
  end loop;
end $$;

commit;
notify pgrst, 'reload schema';
select 'Listo: Comanda quedó instalada' as resultado, (select count(*) from privado.miembros) as cuentas_autorizadas;
