\set ON_ERROR_STOP on
create or replace function pg_temp.ok(b boolean, que text) returns text language plpgsql as
$$ begin if b is not true then raise exception 'FALLA: %', que; end if; return 'ok · ' || que; end $$;
create or replace function pg_temp.negado(q text) returns boolean language plpgsql as
$$ begin execute q; return false; exception when insufficient_privilege then return true; end $$;
create temp table v (k text primary key, x text);
grant all on v to authenticated, anon;
\pset tuples_only on

set role anon;
select pg_temp.ok(pg_temp.negado('select * from public.usuarios'), 'sin cuenta no se lee');
select pg_temp.ok(pg_temp.negado('select public.iniciar_turno(''#01'',''123456'')'), 'sin cuenta no se prueba un PIN');

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000009', false);
select pg_temp.ok((public.equipo_estado() ->> 'miembro') = 'false', 'una cuenta intrusa no es miembro');
select pg_temp.ok(public.iniciar_local('[]', '[]', '#01', '739182') ? 'error', 'un intruso no crea el local');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);

\set perfiles '[{"id":"admin","nombre":"Admin","vistaSimple":false,"permisos":["equipo","configurar","aut_anular"]},{"id":"garzon","nombre":"Garzón","vistaSimple":true,"permisos":["mesas"]}]'
\set usuarios '[{"id":"#01","nombre":"Rosa","perfilId":"admin","activo":true,"pinHash":"x","sal":"y"},{"id":"#04","nombre":"Diego","perfilId":"garzon","activo":true}]'
select pg_temp.ok(public.iniciar_local(:'perfiles', :'usuarios', '#01', '123456') ->> 'error' like '%fácil%', 'rechaza PIN obvio');
select pg_temp.ok(public.iniciar_local(:'perfiles', :'usuarios', '#04', '739182') ? 'error', 'el primer PIN debe ser de un administrador');
select pg_temp.ok((select count(*) = 0 from public.usuarios), 'si falla no deja datos a medias');
select pg_temp.ok(public.iniciar_local(:'perfiles', :'usuarios', '#01', '739182') ? 'ok', 'crea el local');
select pg_temp.ok(public.iniciar_local(:'perfiles', :'usuarios', '#01', '555123') ? 'error', 'no se puede crear dos veces');
select pg_temp.ok((select not bool_or(datos ? 'pinHash' or datos ? 'sal') from public.usuarios), 'no guarda claves en la tabla visible');
select pg_temp.ok(pg_temp.negado('select * from privado.pins'), 'un equipo no lee los PIN cifrados');
select pg_temp.ok(pg_temp.negado('select * from privado.sesiones'), 'un equipo no lee las sesiones');
select pg_temp.ok(pg_temp.negado('select privado.poner_pin(''#01'',''000000'')'), 'un equipo no cambia PIN por detrás');
select pg_temp.ok(pg_temp.negado('update public.usuarios set datos = ''{}'''), 'un equipo no escribe directo');
select pg_temp.ok(pg_temp.negado('insert into public.autorizaciones(id,datos) values (''x'',''{}'')'), 'un equipo no inventa autorizaciones');
select pg_temp.ok(pg_temp.negado('delete from public.cuentas'), 'un equipo no borra cuentas');

select pg_temp.ok(public.iniciar_turno('#04', '111222') ->> 'error' like '%no tiene PIN%', 'sin PIN asignado no entra');
insert into v select 'admin', public.iniciar_turno('#01', '739182') ->> 'token';
select pg_temp.ok((select length(x) = 64 from v where k = 'admin'), 'PIN correcto abre sesión');
select pg_temp.ok((select count(*) = 1 from public.turnos), 'abre un turno');
select public.iniciar_turno('#01', '739182') \g /dev/null
select pg_temp.ok((select count(*) = 1 from public.turnos), 'volver a entrar no duplica el turno');

select pg_temp.ok(public.guardar_usuario((select x from v), '{"id":"#04","nombre":"Diego","perfilId":"garzon","activo":true}', '482915') ->> 'id' = '#04', 'el administrador asigna PIN');
insert into v select 'garzon', public.iniciar_turno('#04', '482915') ->> 'token';
select pg_temp.ok(public.guardar_usuario((select x from v where k = 'garzon'), '{"id":"#04","nombre":"D","perfilId":"admin","activo":true}') ->> 'error' like '%no puede%', 'un garzón no se sube de perfil');
select pg_temp.ok(public.guardar_perfil('falso', '{"id":"garzon","nombre":"G","permisos":["equipo"]}') ->> 'codigo' = 'sesion', 'un token falso no sirve');
select pg_temp.ok(public.guardar_usuario((select x from v where k = 'admin'), '{"nombre":"Ana","perfilId":"garzon","activo":true}', '918273') ->> 'id' = '#05', 'asigna el siguiente ID');
select pg_temp.ok(public.guardar_perfil((select x from v where k = 'admin'), '{"id":"admin","nombre":"Admin","permisos":["mesas"]}') ->> 'error' like 'Debe quedar%', 'no deja el local sin administrador');
select pg_temp.ok((select datos -> 'permisos' ? 'equipo' from public.perfiles where id = 'admin'), 'y deshace el cambio');

select pg_temp.ok(public.autorizar_accion((select x from v where k = 'garzon'), '#04', '482915', 'aut_anular', 'x') ->> 'error' like '%no puede aprobar%', 'quien no tiene permiso no aprueba');
select pg_temp.ok(public.autorizar_accion((select x from v where k = 'garzon'), '#01', '739182', 'aut_anular', 'Schop', 4500) #>> '{autorizacion,resultado}' = 'aprobada', 'el encargado aprueba con su PIN');
select pg_temp.ok(public.autorizar_accion((select x from v where k = 'garzon'), '#01', '000001', 'aut_anular', 'Schop') ->> 'error' like 'PIN incorrecto%', 'PIN malo no aprueba');
select pg_temp.ok((select count(*) = 1 from public.autorizaciones where datos ->> 'resultado' = 'rechazada'), 'y el intento queda registrado');

select public.iniciar_turno('#05', '000001') from generate_series(1, 4) \g /dev/null
select pg_temp.ok(public.iniciar_turno('#05', '000001') ->> 'error' like '%Espera 30 s%', 'bloquea al quinto fallo');
select pg_temp.ok(public.iniciar_turno('#05', '918273') ->> 'error' like '%Espera%', 'bloqueado, ni el PIN correcto entra');
reset role;
update privado.pins set bloqueado_hasta = now() - interval '1 s' where usuario_id = '#05';
set role authenticated;
select public.iniciar_turno('#05', '000001') from generate_series(1, 4) \g /dev/null
select pg_temp.ok(public.iniciar_turno('#05', '000001') ->> 'error' like '%Espera 60 s%', 'cada bloqueo dura más');

select pg_temp.ok(public.guardar_usuario((select x from v where k = 'admin'), '{"id":"#04","nombre":"Diego","perfilId":"garzon","activo":false}') ->> 'id' = '#04', 'desactiva a una persona');
select pg_temp.ok(public.autorizar_accion((select x from v where k = 'garzon'), '#01', '739182', 'aut_anular', 'x') ->> 'codigo' = 'sesion', 'y su sesión deja de servir');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000009', false);
select pg_temp.ok((select count(*) = 0 from public.usuarios), 'una cuenta intrusa no ve al equipo');
select pg_temp.ok(public.autorizar_accion((select x from v where k = 'admin'), '#01', '739182', 'aut_anular', 'x') ->> 'codigo' = 'sesion', 'un token robado no sirve en otra cuenta');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', false);
select public.cerrar_sesion((select x from v where k = 'admin'), true) \g /dev/null
select pg_temp.ok(public.guardar_perfil((select x from v where k = 'admin'), '{}') ->> 'codigo' = 'sesion', 'cerrar sesión invalida el token');
select pg_temp.ok((select datos ? 'fin' from public.turnos where datos ->> 'usuarioId' = '#01'), 'y termina el turno');
reset role;
select pg_temp.ok((select bool_and(relrowsecurity) from pg_class c join pg_namespace n on n.oid = relnamespace where nspname = 'public' and relkind = 'r'), 'todas las tablas tienen RLS');
