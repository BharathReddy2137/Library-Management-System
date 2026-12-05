-- Library Management System schema
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  role text not null default 'student' check (role in ('admin','student')),
  created_at timestamptz not null default now()
);

create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  author text not null,
  isbn text unique,
  category text not null default 'General',
  total_copies integer not null default 1 check (total_copies >= 0),
  available_copies integer not null default 1 check (available_copies >= 0),
  shelf_location text,
  cover_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (available_copies <= total_copies)
);

create table if not exists public.borrow_records (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete restrict,
  book_id uuid not null references public.books(id) on delete restrict,
  issued_at timestamptz not null default now(),
  due_at timestamptz not null,
  returned_at timestamptz,
  status text not null default 'issued' check (status in ('issued','returned')),
  issued_by uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create index if not exists borrow_records_student_idx on public.borrow_records(student_id);
create index if not exists borrow_records_book_idx on public.borrow_records(book_id);
create index if not exists borrow_records_status_idx on public.borrow_records(status);

-- New self-registered accounts always become students.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name',''), 'student')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_user();

-- RLS is enabled. The Express server uses the service-role key after verifying
-- each caller's Supabase access token and role. Do not expose the service key.
alter table public.profiles enable row level security;
alter table public.books enable row level security;
alter table public.borrow_records enable row level security;

drop policy if exists "Users can read own profile" on public.profiles;
create policy "Users can read own profile" on public.profiles
for select to authenticated using (auth.uid() = id);

drop policy if exists "Books visible to authenticated users" on public.books;
create policy "Books visible to authenticated users" on public.books
for select to authenticated using (true);

drop policy if exists "Users can read own borrow records" on public.borrow_records;
create policy "Users can read own borrow records" on public.borrow_records
for select to authenticated using (auth.uid() = student_id);

-- Optional sample books
insert into public.books (title, author, isbn, category, total_copies, available_copies, shelf_location)
values
('Atomic Habits', 'James Clear', '9780735211292', 'Self-help', 5, 5, 'A-01'),
('The Alchemist', 'Paulo Coelho', '9780061122415', 'Fiction', 4, 4, 'B-02'),
('Clean Code', 'Robert C. Martin', '9780132350884', 'Technology', 3, 3, 'C-01'),
('The Psychology of Money', 'Morgan Housel', '9780857197689', 'Finance', 2, 2, 'D-01')
on conflict (isbn) do nothing;
