-- Sample parking spaces. Safe to run more than once.
insert into public.parking_spaces
  (name, city, address, latitude, longitude, capacity_2w, capacity_4w, rate_2w, rate_4w)
select * from (values
  ('Phoenix Marketcity Parking', 'Mumbai',    'LBS Marg, Kurla West',            19.0866, 72.8890, 120, 60, 20.00, 60.00),
  ('Bandra Kurla Complex P2',    'Mumbai',    'G Block, BKC',                    19.0660, 72.8680,  80, 40, 25.00, 80.00),
  ('FC Road Multi-level',        'Pune',      'Fergusson College Road, Shivajinagar', 18.5236, 73.8414, 150, 30, 10.00, 40.00),
  ('Hinjewadi Phase 1 Lot',      'Pune',      'Rajiv Gandhi Infotech Park',      18.5913, 73.7389, 200, 90, 10.00, 30.00),
  ('MG Road Metro Parking',      'Bengaluru', 'MG Road, near metro station',     12.9756, 77.6066,  60, 25, 20.00, 50.00),
  ('Koramangala 5th Block',      'Bengaluru', '80 Feet Road, Koramangala',       12.9352, 77.6245,  90, 35, 15.00, 45.00),
  ('Connaught Place Palika',     'Delhi',     'Palika Bazaar, Connaught Place',  28.6315, 77.2167, 100, 70, 20.00, 60.00),
  ('Saket Select City Walk',     'Delhi',     'Press Enclave Road, Saket',       28.5286, 77.2190,  70, 50, 30.00, 80.00),
  ('Load Test Lot',              'Testville', 'Used by the concurrency test',    null,    null,      1,  1,  0.00,  0.00)
) as v(name, city, address, latitude, longitude, capacity_2w, capacity_4w, rate_2w, rate_4w)
where not exists (select 1 from public.parking_spaces p where p.name = v.name);
