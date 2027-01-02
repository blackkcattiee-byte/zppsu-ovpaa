import PortalIcon from './PortalIcon.jsx';

export default function SortHeading({ label, direction, onSort }) {
  return <th scope="col" aria-sort={direction}>
    <button type="button" className="table-sort" onClick={onSort}>
      <span>{label}</span><PortalIcon name={direction === 'ascending' ? 'sort-up' : direction === 'descending' ? 'sort-down' : 'sort'} />
    </button>
  </th>;
}
