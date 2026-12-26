import { $$, render } from './dom.js';

// Pickers use explicit true/false on first render and after filtering.
export function markCurrent(root, attribute, selected) {
  for (const node of $$(`[${attribute}]`, root)) {
    const active = String(node.getAttribute(attribute) === selected);
    if (node.getAttribute('aria-current') !== active) node.setAttribute('aria-current', active);
  }
}

// Sort only the filtered copy. Disable criteria which cannot change the order
// (for example, fire rate for throwables), stopping at the first different value.
export function sortList(items, sorts, select, selected) {
  const sort = sorts.find(entry => entry.id === selected);
  if (sort?.value) items.sort((a, b) => (sort.value(b) ?? -1) - (sort.value(a) ?? -1));
  for (const option of select.options) {
    const value = sorts.find(entry => entry.id === option.value)?.value;
    const first = value && items.length ? value(items[0]) ?? -1 : null;
    option.disabled = Boolean(value) && !items.some(item => (value(item) ?? -1) !== first);
  }
  return items;
}

// Each catalog entry must be a unique object with one top-level element.
// Keep the nodes for this mounted list only. A version change invalidates all
// rows, while current can reject a single row changed while it was filtered out.
const lists = new WeakMap();

export function renderItems(root, items, draw, { empty = '', version, current } = {}) {
  if (!items.length || !root.ownerDocument) {
    render(root, items.length ? items.map(draw) : empty);
    return;
  }

  let list = lists.get(root);
  if (!list || list.version !== version) {
    list = { version, nodes: new WeakMap() };
    lists.set(root, list);
    render(root, items.map(draw));
    items.forEach((item, i) => list.nodes.set(item, root.children[i]));
    return;
  }

  // Parse new entries together, in the right HTML context (including tbody).
  const missing = items.filter(item => {
    const node = list.nodes.get(item);
    return !node || (current && !current(node, item));
  });
  if (missing.length) {
    const batch = root.ownerDocument.createElement(root.localName);
    render(batch, missing.map(draw));
    missing.forEach((item, i) => list.nodes.set(item, batch.children[i]));
  }
  const next = items.map(item => list.nodes.get(item));
  const keep = new Set(next);
  for (const node of [...root.children]) if (!keep.has(node)) node.remove();
  let cursor = root.firstElementChild;
  for (const node of next) {
    if (node === cursor) cursor = cursor.nextElementSibling;
    else root.insertBefore(node, cursor);
  }
}
