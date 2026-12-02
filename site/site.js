// Renders the releases-by-examples matrix from the two manifests, so adding a release is one
// entry in site/releases.json.
export async function renderReleases(table, root = '') {
  const [releases, catalogue] = await Promise.all([fetch(root + 'site/releases.json', { cache: 'no-cache' }).then((r) => r.json()), fetch(root + 'site/examples.json', { cache: 'no-cache' }).then((r) => r.json())]);
  const cols = []; for (const r of releases) for (const e of r.examples) if (!cols.includes(e)) cols.push(e);
  const el = (tag, text, attrs = {}) => { const n = document.createElement(tag); if (text != null) n.textContent = text; for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); return n; };
  const head = el('tr'); head.append(el('th', 'Release', { scope: 'col' }));
  for (const c of cols) head.append(el('th', catalogue[c].kind, { scope: 'col' }));
  const thead = el('thead'); thead.append(head);
  const tbody = el('tbody');
  for (const r of releases) {
    const tr = el('tr'), th = el('th', r.version, { scope: 'row' });
    th.append(el('small', `${r.date}. ${r.license}.`), el('small', r.summary));
    tr.append(th);
    for (const c of cols) {
      const td = el('td');
      if (r.examples.includes(c)) td.append(el('a', catalogue[c].name, { href: `${root}examples/view.html?v=${r.version}&s=${c}` }));
      else td.append(el('span', 'Not in this release', { class: 'none' }));
      tr.append(td);
    }
    tbody.append(tr);
  }
  table.replaceChildren(thead, tbody);
  return { releases, catalogue };
}
