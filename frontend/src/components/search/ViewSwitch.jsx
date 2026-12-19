import { ListIcon, MapIcon, SplitIcon } from '../icons';

const VIEWS = [
  { id: 'list', label: 'List', Icon: ListIcon },
  { id: 'split', label: 'List and map', Icon: SplitIcon },
  { id: 'map', label: 'Map', Icon: MapIcon },
];

export default function ViewSwitch({ view, onChange }) {
  return (
    <div className="segmented" role="group" aria-label="Show results as">
      {VIEWS.map(({ id, label, Icon }) => (
        <button key={id} type="button" className={view === id ? 'active' : ''} aria-pressed={view === id} onClick={() => onChange(id)} title={label}>
          <Icon size={16} /> <span className={id === 'split' ? 'hide-narrow' : ''}>{id === 'split' ? 'Split' : label}</span>
        </button>
      ))}
    </div>
  );
}
