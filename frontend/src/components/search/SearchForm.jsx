import { toLocalInputValue } from '../../lib/time';

export const DURATIONS = [1, 2, 3, 4, 6, 8, 12, 24];

// values: { city, query, startValue, duration }; onChange(field, value)
export default function SearchForm({ values, onChange, onSubmit, cities, loading }) {
  const set = (field) => (event) => onChange(field, event.target.value);
  return (
    <form
      className="search card"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <label>
        City
        <select value={values.city} onChange={set('city')}>
          <option value="">All {cities.length || ''} cities</option>
          {cities.map((c) => (
            <option key={c.city} value={c.city}>
              {c.city} ({c.spaces.toLocaleString('en-IN')})
            </option>
          ))}
        </select>
      </label>
      <label>
        Area or name
        <input type="search" value={values.query} onChange={set('query')} placeholder="e.g. metro, MG Road" maxLength={60} />
      </label>
      <label>
        From
        <input
          type="datetime-local"
          value={values.startValue}
          min={toLocalInputValue(new Date())}
          onChange={set('startValue')}
          required
        />
      </label>
      <label>
        For
        <select value={values.duration} onChange={(e) => onChange('duration', Number(e.target.value))}>
          {DURATIONS.map((h) => (
            <option key={h} value={h}>
              {h} {h === 1 ? 'hour' : 'hours'}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" className="button" disabled={loading}>
        {loading ? 'Searching…' : 'Search'}
      </button>
    </form>
  );
}
