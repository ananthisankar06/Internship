-- =====================================================================
-- FoodLoop — Complete Supabase PostgreSQL Schema, RLS & Atomic RPCs
-- Tagline: "Save Food, Save Money, Reduce Waste."
-- Currency: INR (₹) · Platform Commission: 15%
-- =====================================================================

create extension if not exists "pgcrypto";

-- 1. ENUMS
create type public.user_role as enum ('customer', 'restaurant', 'admin');
create type public.restaurant_status as enum ('pending', 'approved', 'rejected', 'suspended');
create type public.diet_type as enum ('veg', 'non-veg', 'vegan');
create type public.listing_status as enum ('active', 'sold_out', 'expired', 'removed');
create type public.order_status as enum ('ready', 'collected', 'cancelled');
create type public.complaint_status as enum ('open', 'resolved', 'dismissed');

-- 2. PROFILES (Admin cannot be self-assigned during public signup)
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  display_name text not null,
  role public.user_role not null default 'customer'
    check (role in ('customer', 'restaurant', 'admin')),
  area text default 'Indiranagar, Bengaluru',
  phone text,
  favorites uuid[] default '{}',
  meals_rescued integer not null default 0 check (meals_rescued >= 0),
  money_saved numeric(12,2) not null default 0 check (money_saved >= 0),
  is_suspended boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Prevent public signup from creating admin accounts
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_role text;
begin
  requested_role := coalesce(new.raw_user_meta_data->>'role', 'customer');
  if requested_role not in ('customer', 'restaurant') then
    requested_role := 'customer';
  end if;

  insert into public.profiles (id, email, display_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
    requested_role::public.user_role
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 3. RESTAURANTS (Require Admin approval before listings go public)
create table public.restaurants (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null,
  cuisine text not null default 'Multi-Cuisine',
  area text not null,
  address text not null,
  fssai_number text not null unique check (fssai_number ~ '^[0-9]{10,20}$'),
  status public.restaurant_status not null default 'pending',
  lat double precision not null,
  lng double precision not null,
  rating_avg numeric(3,2) not null default 4.5,
  rating_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 4. FOOD LISTINGS
create table public.listings (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references public.restaurants(id) on delete cascade,
  title text not null,
  description text default '',
  category text not null,
  diet public.diet_type not null default 'veg',
  photo_url text,
  area text not null,
  original_price numeric(10,2) not null check (original_price > 0),
  discount_price numeric(10,2) not null check (discount_price >= 0 and discount_price <= original_price),
  initial_quantity integer not null check (initial_quantity > 0),
  quantity_left integer not null check (quantity_left >= 0),
  pickup_start text not null,
  pickup_end text not null,
  prepared_at timestamptz not null default now(),
  best_before timestamptz not null,
  allergens text[] not null default '{}',
  safe_confirmed boolean not null default false check (safe_confirmed = true),
  featured boolean not null default false,
  status public.listing_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_listings_active on public.listings (status, best_before) where status = 'active';
create index idx_listings_restaurant on public.listings (restaurant_id);

-- 5. ORDERS (Server-side totals, 15% commission, single-use 4-digit pickup code)
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id),
  restaurant_id uuid not null references public.restaurants(id),
  listing_id uuid not null references public.listings(id),
  quantity integer not null check (quantity > 0),
  unit_original_price numeric(10,2) not null,
  unit_discount_price numeric(10,2) not null,
  total_amount numeric(10,2) not null,
  saved_amount numeric(10,2) not null,
  commission_rate numeric(4,2) not null default 0.15,
  commission_amount numeric(10,2) not null,
  restaurant_share numeric(10,2) not null,
  pickup_code char(4) not null,
  pickup_code_used boolean not null default false,
  pickup_window text not null,
  payment_method text not null check (payment_method in ('demo_upi', 'demo_card', 'demo_pay_at_pickup')),
  status public.order_status not null default 'ready',
  rating integer check (rating between 1 and 5),
  review_text text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_orders_customer on public.orders (customer_id, created_at desc);
create index idx_orders_restaurant on public.orders (restaurant_id, created_at desc);

-- 6. COMPLAINTS
create table public.complaints (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id),
  listing_id uuid references public.listings(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  category text not null check (category in ('Safety', 'Quality', 'Pickup', 'Quantity', 'Other')),
  message text not null,
  status public.complaint_status not null default 'open',
  resolution_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- =====================================================================
-- HELPER ROLE FUNCTIONS
-- =====================================================================
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and not is_suspended
  );
$$;

-- =====================================================================
-- ATOMIC ORDER PLACEMENT RPC (Stock NEVER goes below zero; server pricing)
-- =====================================================================
create or replace function public.place_food_order(
  p_listing_id uuid,
  p_quantity integer,
  p_payment_method text
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_listing public.listings%rowtype;
  v_restaurant public.restaurants%rowtype;
  v_order public.orders%rowtype;
  v_total numeric(10,2);
  v_saved numeric(10,2);
  v_commission numeric(10,2);
  v_share numeric(10,2);
  v_code char(4);
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if p_quantity is null or p_quantity <= 0 or p_quantity > 10 then
    raise exception 'Invalid quantity';
  end if;

  -- Row-level lock prevents race conditions on simultaneous orders
  select * into v_listing
  from public.listings
  where id = p_listing_id
  for update;

  if not found then
    raise exception 'Listing not found';
  end if;

  if v_listing.status <> 'active' or v_listing.best_before <= now() then
    raise exception 'Listing is no longer available or has expired';
  end if;

  if v_listing.quantity_left < p_quantity then
    raise exception 'Insufficient stock remaining (% left)', v_listing.quantity_left;
  end if;

  select * into v_restaurant
  from public.restaurants
  where id = v_listing.restaurant_id and status = 'approved';

  if not found then
    raise exception 'Restaurant is not approved';
  end if;

  -- Authoritative server-side calculations
  v_total := round(v_listing.discount_price * p_quantity, 2);
  v_saved := round((v_listing.original_price - v_listing.discount_price) * p_quantity, 2);
  v_commission := round(v_total * 0.15, 2);
  v_share := round(v_total - v_commission, 2);
  v_code := lpad(floor(random() * 10000)::int::text, 4, '0');

  update public.listings
  set
    quantity_left = quantity_left - p_quantity,
    status = case when quantity_left - p_quantity = 0 then 'sold_out'::public.listing_status else status end,
    updated_at = now()
  where id = v_listing.id;

  insert into public.orders (
    customer_id, restaurant_id, listing_id, quantity,
    unit_original_price, unit_discount_price,
    total_amount, saved_amount, commission_rate,
    commission_amount, restaurant_share,
    pickup_code, pickup_code_used, pickup_window,
    payment_method, status
  )
  values (
    auth.uid(), v_listing.restaurant_id, v_listing.id, p_quantity,
    v_listing.original_price, v_listing.discount_price,
    v_total, v_saved, 0.15,
    v_commission, v_share,
    v_code, false, v_listing.pickup_start || ' - ' || v_listing.pickup_end,
    p_payment_method, 'ready'
  )
  returning * into v_order;

  update public.profiles
  set
    meals_rescued = meals_rescued + p_quantity,
    money_saved = money_saved + v_saved,
    updated_at = now()
  where id = auth.uid();

  return v_order;
end;
$$;

-- =====================================================================
-- SINGLE-USE 4-DIGIT PICKUP CODE VERIFICATION RPC
-- =====================================================================
create or replace function public.verify_pickup_code(
  p_order_id uuid,
  p_code text
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders%rowtype;
  v_is_owner boolean;
begin
  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;

  select exists (
    select 1 from public.restaurants
    where id = v_order.restaurant_id and owner_id = auth.uid()
  ) into v_is_owner;

  if not (v_is_owner or public.is_admin()) then
    raise exception 'Not authorized to verify this order';
  end if;

  if v_order.pickup_code_used or v_order.status <> 'ready' then
    raise exception 'Pickup code already used or order is not ready';
  end if;

  if v_order.pickup_code <> trim(p_code) then
    raise exception 'Invalid 4-digit pickup code';
  end if;

  update public.orders
  set
    pickup_code_used = true,
    status = 'collected',
    updated_at = now()
  where id = p_order_id
  returning * into v_order;

  return v_order;
end;
$$;

-- =====================================================================
-- ROW LEVEL SECURITY (RLS)
-- =====================================================================
alter table public.profiles enable row level security;
alter table public.restaurants enable row level security;
alter table public.listings enable row level security;
alter table public.orders enable row level security;
alter table public.complaints enable row level security;

-- Profiles
create policy "Users read own profile or admin reads all"
  on public.profiles for select
  using (auth.uid() = id or public.is_admin());

create policy "Users update own non-privileged profile fields"
  on public.profiles for update
  using (auth.uid() = id)
  with check (
    auth.uid() = id
    and role = (select p.role from public.profiles p where p.id = auth.uid())
    and is_suspended = (select p.is_suspended from public.profiles p where p.id = auth.uid())
  );

create policy "Admins manage profiles"
  on public.profiles for all
  using (public.is_admin());

-- Restaurants
create policy "Public reads approved restaurants"
  on public.restaurants for select
  using (status = 'approved' or owner_id = auth.uid() or public.is_admin());

create policy "Restaurant owner registers pending kitchen"
  on public.restaurants for insert
  with check (owner_id = auth.uid() and status = 'pending');

create policy "Owner updates non-status details"
  on public.restaurants for update
  using (owner_id = auth.uid())
  with check (
    owner_id = auth.uid()
    and status = (select r.status from public.restaurants r where r.id = id)
  );

create policy "Admin manages all restaurants"
  on public.restaurants for all
  using (public.is_admin());

-- Listings
create policy "Public reads active non-expired listings"
  on public.listings for select
  using (
    (status = 'active' and quantity_left > 0 and best_before > now())
    or exists (select 1 from public.restaurants r where r.id = restaurant_id and r.owner_id = auth.uid())
    or public.is_admin()
  );

create policy "Approved restaurant owner creates listings"
  on public.listings for insert
  with check (
    exists (
      select 1 from public.restaurants r
      where r.id = restaurant_id and r.owner_id = auth.uid() and r.status = 'approved'
    )
    and safe_confirmed = true
  );

create policy "Owner updates own listings"
  on public.listings for update
  using (exists (select 1 from public.restaurants r where r.id = restaurant_id and r.owner_id = auth.uid()));

create policy "Owner or admin deletes listings"
  on public.listings for delete
  using (
    exists (select 1 from public.restaurants r where r.id = restaurant_id and r.owner_id = auth.uid())
    or public.is_admin()
  );

-- Orders (no direct client insert; use place_food_order RPC)
create policy "Customer, restaurant owner, or admin reads order"
  on public.orders for select
  using (
    customer_id = auth.uid()
    or exists (select 1 from public.restaurants r where r.id = restaurant_id and r.owner_id = auth.uid())
    or public.is_admin()
  );

create policy "Customer submits rating after collection"
  on public.orders for update
  using (customer_id = auth.uid() and status = 'collected')
  with check (customer_id = auth.uid() and status = 'collected');

-- Complaints
create policy "Reporter or admin reads complaints"
  on public.complaints for select
  using (reporter_id = auth.uid() or public.is_admin());

create policy "Signed-in user files complaint"
  on public.complaints for insert
  with check (reporter_id = auth.uid() and status = 'open');

create policy "Admin resolves complaints"
  on public.complaints for update
  using (public.is_admin());

-- =====================================================================
-- REALTIME & STORAGE SETUP
-- =====================================================================
alter publication supabase_realtime add table public.orders;
alter publication supabase_realtime add table public.listings;

-- Storage bucket 'food-photos' (create in Supabase Dashboard -> Storage):
-- insert into storage.buckets (id, name, public) values ('food-photos', 'food-photos', true);
-- Policy: Allow authenticated restaurants to upload, public to read.
