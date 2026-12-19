-- Sample parking spaces. Safe to run more than once (matches on name).
insert into public.parking_spaces
  (name, city, address, latitude, longitude, capacity_2w, capacity_4w, rate_2w, rate_4w)
select * from (values
  ('Phoenix Marketcity Parking',     'Mumbai',    'LBS Marg, Kurla West',                  19.0866, 72.8890, 120,  60, 20.00, 60.00),
  ('Bandra Kurla Complex P2',        'Mumbai',    'G Block, BKC',                          19.0660, 72.8680,  80,  40, 25.00, 80.00),
  ('Lower Parel Multi-level',        'Mumbai',    'Senapati Bapat Marg, Lower Parel',      18.9953, 72.8258,  60,  45, 30.00, 90.00),
  ('Andheri Station East Lot',       'Mumbai',    'Teli Gali, Andheri East',               19.1176, 72.8490, 150,  25, 15.00, 50.00),
  ('FC Road Multi-level',            'Pune',      'Fergusson College Road, Shivajinagar',  18.5236, 73.8414, 150,  30, 10.00, 40.00),
  ('Hinjewadi Phase 1 Lot',          'Pune',      'Rajiv Gandhi Infotech Park',            18.5913, 73.7389, 200,  90, 10.00, 30.00),
  ('Koregaon Park Lane 7',           'Pune',      'Lane 7, Koregaon Park',                 18.5362, 73.8940,  70,  20, 15.00, 50.00),
  ('MG Road Metro Parking',          'Bengaluru', 'MG Road, near metro station',           12.9756, 77.6066,  60,  25, 20.00, 50.00),
  ('Koramangala 5th Block',          'Bengaluru', '80 Feet Road, Koramangala',             12.9352, 77.6245,  90,  35, 15.00, 45.00),
  ('Whitefield ITPL Parking',        'Bengaluru', 'ITPL Main Road, Whitefield',            12.9857, 77.7356, 180,  80, 10.00, 35.00),
  ('Indiranagar 100 Feet Road',      'Bengaluru', '100 Feet Road, Indiranagar',            12.9719, 77.6412,  50,  15, 20.00, 60.00),
  ('Connaught Place Palika',         'Delhi',     'Palika Bazaar, Connaught Place',        28.6315, 77.2167, 100,  70, 20.00, 60.00),
  ('Saket Select City Walk',         'Delhi',     'Press Enclave Road, Saket',             28.5286, 77.2190,  70,  50, 30.00, 80.00),
  ('Karol Bagh Multi-level',         'Delhi',     'Ajmal Khan Road, Karol Bagh',           28.6519, 77.1909, 120,  60, 15.00, 40.00),
  ('HITEC City Cyber Towers',        'Hyderabad', 'Cyber Towers, HITEC City',              17.4504, 78.3810, 160,  70, 10.00, 40.00),
  ('Banjara Hills Road No. 1',       'Hyderabad', 'Road No. 1, Banjara Hills',             17.4126, 78.4482,  60,  30, 20.00, 50.00),
  ('T. Nagar Pondy Bazaar',          'Chennai',   'Pondy Bazaar, T. Nagar',                13.0418, 80.2341,  90,  30, 15.00, 50.00),
  ('OMR Tidel Park',                 'Chennai',   'Rajiv Gandhi Salai, Taramani',          12.9893, 80.2483, 140,  60, 10.00, 30.00),
  ('Park Street Parking',            'Kolkata',   'Park Street, Mullick Bazar',            22.5530, 88.3520,  80,  35, 15.00, 40.00),
  ('Salt Lake Sector V',             'Kolkata',   'Sector V, Bidhannagar',                 22.5735, 88.4331, 130,  55, 10.00, 30.00)
) as v(name, city, address, latitude, longitude, capacity_2w, capacity_4w, rate_2w, rate_4w)
where not exists (select 1 from public.parking_spaces p where p.name = v.name);
