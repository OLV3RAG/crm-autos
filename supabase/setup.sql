-- Apex Drive · esquema demo para Supabase
-- Ejecutar completo en Supabase → SQL Editor.
-- Re-ejecutarlo es seguro: no duplica filas (ON CONFLICT DO NOTHING)
-- y no revierte un estatus que ya cambiaste en la app.
--
-- RLS queda abierto para anon y authenticated. Ciérralo antes de producción.
--
-- Si antes copiaste el borrador de Arquitectura (UUID + conversations),
-- bórralo y vuelve a correr este archivo:
--   drop table if exists public.messages cascade;
--   drop table if exists public.conversations cascade;
--   drop table if exists public.leads cascade;
--   drop table if exists public.vehicles cascade;

begin;

-- ---------------------------------------------------------------------------
-- Tablas
-- Ids TEXT estables (veh-porsche-911, lead-carlos, m-1) para que el carrusel
-- y el CRM usen las mismas identidades que el demo.
-- ---------------------------------------------------------------------------

create table if not exists public.vehicles (
  id text primary key,
  brand text not null,
  model text not null,
  year integer not null,
  version text not null,
  vin text not null unique,
  category text not null check (category in ('Deportivo', 'Sedán', 'SUV', 'Pickup')),
  status text not null default 'EN STOCK' check (status in ('EN STOCK', 'APARTADO', 'VENDIDO')),
  price_mxn bigint not null,
  horsepower integer not null,
  torque_nm integer not null,
  engine_label text not null,
  mileage_km integer not null default 0,
  fuel_economy_kml numeric(6, 1) not null,
  transmission text not null,
  drivetrain text not null,
  color text not null,
  image_url text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.leads (
  id text primary key,
  name text not null,
  phone text not null,
  initials text not null,
  stage text not null default 'Nuevo Lead' check (
    stage in ('Nuevo Lead', 'Cotizado', 'Prueba de Manejo', 'Escalado a Asesor')
  ),
  interest_vehicle_id text references public.vehicles (id) on delete set null,
  interest_label text not null,
  control_mode text not null default 'AI' check (control_mode in ('AI', 'HUMAN')),
  last_customer_message_at timestamptz not null default now(),
  followup_sent boolean not null default false,
  unread_count integer not null default 0,
  searched_vehicle text not null default '',
  detected_budget_mxn text not null default '',
  trade_in_vehicle text not null default '',
  escalation_reason text,
  summary_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.messages (
  id text primary key,
  lead_id text not null references public.leads (id) on delete cascade,
  sender text not null check (sender in ('customer', 'ai', 'agent', 'system')),
  body text not null,
  created_at timestamptz not null default now(),
  attached_vehicle_id text references public.vehicles (id) on delete set null,
  attached_image_url text,
  vision_summary text
);

create index if not exists messages_lead_id_created_at_idx
  on public.messages (lead_id, created_at);

create index if not exists leads_interest_vehicle_id_idx
  on public.leads (interest_vehicle_id);

comment on column public.vehicles.horsepower is 'Potencia en HP';
comment on column public.vehicles.torque_nm is 'Torque en Nm';
comment on column public.vehicles.fuel_economy_kml is 'Rendimiento en km/L';
comment on column public.vehicles.price_mxn is 'Precio de lista en pesos mexicanos';
comment on column public.vehicles.vin is 'VIN';
comment on column public.vehicles.image_url is 'URL de la foto del carrusel';

create or replace function public.apex_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists vehicles_touch_updated_at on public.vehicles;
create trigger vehicles_touch_updated_at
before update on public.vehicles
for each row execute function public.apex_touch_updated_at();

drop trigger if exists leads_touch_updated_at on public.leads;
create trigger leads_touch_updated_at
before update on public.leads
for each row execute function public.apex_touch_updated_at();

-- Replica identity full: los eventos UPDATE/DELETE de Realtime incluyen la fila completa.
alter table public.vehicles replica identity full;
alter table public.leads replica identity full;
alter table public.messages replica identity full;

-- ---------------------------------------------------------------------------
-- RLS abierto (demo). La app usa la anon key en el navegador.
-- ---------------------------------------------------------------------------

alter table public.vehicles enable row level security;
alter table public.leads enable row level security;
alter table public.messages enable row level security;

grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on public.vehicles to anon, authenticated, service_role;
grant select, insert, update, delete on public.leads to anon, authenticated, service_role;
grant select, insert, update, delete on public.messages to anon, authenticated, service_role;

drop policy if exists "apex_demo_open_vehicles" on public.vehicles;
create policy "apex_demo_open_vehicles"
  on public.vehicles
  for all
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "apex_demo_open_leads" on public.leads;
create policy "apex_demo_open_leads"
  on public.leads
  for all
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "apex_demo_open_messages" on public.messages;
create policy "apex_demo_open_messages"
  on public.messages
  for all
  to anon, authenticated
  using (true)
  with check (true);

-- ---------------------------------------------------------------------------
-- Supabase Realtime
-- Equivale a activar Realtime en vehicles, leads y messages.
-- ---------------------------------------------------------------------------

do $$
declare
  tables text[] := array['vehicles', 'leads', 'messages'];
  table_name text;
begin
  foreach table_name in array tables loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = table_name
    ) then
      execute format('alter publication supabase_realtime add table public.%I', table_name);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Semilla: 8 vehículos. created_at descendente deja al 911 al frente del carrusel.
-- Un alta nueva usa now() y queda delante de estos.
-- ---------------------------------------------------------------------------

insert into public.vehicles (
  id, brand, model, year, version, vin, category, status, price_mxn,
  horsepower, torque_nm, engine_label, mileage_km, fuel_economy_kml,
  transmission, drivetrain, color, image_url, created_at
) values
  (
    'veh-porsche-911', 'Porsche', '911 Carrera GTS', 2024, 'PDK Coupé Sport Chrono',
    'WP0AB2A9XRS224109', 'Deportivo', 'EN STOCK', 2980000,
    473, 570, '3.0L Boxer Biturbo', 4200, 9.2,
    'PDK 8 vel.', 'RWD', 'Gris Crayón Metálico',
    '/src/assets/images/car_porsche_911_1795647438593.jpg',
    now() - interval '10 minutes'
  ),
  (
    'veh-bmw-m340i', 'BMW', 'M340i xDrive', 2024, 'M Sport Edition',
    'WBA5U9C08RFN81204', 'Sedán', 'EN STOCK', 1390000,
    382, 500, '3.0L L6 TwinPower', 8500, 11.8,
    'Steptronic 8 vel.', 'AWD xDrive', 'Negro Zafiro',
    '/src/assets/images/car_bmw_m340i_1795647438507.jpg',
    now() - interval '20 minutes'
  ),
  (
    'veh-mercedes-amg-gt', 'Mercedes-AMG', 'GT 53 4MATIC+', 2023, '4-Door Coupé',
    'W1K7X6BB5PA049312', 'Deportivo', 'APARTADO', 2450000,
    429, 520, '3.0L EQ Boost Biturbo', 11200, 9.8,
    'AMG Speedshift 9G', '4MATIC+', 'Gris Selenita Magno',
    '/src/assets/images/car_mercedes_amg_gt_1795647439401.jpg',
    now() - interval '30 minutes'
  ),
  (
    'veh-audi-rs-etron', 'Audi', 'RS e-tron GT', 2024, 'Quattro Performance',
    'WA1ZZZFW9R7003821', 'Sedán', 'EN STOCK', 2690000,
    637, 830, 'Dual Motor Eléctrico', 2800, 20.5,
    '2 vel. Directa', 'e-quattro AWD', 'Gris Daytona',
    '/src/assets/images/car_audi_rs_etron_1795647439526.jpg',
    now() - interval '40 minutes'
  ),
  (
    'veh-cupra-formentor', 'CUPRA', 'Formentor VZ', 2024, '2.0 TSI 310 HP',
    'VSSZZZKMZRR019482', 'SUV', 'EN STOCK', 949000,
    310, 400, '2.0L TSI Turbo', 6400, 12.8,
    'DSG 7 vel.', '4Drive AWD', 'Azul Petróleo Mate',
    '/src/assets/images/car_cupra_formentor_1795647441421.jpg',
    now() - interval '50 minutes'
  ),
  (
    'veh-defender-110', 'Land Rover', 'Defender 110', 2024, 'X-Dynamic HSE P400',
    'SALE2FEUXR2281045', 'SUV', 'EN STOCK', 1980000,
    395, 550, '3.0L MHEV L6 Turbo', 9300, 9.6,
    'Automática 8 vel.', '4WD Terrain Response', 'Gris Cárpatos',
    '/src/assets/images/car_defender_110_1795647441124.jpg',
    now() - interval '60 minutes'
  ),
  (
    'veh-ford-raptor', 'Ford', 'F-150 Raptor', 2024, 'High-Output Fox Live',
    '1FTFW1RG0RFA62910', 'Pickup', 'EN STOCK', 2150000,
    450, 691, '3.5L EcoBoost V6', 3100, 7.5,
    'Automática 10 vel.', '4x4 Hi-Lock', 'Gris Avalancha',
    '/src/assets/images/car_ford_raptor_1795647441149.jpg',
    now() - interval '70 minutes'
  ),
  (
    'veh-toyota-tacoma', 'Toyota', 'Tacoma TRD Pro', 2024, 'i-FORCE MAX Híbrida',
    '3TYLC5LN6RT045198', 'Pickup', 'EN STOCK', 1280000,
    326, 630, '2.4L Híbrido Turbo', 1900, 11.4,
    'Automática 8 vel.', '4WD TRD', 'Underground Gris',
    '/src/assets/images/car_toyota_tacoma_1795647441118.jpg',
    now() - interval '80 minutes'
  )
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Semilla: 3 leads (Carlos, Valeria, Rodrigo) + su conversación.
-- Andrea Villalobos sigue solo en el demo local.
-- ---------------------------------------------------------------------------

insert into public.leads (
  id, name, phone, initials, stage, interest_vehicle_id, interest_label,
  control_mode, last_customer_message_at, unread_count, searched_vehicle,
  detected_budget_mxn, trade_in_vehicle, escalation_reason, summary_updated_at, created_at
) values
  (
    'lead-carlos', 'Carlos Mendoza', '+52 55 4189 2301', 'CM', 'Cotizado',
    'veh-bmw-m340i', 'BMW M340i xDrive 2024', 'AI',
    now() - interval '2 hours', 0,
    'Sedán deportivo alemán (BMW M340i xDrive 2024)',
    '$1,450,000 MXN aprox.',
    'Sin auto a cuenta confirmado',
    null,
    now() - interval '2 hours',
    now() - interval '10 minutes'
  ),
  (
    'lead-valeria', 'Valeria Ríos', '+52 33 8821 4409', 'VR', 'Nuevo Lead',
    'veh-cupra-formentor', 'CUPRA Formentor VZ 2024', 'AI',
    now() - interval '5 hours', 1,
    'SUV deportiva compacta menor a $1.1M MXN',
    '$1,000,000 MXN',
    'Por confirmar',
    null,
    now() - interval '5 hours',
    now() - interval '20 minutes'
  ),
  (
    'lead-rodrigo', 'Rodrigo Salgado', '+52 81 3012 7784', 'RS', 'Prueba de Manejo',
    'veh-ford-raptor', 'Ford F-150 Raptor 2024', 'AI',
    now() - interval '90 minutes', 0,
    'Pickup 4x4 alto desempeño (F-150 Raptor o Tacoma TRD Pro)',
    '$2,200,000 MXN',
    'Ford Lobo 2020 (pendiente foto)',
    null,
    now() - interval '90 minutes',
    now() - interval '30 minutes'
  )
on conflict (id) do nothing;

insert into public.messages (
  id, lead_id, sender, body, created_at, attached_vehicle_id
) values
  (
    'm-1', 'lead-carlos', 'customer',
    'Hola, vi el BMW M340i 2024 en su catálogo. ¿Todavía está disponible y en cuánto queda la mensualidad?',
    now() - interval '132 minutes',
    null
  ),
  (
    'm-2', 'lead-carlos', 'ai',
    '¡Hola Carlos! Sí, el BMW M340i xDrive 2024 M Sport Edition está EN STOCK por $1,390,000 MXN (8,500 km, 382 HP). Con un enganche del 20% a 48 meses, la mensualidad estimada queda alrededor de $29,760 MXN/mes. ¿Te gustaría conocer más especificaciones o evaluar algún auto a cuenta?',
    now() - interval '2 hours',
    'veh-bmw-m340i'
  ),
  (
    'm-3', 'lead-valeria', 'customer',
    'Buenas tardes, busco una SUV rápida pero que no pase de un millón de pesos. ¿Qué tienen hoy?',
    now() - interval '5 hours',
    null
  ),
  (
    'm-4', 'lead-rodrigo', 'customer',
    'Qué tal, me interesa la Ford F-150 Raptor 2024. ¿Aceptan una Lobo 2020 a cuenta?',
    now() - interval '102 minutes',
    null
  ),
  (
    'm-5', 'lead-rodrigo', 'ai',
    '¡Hola Rodrigo! La Ford F-150 Raptor 2024 está EN STOCK en $2,150,000 MXN. Claro que evaluamos toma a cuenta: si gustas enviarme una foto de tu Lobo 2020 por aquí, la analizamos de inmediato para darte una pre-valoración.',
    now() - interval '90 minutes',
    null
  )
on conflict (id) do nothing;

-- Bases ya creadas: CREATE TABLE IF NOT EXISTS no agrega columnas nuevas.
alter table public.leads add column if not exists followup_sent boolean not null default false;

-- service_role necesita privilegios de tabla, no solo políticas RLS.
grant all on table public.vehicles, public.leads, public.messages to service_role;

commit;
