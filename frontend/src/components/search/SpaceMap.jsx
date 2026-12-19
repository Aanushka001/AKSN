import L from 'leaflet';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CircleMarker, MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import { formatRupees } from '../../lib/time';
import { spaceLevel, vehiclesAt } from '../../lib/vehicles';
import { useTheme } from '../../theme/ThemeProvider';
import { LocateIcon, VehicleIcon, vehicleIconHtml } from '../icons';
import { AvailabilityBadge } from './SpaceCard';

const INDIA_CENTER = [22.5, 79];

// OpenStreetMap tiles in both themes; dark mode recolours them with a CSS filter
// (.map-tiles-dark in styles/map.css), so no tile service account or key is needed.
const TILES = {
  url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  subdomains: 'abc',
};

// A pin with a car and/or bike icon and the number of free spots for each.
// The tip of the pin sits on the location (see .map-pin in styles/map.css).
// Identical pins share one icon object, so Leaflet only redraws pins whose numbers changed.
const iconCache = new Map();
function pinIcon(space, active) {
  const rows = vehiclesAt(space)
    .map((v) => `<span class="map-pin-row">${vehicleIconHtml[v.type]}<b>${Number(space[v.available])}</b></span>`)
    .join('');
  const html = `<div class="map-pin is-${spaceLevel(space)}${active ? ' is-active' : ''}">${rows}</div>`;
  if (!iconCache.has(html)) {
    if (iconCache.size > 500) iconCache.clear();
    iconCache.set(html, L.divIcon({ className: 'map-pin-anchor', html, iconSize: [0, 0], iconAnchor: [0, 0], popupAnchor: [0, -46] }));
  }
  return iconCache.get(html);
}

// Zooms to fit the results whenever a new set of places is shown.
function FitToResults({ spaces }) {
  const map = useMap();
  const key = spaces.map((s) => s.id).join(',');
  useEffect(() => {
    const points = spaces.filter((s) => s.latitude != null).map((s) => [s.latitude, s.longitude]);
    if (points.length === 1) map.setView(points[0], 15);
    else if (points.length > 1) map.fitBounds(points, { padding: [48, 48], maxZoom: 15 });
    // Only when the set of places changes, not when their counts update.
  }, [key]);
  return null;
}

// Pans to a place when it is picked from the list ("Show on map").
function FocusOn({ space, token }) {
  const map = useMap();
  useEffect(() => {
    if (space?.latitude != null) map.flyTo([space.latitude, space.longitude], Math.max(map.getZoom(), 15), { duration: 0.6 });
  }, [token]);
  return null;
}

// The map's size changes when the List / Split / Map view changes.
function ResizeWatcher({ view }) {
  const map = useMap();
  useEffect(() => {
    const timer = setTimeout(() => map.invalidateSize(), 50);
    return () => clearTimeout(timer);
  }, [view, map]);
  return null;
}

function LocateButton({ onLocated }) {
  const map = useMap();
  const [state, setState] = useState('idle'); // idle | busy | denied
  const box = useRef(null);

  // Clicks and scrolls on the button must not also drag or zoom the map.
  useEffect(() => {
    if (!box.current) return;
    L.DomEvent.disableClickPropagation(box.current);
    L.DomEvent.disableScrollPropagation(box.current);
  }, []);

  function locate() {
    if (!navigator.geolocation) return setState('denied');
    setState('busy');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const point = [coords.latitude, coords.longitude];
        onLocated(point);
        map.flyTo(point, 14, { duration: 0.8 });
        setState('idle');
      },
      () => setState('denied'),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  return (
    <div className="map-control" ref={box}>
      <button type="button" className="icon-button raised" onClick={locate} disabled={state === 'busy'} aria-label="Show my location" title="Show my location">
        <LocateIcon size={18} />
      </button>
      {state === 'denied' && <span className="map-control-note">Location not available</span>}
    </div>
  );
}

function SpacePopup({ space, onBook }) {
  return (
    <div className="map-popup">
      <strong>{space.name}</strong>
      <span className="muted small">{space.address || space.city}</span>
      {vehiclesAt(space).map((vehicle) => (
        <div key={vehicle.type} className="map-popup-row">
          <VehicleIcon type={vehicle.type} size={18} />
          <span>
            {formatRupees(space[vehicle.rate])}/h <AvailabilityBadge free={space[vehicle.available]} capacity={space[vehicle.capacity]} />
          </span>
          <button type="button" className="button small" disabled={space[vehicle.available] === 0} onClick={() => onBook(space, vehicle)}>
            Book
          </button>
        </div>
      ))}
    </div>
  );
}

// Map of the places in the current results.
export default function SpaceMap({ spaces, activeId, focus, view, onActivate, onBook }) {
  const { theme } = useTheme();
  const [me, setMe] = useState(null);
  const markers = useRef({});
  const mapped = useMemo(() => spaces.filter((s) => s.latitude != null && s.longitude != null), [spaces]);

  // Open the popup of a place picked from the list.
  useEffect(() => {
    if (focus) markers.current[focus.id]?.openPopup();
  }, [focus]);

  return (
    <div className="map-wrap">
      <MapContainer center={INDIA_CENTER} zoom={5} scrollWheelZoom className="map" aria-label="Map of parking places">
        <TileLayer
          key={theme}
          url={TILES.url}
          attribution={TILES.attribution}
          subdomains={TILES.subdomains}
          className={theme === 'dark' ? 'map-tiles-dark' : ''}
        />
        <FitToResults spaces={mapped} />
        <FocusOn space={mapped.find((s) => s.id === focus?.id)} token={focus?.token} />
        <ResizeWatcher view={view} />
        <LocateButton onLocated={setMe} />
        {me && <CircleMarker center={me} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }} />}
        {mapped.map((space) => (
          <Marker
            key={space.id}
            position={[space.latitude, space.longitude]}
            icon={pinIcon(space, space.id === activeId)}
            zIndexOffset={space.id === activeId ? 1000 : 0}
            keyboard
            title={space.name}
            ref={(marker) => {
              if (marker) markers.current[space.id] = marker;
              else delete markers.current[space.id];
            }}
            eventHandlers={{
              mouseover: () => onActivate(space.id),
              click: () => onActivate(space.id, { scroll: true }),
            }}
          >
            <Popup>
              <SpacePopup space={space} onBook={onBook} />
            </Popup>
          </Marker>
        ))}
      </MapContainer>
      <div className="map-legend" aria-hidden="true">
        <span><i className="is-free" /> Available</span>
        <span><i className="is-low" /> Filling up</span>
        <span><i className="is-full" /> Full</span>
      </div>
    </div>
  );
}
