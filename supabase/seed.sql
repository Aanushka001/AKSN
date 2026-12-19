-- Sample parking data: 20 hand-picked spaces plus 200 generated spaces in each
-- of 100 Indian cities (about 20,000 in total).
-- Run after the migrations. Safe to run more than once: names are unique per
-- city, so existing rows are skipped.

-- Hand-picked spaces --------------------------------------------------------
insert into public.parking_spaces
  (name, city, address, latitude, longitude, capacity_2w, capacity_4w, rate_2w, rate_4w)
values
  ('Phoenix Marketcity Parking', 'Mumbai',    'LBS Marg, Kurla West',                 19.0866, 72.8890, 120, 60, 20, 60),
  ('Bandra Kurla Complex P2',    'Mumbai',    'G Block, BKC',                         19.0660, 72.8680,  80, 40, 25, 80),
  ('Lower Parel Multi-level',    'Mumbai',    'Senapati Bapat Marg, Lower Parel',     18.9953, 72.8258,  60, 45, 30, 90),
  ('Andheri Station East Lot',   'Mumbai',    'Teli Gali, Andheri East',              19.1176, 72.8490, 150, 25, 15, 50),
  ('FC Road Multi-level',        'Pune',      'Fergusson College Road, Shivajinagar', 18.5236, 73.8414, 150, 30, 10, 40),
  ('Hinjewadi Phase 1 Lot',      'Pune',      'Rajiv Gandhi Infotech Park',           18.5913, 73.7389, 200, 90, 10, 30),
  ('Koregaon Park Lane 7',       'Pune',      'Lane 7, Koregaon Park',                18.5362, 73.8940,  70, 20, 15, 50),
  ('MG Road Metro Parking',      'Bengaluru', 'MG Road, near metro station',          12.9756, 77.6066,  60, 25, 20, 50),
  ('Koramangala 5th Block',      'Bengaluru', '80 Feet Road, Koramangala',            12.9352, 77.6245,  90, 35, 15, 45),
  ('Whitefield ITPL Parking',    'Bengaluru', 'ITPL Main Road, Whitefield',           12.9857, 77.7356, 180, 80, 10, 35),
  ('Indiranagar 100 Feet Road',  'Bengaluru', '100 Feet Road, Indiranagar',           12.9719, 77.6412,  50, 15, 20, 60),
  ('Connaught Place Palika',     'Delhi',     'Palika Bazaar, Connaught Place',       28.6315, 77.2167, 100, 70, 20, 60),
  ('Saket Select City Walk',     'Delhi',     'Press Enclave Road, Saket',            28.5286, 77.2190,  70, 50, 30, 80),
  ('Karol Bagh Multi-level',     'Delhi',     'Ajmal Khan Road, Karol Bagh',          28.6519, 77.1909, 120, 60, 15, 40),
  ('HITEC City Cyber Towers',    'Hyderabad', 'Cyber Towers, HITEC City',             17.4504, 78.3810, 160, 70, 10, 40),
  ('Banjara Hills Road No. 1',   'Hyderabad', 'Road No. 1, Banjara Hills',            17.4126, 78.4482,  60, 30, 20, 50),
  ('T. Nagar Pondy Bazaar',      'Chennai',   'Pondy Bazaar, T. Nagar',               13.0418, 80.2341,  90, 30, 15, 50),
  ('OMR Tidel Park',             'Chennai',   'Rajiv Gandhi Salai, Taramani',         12.9893, 80.2483, 140, 60, 10, 30),
  ('Park Street Parking',        'Kolkata',   'Park Street, Mullick Bazar',           22.5530, 88.3520,  80, 35, 15, 40),
  ('Salt Lake Sector V',         'Kolkata',   'Sector V, Bidhannagar',                22.5735, 88.4331, 130, 55, 10, 30)
on conflict do nothing;

-- Generated spaces: 100 cities x 25 areas x 8 kinds of parking ---------------
with cities (city, state, lat, lng, tier) as (
  values
    ('Mumbai', 'Maharashtra', 19.0760, 72.8777, 1), ('Delhi', 'Delhi', 28.6139, 77.2090, 1),
    ('Bengaluru', 'Karnataka', 12.9716, 77.5946, 1), ('Hyderabad', 'Telangana', 17.3850, 78.4867, 1),
    ('Chennai', 'Tamil Nadu', 13.0827, 80.2707, 1), ('Kolkata', 'West Bengal', 22.5726, 88.3639, 1),
    ('Pune', 'Maharashtra', 18.5204, 73.8567, 1), ('Ahmedabad', 'Gujarat', 23.0225, 72.5714, 1),
    ('Gurugram', 'Haryana', 28.4595, 77.0266, 1), ('Noida', 'Uttar Pradesh', 28.5355, 77.3910, 1),
    ('Jaipur', 'Rajasthan', 26.9124, 75.7873, 2), ('Surat', 'Gujarat', 21.1702, 72.8311, 2),
    ('Lucknow', 'Uttar Pradesh', 26.8467, 80.9462, 2), ('Kanpur', 'Uttar Pradesh', 26.4499, 80.3319, 2),
    ('Nagpur', 'Maharashtra', 21.1458, 79.0882, 2), ('Indore', 'Madhya Pradesh', 22.7196, 75.8577, 2),
    ('Thane', 'Maharashtra', 19.2183, 72.9781, 2), ('Bhopal', 'Madhya Pradesh', 23.2599, 77.4126, 2),
    ('Visakhapatnam', 'Andhra Pradesh', 17.6868, 83.2185, 2), ('Patna', 'Bihar', 25.5941, 85.1376, 2),
    ('Vadodara', 'Gujarat', 22.3072, 73.1812, 2), ('Ghaziabad', 'Uttar Pradesh', 28.6692, 77.4538, 2),
    ('Ludhiana', 'Punjab', 30.9010, 75.8573, 2), ('Agra', 'Uttar Pradesh', 27.1767, 78.0081, 2),
    ('Nashik', 'Maharashtra', 19.9975, 73.7898, 2), ('Faridabad', 'Haryana', 28.4089, 77.3178, 2),
    ('Meerut', 'Uttar Pradesh', 28.9845, 77.7064, 2), ('Rajkot', 'Gujarat', 22.3039, 70.8022, 2),
    ('Varanasi', 'Uttar Pradesh', 25.3176, 82.9739, 2), ('Srinagar', 'Jammu and Kashmir', 34.0837, 74.7973, 2),
    ('Aurangabad', 'Maharashtra', 19.8762, 75.3433, 2), ('Dhanbad', 'Jharkhand', 23.7957, 86.4304, 3),
    ('Amritsar', 'Punjab', 31.6340, 74.8723, 2), ('Navi Mumbai', 'Maharashtra', 19.0330, 73.0297, 2),
    ('Prayagraj', 'Uttar Pradesh', 25.4358, 81.8463, 2), ('Ranchi', 'Jharkhand', 23.3441, 85.3096, 2),
    ('Howrah', 'West Bengal', 22.5958, 88.2636, 2), ('Coimbatore', 'Tamil Nadu', 11.0168, 76.9558, 2),
    ('Jabalpur', 'Madhya Pradesh', 23.1815, 79.9864, 3), ('Gwalior', 'Madhya Pradesh', 26.2183, 78.1828, 3),
    ('Vijayawada', 'Andhra Pradesh', 16.5062, 80.6480, 2), ('Jodhpur', 'Rajasthan', 26.2389, 73.0243, 3),
    ('Madurai', 'Tamil Nadu', 9.9252, 78.1198, 2), ('Raipur', 'Chhattisgarh', 21.2514, 81.6296, 2),
    ('Kota', 'Rajasthan', 25.2138, 75.8648, 3), ('Guwahati', 'Assam', 26.1445, 91.7362, 2),
    ('Chandigarh', 'Chandigarh', 30.7333, 76.7794, 2), ('Solapur', 'Maharashtra', 17.6599, 75.9064, 3),
    ('Hubballi', 'Karnataka', 15.3647, 75.1240, 3), ('Mysuru', 'Karnataka', 12.2958, 76.6394, 2),
    ('Tiruchirappalli', 'Tamil Nadu', 10.7905, 78.7047, 3), ('Bareilly', 'Uttar Pradesh', 28.3670, 79.4304, 3),
    ('Aligarh', 'Uttar Pradesh', 27.8974, 78.0880, 3), ('Tiruppur', 'Tamil Nadu', 11.1085, 77.3411, 3),
    ('Moradabad', 'Uttar Pradesh', 28.8386, 78.7733, 3), ('Jalandhar', 'Punjab', 31.3260, 75.5762, 3),
    ('Bhubaneswar', 'Odisha', 20.2961, 85.8245, 2), ('Salem', 'Tamil Nadu', 11.6643, 78.1460, 3),
    ('Warangal', 'Telangana', 17.9689, 79.5941, 3), ('Thiruvananthapuram', 'Kerala', 8.5241, 76.9366, 2),
    ('Bhiwandi', 'Maharashtra', 19.2813, 73.0483, 3), ('Saharanpur', 'Uttar Pradesh', 29.9680, 77.5552, 3),
    ('Gorakhpur', 'Uttar Pradesh', 26.7606, 83.3732, 3), ('Guntur', 'Andhra Pradesh', 16.3067, 80.4365, 3),
    ('Bikaner', 'Rajasthan', 28.0229, 73.3119, 3), ('Amravati', 'Maharashtra', 20.9320, 77.7523, 3),
    ('Jamshedpur', 'Jharkhand', 22.8046, 86.2029, 3), ('Bhilai', 'Chhattisgarh', 21.1938, 81.3509, 3),
    ('Cuttack', 'Odisha', 20.4625, 85.8830, 3), ('Kochi', 'Kerala', 9.9312, 76.2673, 2),
    ('Udaipur', 'Rajasthan', 24.5854, 73.7125, 3), ('Dehradun', 'Uttarakhand', 30.3165, 78.0322, 2),
    ('Ajmer', 'Rajasthan', 26.4499, 74.6399, 3), ('Jammu', 'Jammu and Kashmir', 32.7266, 74.8570, 3),
    ('Mangaluru', 'Karnataka', 12.9141, 74.8560, 3), ('Belagavi', 'Karnataka', 15.8497, 74.4977, 3),
    ('Tirunelveli', 'Tamil Nadu', 8.7139, 77.7567, 3), ('Kozhikode', 'Kerala', 11.2588, 75.7804, 3),
    ('Siliguri', 'West Bengal', 26.7271, 88.3953, 3), ('Jhansi', 'Uttar Pradesh', 25.4484, 78.5685, 3),
    ('Nellore', 'Andhra Pradesh', 14.4426, 79.9865, 3), ('Kollam', 'Kerala', 8.8932, 76.6141, 3),
    ('Thrissur', 'Kerala', 10.5276, 76.2144, 3), ('Gaya', 'Bihar', 24.7914, 85.0002, 3),
    ('Rourkela', 'Odisha', 22.2604, 84.8536, 3), ('Durgapur', 'West Bengal', 23.5204, 87.3119, 3),
    ('Asansol', 'West Bengal', 23.6739, 86.9524, 3), ('Kolhapur', 'Maharashtra', 16.7050, 74.2433, 3),
    ('Bhavnagar', 'Gujarat', 21.7645, 72.1519, 3), ('Jamnagar', 'Gujarat', 22.4707, 70.0577, 3),
    ('Ujjain', 'Madhya Pradesh', 23.1765, 75.7885, 3), ('Panipat', 'Haryana', 29.3909, 76.9635, 3),
    ('Davanagere', 'Karnataka', 14.4644, 75.9218, 3), ('Muzaffarpur', 'Bihar', 26.1209, 85.3647, 3),
    ('Puducherry', 'Puducherry', 11.9416, 79.8083, 3), ('Shimla', 'Himachal Pradesh', 31.1048, 77.1734, 3),
    ('Panaji', 'Goa', 15.4909, 73.8278, 2), ('Imphal', 'Manipur', 24.8170, 93.9368, 3),
    ('Agartala', 'Tripura', 23.8315, 91.2868, 3), ('Shillong', 'Meghalaya', 25.5788, 91.8933, 3)
),
areas (area) as (
  values ('Station Road'), ('Main Market'), ('Civil Lines'), ('Bus Stand'), ('City Centre'),
         ('Old Town'), ('Railway Colony'), ('Industrial Area'), ('University Road'), ('Hospital Road'),
         ('Court Road'), ('Ring Road'), ('Lake View'), ('MG Road'), ('Nehru Nagar'),
         ('Gandhi Chowk'), ('Tech Park'), ('Sector 5'), ('Sector 12'), ('Model Town'),
         ('Cantonment'), ('Airport Road'), ('Stadium Road'), ('Mall Road'), ('New Colony')
),
kinds (kind, size_2w, size_4w, premium) as (
  values ('Parking', 1.0, 1.0, 1.0), ('Multi-level Parking', 1.6, 2.0, 1.2),
         ('Metro Parking', 1.4, 0.6, 1.0), ('Mall Parking', 1.2, 1.8, 1.3),
         ('Market Parking', 1.3, 0.5, 0.9), ('Station Parking', 1.8, 0.8, 0.9),
         ('Open Lot', 0.8, 1.2, 0.8), ('Basement Parking', 0.7, 1.0, 1.1)
),
spaces as (
  select c.*, a.area, k.*, abs(hashtext(c.city || '|' || a.area || '|' || k.kind)) as h
  from cities c cross join areas a cross join kinds k
)
insert into public.parking_spaces
  (name, city, address, latitude, longitude, capacity_2w, capacity_4w, rate_2w, rate_4w)
select
  area || ' ' || kind,
  city,
  area || ', ' || city || ', ' || state,
  round((lat + ((h % 1601) - 800) / 10000.0)::numeric, 5),
  round((lng + (((h / 1601) % 1601) - 800) / 10000.0)::numeric, 5),
  greatest(round((30 + h % 150) * size_2w), 5)::integer,
  greatest(round((10 + (h / 7) % 70) * size_4w), 2)::integer,
  round(((case tier when 1 then 20 when 2 then 15 else 10 end) * premium) + (h % 3) * 5),
  round(((case tier when 1 then 60 when 2 then 40 else 30 end) * premium) + (h % 4) * 5)
from spaces
on conflict do nothing;
