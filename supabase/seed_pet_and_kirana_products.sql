-- Seed / Update Pet Store Products in Supabase master_products table
-- Run this in Supabase SQL Editor (after running supabase/setup_all.sql).

INSERT INTO master_products (
  barcode, sku, name, brand, category, unit, pack_size, mrp, default_selling_price, default_cost_price, tax_rate, hsn_code, is_active
) VALUES
  ('8901389001013', 'PEDIGREE-ADULT-1.2KG', 'Pedigree Adult Chicken & Veg Dog Food', 'Pedigree', 'Pet Care', 'pack', '1.2 kg', 310, 295, 248, 18, '2309', true),
  ('8901389002027', 'WHISKAS-CAT-1.1KG', 'Whiskas Ocean Fish Adult Cat Food', 'Whiskas', 'Pet Care', 'pack', '1.1 kg', 420, 399, 340, 18, '2309', true),
  ('8906043140014', 'DROOLS-PUPPY-1KG', 'Drools Focus Puppy Dog Food', 'Drools', 'Pet Care', 'pack', '1 kg', 340, 320, 268, 18, '2309', true),
  ('8904256001014', 'PET-SHAMPOO-200ML', 'Himalaya Erina-EP Pet Coat Cleanser', 'Himalaya', 'Pet Care', 'pcs', '200 ml', 245, 230, 188, 18, '3305', true),
  ('8906043145552', 'CAT-LITTER-5KG', 'Purepet Clumping Lavender Cat Litter', 'Purepet', 'Pet Care', 'pack', '5 kg', 399, 375, 310, 12, '2508', true),
  ('8901389003031', 'PEDIGREE-POUCH-70G', 'Pedigree Chicken & Liver Chunks Gravy Pouch', 'Pedigree', 'Pet Care', 'pack', '70 g', 45, 42, 34, 18, '2309', true),
  ('8901389004045', 'WHISKAS-TUNA-85G', 'Whiskas Tuna in Jelly Adult Cat Wet Pouch', 'Whiskas', 'Pet Care', 'pack', '85 g', 50, 48, 39, 18, '2309', true),
  ('8901389005059', 'DENTASTIX-MED-77G', 'Pedigree Dentastix Oral Care Dog Treats', 'Pedigree', 'Pet Care', 'pack', '77 g (3 Sticks)', 110, 105, 86, 18, '2309', true),
  ('8850125001122', 'MEO-CREAMY-TREATS-60G', 'Me-O Creamy Cat Treats Salmon Flavour', 'Me-O', 'Pet Care', 'pack', '60 g (4 x 15 g)', 135, 125, 98, 18, '2309', true),
  ('8906043146665', 'DROOLS-CALCIUM-BONE-100G', 'Drools Absolute Calcium Bone Jar', 'Drools', 'Pet Care', 'pcs', '100 g', 160, 149, 118, 18, '2309', true),
  ('3182550702157', 'ROYAL-CANIN-MINI-1KG', 'Royal Canin Mini Adult Dry Dog Food', 'Royal Canin', 'Pet Care', 'pack', '1 kg', 980, 920, 790, 18, '2309', true),
  ('8904256002028', 'HIMALAYA-TICK-POWDER-100G', 'Himalaya Erina Plus Anti-Tick & Flea Powder', 'Himalaya', 'Pet Care', 'pcs', '100 g', 190, 178, 145, 18, '3307', true),
  ('8906123001018', 'PET-BOWL-SS-500ML', 'Anti-Skid Stainless Steel Pet Feeding Bowl', 'Petsworld', 'Pet Care', 'pcs', '500 ml', 220, 199, 140, 12, '7323', true)
ON CONFLICT (barcode) DO UPDATE SET
  sku = EXCLUDED.sku,
  name = EXCLUDED.name,
  brand = EXCLUDED.brand,
  category = EXCLUDED.category,
  unit = EXCLUDED.unit,
  pack_size = EXCLUDED.pack_size,
  mrp = EXCLUDED.mrp,
  default_selling_price = EXCLUDED.default_selling_price,
  default_cost_price = EXCLUDED.default_cost_price,
  tax_rate = EXCLUDED.tax_rate,
  hsn_code = EXCLUDED.hsn_code,
  is_active = EXCLUDED.is_active,
  updated_at = now();
