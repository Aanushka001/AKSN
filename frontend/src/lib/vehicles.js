// The two vehicle types, and which parking_spaces columns belong to each.
export const VEHICLES = [
  { type: '4w', label: '4-wheeler', short: 'Car', capacity: 'capacity_4w', available: 'available_4w', rate: 'rate_4w' },
  { type: '2w', label: '2-wheeler', short: 'Bike', capacity: 'capacity_2w', available: 'available_2w', rate: 'rate_2w' },
];

export const vehicleByType = Object.fromEntries(VEHICLES.map((v) => [v.type, v]));

// Vehicle types this space has spots for.
export const vehiclesAt = (space) => VEHICLES.filter((v) => space[v.capacity] > 0);

// 'free' | 'low' | 'full' for one vehicle type, used for colours on cards and the map.
export function availabilityLevel(free, capacity) {
  if (!capacity || free <= 0) return 'full';
  return free / capacity <= 0.15 ? 'low' : 'free';
}

// The best level across vehicle types: a place is only "full" when nothing is free.
export function spaceLevel(space) {
  const levels = vehiclesAt(space).map((v) => availabilityLevel(space[v.available], space[v.capacity]));
  if (levels.includes('free')) return 'free';
  if (levels.includes('low')) return 'low';
  return 'full';
}
