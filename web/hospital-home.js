'use strict';

function searchKey(value) {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

function matchesHospital(query, text, id) {
  if (/^\d+$/.test(query)) return Number(query) === Number(id);
  return query.split(' ').every(word => text.includes(word));
}

function setupFinder() {
  const query = document.getElementById('query');
  const directory = document.getElementById('directory');
  const summary = directory.querySelector('summary');
  const label = summary.textContent;
  const rows = Array.from(directory.querySelectorAll('li'), li => {
    const a = li.firstElementChild;
    return { li, id: a.dataset.pfi, text: searchKey(Array.from(a.children, e => e.textContent).join(' ')+' PFI '+a.dataset.pfi) };
  });
  let browsing = directory.open;
  let filtering = false;
  function render() {
    const term = searchKey(query.value);
    if (!filtering && term) browsing = directory.open;
    let count = 0;
    for (const row of rows) {
      row.li.hidden = Boolean(term) && !matchesHospital(term, row.text, row.id);
      if (!row.li.hidden) count++;
    }
    directory.hidden = Boolean(term) && !count;
    if (term) directory.open = true;
    else if (filtering) directory.open = browsing;
    filtering = Boolean(term);
    summary.textContent = term ? 'Matching hospitals' : label;
    document.getElementById('matches').textContent = !term ? '' : count
      ? count+' hospital'+(count===1?'':'s')+' found.' : 'No matching hospitals. Try another name, city, county, or facility ID.';
  }
  document.getElementById('searchBox').hidden = false;
  query.addEventListener('input', render);
  render();
}

if (typeof module !== 'undefined') module.exports = { searchKey, matchesHospital };
if (typeof document !== 'undefined') setupFinder();
