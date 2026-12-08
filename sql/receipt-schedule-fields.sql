-- Add the fields already sent by the receipt form. Existing rows and stock stay intact.
alter table public.stock_receipts
  add column if not exists item_type text,
  add column if not exists supply_id text,
  add column if not exists order_date date,
  add column if not exists factory_date date;
notify pgrst, 'reload schema';
