'use strict';
// Web app builder (feature web-app-builder studio): the project model, every element, the editing
// operations, undo and redo, and the generator that writes a clean web app project with its own
// Dockerfile and Compose file. Pure functions only: no DOM, network or file system. Works as a
// browser global (window.MVLWebBuilderCore) and as a CommonJS module, so the desktop apps, the
// documentation site and the node tests share one engine. Built from the WebAppBuilder board.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MVLWebBuilderCore = api;
})(typeof self !== 'undefined' ? self : this, function () {
  const SCHEMA = 1;
  const BREAKPOINTS = [['base', 'Desktop', 0], ['tablet', 'Tablet', 900], ['phone', 'Phone', 560]];
  const STATES = ['hover', 'focus', 'active', 'disabled'];

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let counter = 0;
  const newId = () => 'e' + Date.now().toString(36) + (counter++).toString(36) + Math.random().toString(36).slice(2, 6);
  const clone = (o) => JSON.parse(JSON.stringify(o));

  // ---------- safety for everything that reaches the generated page ----------
  // Links: http(s), mailto, tel, same-page anchors and site-relative paths only.
  function safeUrl(u, kind) {
    const s = String(u == null ? '' : u).trim();
    if (!s) return '';
    if (kind === 'image' && /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(s)) return s;
    if (/^(https?:|mailto:|tel:)/i.test(s)) return s.replace(/[\s"'<>]/g, encodeURIComponent);
    if (/^[#/.]|^[A-Za-z0-9_-]+(\/|\.|$)/.test(s) && !/^[a-z][a-z0-9+.-]*:/i.test(s)) return s.replace(/[\s"'<>]/g, encodeURIComponent);
    return '';
  }
  // CSS: only known properties, and values without anything that ends a rule or loads code.
  const CSS_PROPS = ['display', 'flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'align-self', 'gap', 'grid-template-columns', 'grid-template-rows', 'grid-column', 'flex', 'order',
    'width', 'height', 'min-width', 'max-width', 'min-height', 'max-height', 'margin', 'padding', 'position', 'top', 'right', 'bottom', 'left', 'z-index', 'overflow',
    'font-family', 'font-size', 'font-weight', 'line-height', 'letter-spacing', 'text-align', 'text-transform', 'text-decoration', 'color',
    'background', 'background-color', 'border', 'border-radius', 'box-shadow', 'opacity', 'filter', 'backdrop-filter', 'transform', 'transition', 'cursor', 'aspect-ratio', 'object-fit'];
  function safeCssValue(v) {
    const s = String(v == null ? '' : v).trim();
    if (!s || /[;{}<>\\]|@|expression\s*\(|url\s*\(|javascript:|\/\*/i.test(s)) return '';
    return s.slice(0, 300);
  }
  function cssDecls(obj) {
    return Object.entries(obj || {}).filter(([k]) => CSS_PROPS.includes(k)).map(([k, v]) => [k, safeCssValue(v)]).filter(([, v]) => v).map(([k, v]) => `${k}:${v}`).join(';');
  }
  // Custom CSS from the Advanced section: declarations only, kept inside the element's own rule.
  function safeCustomCss(text) {
    return String(text || '').split(';').map((d) => d.split(':')).filter((p) => p.length >= 2).map(([k, ...v]) => [k.trim().toLowerCase(), safeCssValue(v.join(':'))])
      .filter(([k, v]) => /^[a-z-]+$/.test(k) && v).map(([k, v]) => `${k}:${v}`).join(';');
  }
  const safeClass = (s) => String(s || '').split(/\s+/).filter((c) => /^[A-Za-z_][A-Za-z0-9_-]{0,60}$/.test(c)).join(' ');
  const safeAttrName = (s) => /^data-[a-z0-9-]{1,40}$/.test(s) ? s : '';
  const ROLES = ['', 'banner', 'navigation', 'main', 'contentinfo', 'region', 'complementary', 'search', 'form', 'list', 'listitem', 'button', 'link', 'img', 'note', 'status', 'alert', 'group'];

  // ---------- elements ----------
  // field: [key, label, kind, options]. kind: text, longtext, url, image, number, select, bool, lines, rows
  const F = {
    text: ['text', 'Text', 'longtext'], label: ['label', 'Label', 'text'], href: ['href', 'Link to', 'url'], level: ['level', 'Level', 'select', ['1', '2', '3', '4']],
    src: ['src', 'Image address', 'image'], alt: ['alt', 'Alternative text', 'text'], items: ['items', 'Items (one per line)', 'lines'], title: ['title', 'Title', 'text'],
  };
  const ELEMENTS = {};
  function def(type, label, icon, group, opts) { ELEMENTS[type] = Object.assign({ type, label, icon, group, container: false, fields: [], defaults: {}, tag: 'div' }, opts); }
  // Layout
  def('section', 'Section', 'view_agenda', 'Layout', { container: true, tag: 'section', defaults: {}, style: { padding: '48px 24px' } });
  def('container', 'Container', 'crop_square', 'Layout', { container: true, style: { 'max-width': '1100px', margin: '0 auto', padding: '16px' } });
  def('stack', 'Stack', 'view_stream', 'Layout', { container: true, style: { display: 'flex', 'flex-direction': 'column', gap: '12px' } });
  def('row', 'Row', 'view_column', 'Layout', { container: true, style: { display: 'flex', 'flex-wrap': 'wrap', gap: '12px', 'align-items': 'center' } });
  def('grid', 'Grid', 'grid_view', 'Layout', { container: true, style: { display: 'grid', 'grid-template-columns': 'repeat(3, minmax(0, 1fr))', gap: '16px' } });
  def('columns', 'Columns', 'view_week', 'Layout', { container: true, style: { display: 'grid', 'grid-template-columns': '1fr 1fr', gap: '24px' } });
  def('spacer', 'Spacer', 'height', 'Layout', { style: { height: '32px' } });
  def('divider', 'Divider', 'horizontal_rule', 'Layout', { tag: 'hr', style: { border: '0', 'border-top': '1px solid #d0d7de', margin: '16px 0' } });
  // Text
  def('heading', 'Heading', 'title', 'Text', { fields: [F.text, F.level], defaults: { text: 'A clear heading', level: '2' } });
  def('text', 'Text', 'notes', 'Text', { tag: 'p', fields: [F.text], defaults: { text: 'Say what this part of the page is for, in a sentence or two.' } });
  def('richtext', 'Rich text', 'format_quote', 'Text', { fields: [['html', 'Formatted text (bold, italic, links, lists)', 'longtext']], defaults: { html: '<p>Write <strong>formatted</strong> text here.</p>' } });
  def('quote', 'Pull quote', 'format_quote', 'Text', { tag: 'blockquote', fields: [F.text, ['cite', 'Who said it', 'text']], defaults: { text: 'The best lab is the one you can throw away.', cite: 'A lab owner' } });
  def('code', 'Code block', 'code', 'Text', { tag: 'pre', fields: [['code', 'Code', 'longtext']], defaults: { code: 'mvl create proof-1' } });
  def('badge', 'Badge', 'label', 'Text', { tag: 'span', fields: [F.text], defaults: { text: 'New' } });
  def('callout', 'Callout', 'campaign', 'Text', { fields: [F.title, F.text], defaults: { title: 'Good to know', text: 'Callouts draw the eye to one important point.' } });
  // Media
  def('image', 'Image', 'image', 'Media', { tag: 'img', fields: [F.src, F.alt], defaults: { src: '', alt: '' }, style: { 'max-width': '100%', 'border-radius': '12px' } });
  def('video', 'Video', 'movie', 'Media', { tag: 'video', fields: [['src', 'Video address', 'url'], ['poster', 'Poster image', 'image']], defaults: { src: '' } });
  def('audio', 'Audio', 'music_note', 'Media', { tag: 'audio', fields: [['src', 'Audio address', 'url']], defaults: { src: '' } });
  def('icon', 'Icon', 'star', 'Media', { tag: 'span', fields: [['name', 'Symbol (emoji or text)', 'text'], ['label', 'Name read aloud', 'text']], defaults: { name: '★', label: 'Star' } });
  def('gallery', 'Gallery', 'photo_library', 'Media', { fields: [['images', 'Image addresses (one per line)', 'lines']], defaults: { images: '' }, style: { display: 'grid', 'grid-template-columns': 'repeat(3, minmax(0, 1fr))', gap: '8px' } });
  def('map', 'Map embed', 'map', 'Media', { fields: [['place', 'Place to show', 'text']], defaults: { place: 'Hong Kong' } });
  // Interactive
  def('button', 'Button', 'smart_button', 'Interactive', { tag: 'a', fields: [F.label, F.href, ['variant', 'Look', 'select', ['filled', 'outlined', 'text']]], defaults: { label: 'Get started', href: '#', variant: 'filled' } });
  def('link', 'Link', 'link', 'Interactive', { tag: 'a', fields: [F.label, F.href], defaults: { label: 'Read more', href: '#' } });
  def('tabs', 'Tabs', 'tab', 'Interactive', { fields: [['tabs', 'Tabs (Title | text, one per line)', 'lines']], defaults: { tabs: 'Overview | What it is and who it is for.\nDetails | How it works.\nPricing | What it costs.' } });
  def('accordion', 'Accordion', 'expand_circle_down', 'Interactive', { fields: [['qa', 'Rows (Question | answer, one per line)', 'lines']], defaults: { qa: 'Is it free? | Yes.\nDoes it need an account? | No.' } });
  def('carousel', 'Carousel', 'view_carousel', 'Interactive', { fields: [['slides', 'Slides (one per line)', 'lines']], defaults: { slides: 'First slide\nSecond slide\nThird slide' } });
  def('countdown', 'Countdown', 'timer', 'Interactive', { fields: [['until', 'Until (date and time)', 'text']], defaults: { until: '2027-01-01T00:00:00' } });
  def('copybox', 'Copy box', 'content_copy', 'Interactive', { fields: [F.text], defaults: { text: 'npm install' } });
  // Navigation
  def('navbar', 'Navigation bar', 'menu', 'Navigation', { tag: 'nav', fields: [['brand', 'Name', 'text'], ['links', 'Links (Label | address, one per line)', 'lines']], defaults: { brand: 'My site', links: 'Home | /\nAbout | /about' } });
  def('breadcrumbs', 'Breadcrumbs', 'chevron_right', 'Navigation', { tag: 'nav', fields: [['links', 'Steps (Label | address, one per line)', 'lines']], defaults: { links: 'Home | /\nDocs | /docs' } });
  def('footer', 'Footer', 'call_to_action', 'Navigation', { tag: 'footer', container: true, fields: [], style: { padding: '24px', 'text-align': 'center' } });
  // Content
  def('card', 'Card', 'article', 'Content', { container: true, style: { padding: '16px', 'border-radius': '16px', border: '1px solid #d0d7de' } });
  def('list', 'List', 'format_list_bulleted', 'Content', { tag: 'ul', fields: [F.items, ['ordered', 'Numbered', 'bool']], defaults: { items: 'First point\nSecond point\nThird point', ordered: false } });
  def('table', 'Table', 'table', 'Content', { tag: 'table', fields: [['rows', 'Rows (cells split by |, first row is the header)', 'lines']], defaults: { rows: 'Plan | Price\nFree | $0\nTeam | $8' } });
  def('stat', 'Stat', 'monitoring', 'Content', { fields: [['value', 'Number', 'text'], F.label], defaults: { value: '42', label: 'Machines created' } });
  def('progress', 'Progress bar', 'linear_scale', 'Content', { tag: 'progress', fields: [['value', 'Percent', 'number'], F.label], defaults: { value: 60, label: 'Done' } });
  def('timeline', 'Timeline', 'timeline', 'Content', { tag: 'ol', fields: [['events', 'Events (When | what, one per line)', 'lines']], defaults: { events: '2024 | Started\n2025 | First release\n2026 | Version 1' } });
  def('steps', 'Steps', 'format_list_numbered', 'Content', { tag: 'ol', fields: [F.items], defaults: { items: 'Download\nInstall\nCreate a machine' } });
  def('chart', 'Chart', 'bar_chart', 'Content', { fields: [['kind', 'Kind', 'select', ['bar', 'line', 'pie']], ['data', 'Data (Label | number, one per line)', 'lines'], F.title], defaults: { kind: 'bar', data: 'Mon | 3\nTue | 5\nWed | 2', title: 'Machines per day' } });
  // Ready sections
  def('hero', 'Hero', 'web', 'Sections', { tag: 'section', fields: [F.title, F.text, F.label, F.href], defaults: { title: 'Your lab, at a glance', text: 'Every machine, live.', label: 'See the machines', href: '#' }, style: { padding: '64px 24px', 'text-align': 'center', background: 'linear-gradient(135deg, var(--seed), #7c6cf2)', color: '#ffffff', 'border-radius': 'var(--radius)' } });
  def('cta', 'Call to action', 'ads_click', 'Sections', { tag: 'section', fields: [F.title, F.label, F.href], defaults: { title: 'Ready to try it?', label: 'Download', href: '#' }, style: { padding: '40px 24px', 'text-align': 'center' } });
  def('faq', 'FAQ', 'help', 'Sections', { tag: 'section', fields: [F.title, ['qa', 'Questions (Question | answer, one per line)', 'lines']], defaults: { title: 'Questions', qa: 'What is it? | A lab tool.\nIs it signed? | No, and it says so.' } });
  def('pricing', 'Pricing table', 'sell', 'Sections', { fields: [['plans', 'Plans (Name | price | features split by ;)', 'lines']], defaults: { plans: 'Free | $0 | Local labs; Every installer\nTeam | $8 | Shared runners; Support' }, style: { display: 'grid', 'grid-template-columns': 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px' } });
  def('testimonial', 'Testimonial', 'reviews', 'Sections', { fields: [F.text, ['who', 'Name', 'text']], defaults: { text: 'Write what a real customer said, with their permission.', who: 'Customer name' } });
  def('features', 'Feature grid', 'apps', 'Sections', { fields: [['features', 'Features (Title | text, one per line)', 'lines']], defaults: { features: 'Fast | Machines in minutes.\nSafe | Throw them away.\nOpen | Plain files.' }, style: { display: 'grid', 'grid-template-columns': 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px' } });
  def('newsletter', 'Newsletter signup', 'mail', 'Sections', { tag: 'form', fields: [F.title, F.label, ['form', 'Form name', 'text']], defaults: { title: 'Get updates', label: 'Subscribe', form: 'newsletter' } });
  // Forms
  def('form', 'Form', 'dynamic_form', 'Forms', { tag: 'form', container: true, fields: [['form', 'Form name (submissions are stored under it)', 'text']], defaults: { form: 'contact' }, style: { display: 'flex', 'flex-direction': 'column', gap: '10px' } });
  def('input', 'Text input', 'input', 'Forms', { tag: 'label', fields: [F.label, ['name', 'Field name', 'text'], ['kind', 'Kind', 'select', ['text', 'email', 'number', 'tel', 'url', 'password', 'date']], ['required', 'Required', 'bool']], defaults: { label: 'Your name', name: 'name', kind: 'text', required: false } });
  def('textarea', 'Long text', 'notes', 'Forms', { tag: 'label', fields: [F.label, ['name', 'Field name', 'text']], defaults: { label: 'Message', name: 'message' } });
  def('select', 'Choice list', 'arrow_drop_down_circle', 'Forms', { tag: 'label', fields: [F.label, ['name', 'Field name', 'text'], ['options', 'Options (one per line)', 'lines']], defaults: { label: 'Topic', name: 'topic', options: 'Question\nBug\nIdea' } });
  def('checkbox', 'Checkbox', 'check_box', 'Forms', { tag: 'label', fields: [F.label, ['name', 'Field name', 'text']], defaults: { label: 'Keep me posted', name: 'updates' } });
  def('switch', 'Switch', 'toggle_on', 'Forms', { tag: 'label', fields: [F.label, ['name', 'Field name', 'text']], defaults: { label: 'Dark mode', name: 'dark' } });
  def('radio', 'Radio group', 'radio_button_checked', 'Forms', { tag: 'fieldset', fields: [F.label, ['name', 'Field name', 'text'], ['options', 'Options (one per line)', 'lines']], defaults: { label: 'Size', name: 'size', options: 'Small\nMedium\nLarge' } });
  def('slider', 'Slider', 'tune', 'Forms', { tag: 'label', fields: [F.label, ['name', 'Field name', 'text'], ['min', 'Lowest', 'number'], ['max', 'Highest', 'number']], defaults: { label: 'Cores', name: 'cores', min: 1, max: 16 } });
  def('submit', 'Submit button', 'send', 'Forms', { tag: 'button', fields: [F.label], defaults: { label: 'Send' } });
  // Feature widgets visitors use in the built web app
  def('patternsearch', 'Pattern search', 'travel_explore', 'Feature widgets', { fields: [['target', 'Search inside (a CSS selector on this page)', 'text'], F.label], defaults: { target: 'main', label: 'Search this page' } });
  def('themeswitch', 'Theme switch', 'dark_mode', 'Feature widgets', { tag: 'button', fields: [], defaults: {} });
  def('motionswitch', 'Reduce motion switch', 'motion_photos_off', 'Feature widgets', { tag: 'button', fields: [], defaults: {} });
  def('langswitch', 'Language switch', 'translate', 'Feature widgets', { fields: [['langs', 'Languages (code | name, one per line)', 'lines']], defaults: { langs: 'en | English\nyue | 廣東話' } });
  def('health', 'Live health status', 'monitor_heart', 'Feature widgets', { fields: [['url', 'Health address', 'url']], defaults: { url: '/healthz' } });
  def('toast', 'Toast button', 'notifications', 'Feature widgets', { tag: 'button', fields: [F.label, ['message', 'Message', 'text']], defaults: { label: 'Show a message', message: 'Saved.' } });
  def('backtotop', 'Back to top', 'vertical_align_top', 'Navigation', { tag: 'a', fields: [F.label], defaults: { label: 'Back to top' } });
  def('embed', 'Code embed', 'integration_instructions', 'Advanced', { fields: [['html', 'HTML (shown in a sandboxed frame without scripts)', 'longtext']], defaults: { html: '<p>Embedded HTML</p>' } });

  const GROUP_ORDER = ['Sections', 'Layout', 'Text', 'Media', 'Content', 'Interactive', 'Navigation', 'Forms', 'Feature widgets', 'Advanced'];

  function makeNode(type) {
    const d = ELEMENTS[type];
    if (!d) throw new Error('Unknown element: ' + type);
    return { id: newId(), type, props: clone(d.defaults), style: { base: clone(d.style || {}), tablet: {}, phone: {} }, states: {}, a11y: {}, adv: {}, actions: [], bind: null, hidden: {}, locked: false, children: d.container ? [] : undefined };
  }

  // ---------- projects ----------
  const PRESETS = {
    blank: () => [],
    landing: () => { const nav = makeNode('navbar'); const hero = makeNode('hero'); const feat = makeNode('features'); const cta = makeNode('cta'); const foot = makeNode('footer'); const t = makeNode('text'); t.props.text = '© My site'; foot.children.push(t); return [nav, hero, feat, cta, foot]; },
    status: () => { const nav = makeNode('navbar'); nav.props.brand = 'Lab status'; const hero = makeNode('hero'); const g = makeNode('grid'); for (const [v, l] of [['4', 'Running'], ['1', 'Stopped'], ['12', 'Created this week']]) { const s = makeNode('stat'); s.props.value = v; s.props.label = l; g.children.push(s); } const h = makeNode('health'); return [nav, hero, g, h]; },
    contact: () => { const h = makeNode('heading'); h.props.text = 'Contact us'; h.props.level = '1'; const f = makeNode('form'); f.children.push(makeNode('input'), Object.assign(makeNode('input'), { props: { label: 'Email', name: 'email', kind: 'email', required: true } }), makeNode('textarea'), makeNode('submit')); return [h, f]; },
  };
  function createProject(name, preset) {
    const root = { id: newId(), type: 'page', children: (PRESETS[preset] || PRESETS.blank)() };
    return { schema: SCHEMA, kind: 'mvl-web-app', name: String(name || 'My web app').slice(0, 80), created: new Date().toISOString(),
      tokens: { seed: '#0B7DA3', ink: '#0d1f29', surface: '#ffffff', radius: '16px', font: 'system-ui, sans-serif', headingFont: 'Georgia, serif', scale: '1' },
      pages: [{ id: newId(), name: 'Home', route: '/', title: String(name || 'My web app'), description: '', root }],
      data: [{ name: 'machines', kind: 'json', value: [{ name: 'proof-1', state: 'Running' }, { name: 'dc-01', state: 'Stopped' }] }],
      blocks: [] };
  }
  // Checks a project file from an import; returns a list of problems (empty when it is usable).
  function validateProject(p) {
    const errs = [];
    if (!p || typeof p !== 'object') return ['Not a project file'];
    if (p.kind !== 'mvl-web-app') errs.push('This is not a web app builder project (kind is not mvl-web-app)');
    if (p.schema !== SCHEMA) errs.push(`Schema ${p.schema} is not supported; this builder reads schema ${SCHEMA}`);
    if (!Array.isArray(p.pages) || !p.pages.length) errs.push('The project has no pages');
    const seen = new Set();
    (p.pages || []).forEach((pg, i) => {
      if (!pg || !pg.root) { errs.push(`Page ${i + 1} has no content`); return; }
      if (!/^\/[a-z0-9/-]*$/.test(pg.route || '')) errs.push(`Page ${pg.name || i + 1} has a route that is not a plain path: ${pg.route}`);
      walk(pg.root, (n) => { if (n !== pg.root && !ELEMENTS[n.type]) errs.push(`Unknown element type ${n.type}`); if (seen.has(n.id)) errs.push(`Duplicate element id ${n.id}`); seen.add(n.id); });
    });
    return errs;
  }

  // ---------- tree helpers ----------
  function walk(n, fn, parent) { fn(n, parent); for (const c of n.children || []) walk(c, fn, n); }
  function findIn(page, id) { let hit = null; walk(page.root, (n, parent) => { if (n.id === id) hit = { node: n, parent, index: parent ? parent.children.indexOf(n) : -1 }; }); return hit; }
  function find(project, id) { for (const pg of project.pages) { const h = findIn(pg, id); if (h) return Object.assign(h, { page: pg }); } return null; }
  function isInside(node, id) { let yes = false; walk(node, (n) => { if (n.id === id) yes = true; }); return yes; }
  const accepts = (n) => n.type === 'page' || !!(ELEMENTS[n.type] && ELEMENTS[n.type].container);
  function reId(n) { n.id = newId(); for (const c of n.children || []) reId(c); return n; }

  // ---------- operations (each returns the changed project; the caller records history) ----------
  function insert(project, parentId, index, typeOrNode) {
    const h = parentId ? find(project, parentId) : null;
    const parent = h ? h.node : project.pages[0].root;
    if (!accepts(parent)) throw new Error(`${label(parent)} cannot hold other elements`);
    const node = typeof typeOrNode === 'string' ? makeNode(typeOrNode) : reId(clone(typeOrNode));
    const at = index == null || index < 0 || index > parent.children.length ? parent.children.length : index;
    parent.children.splice(at, 0, node);
    return node;
  }
  function move(project, id, parentId, index) {
    const h = find(project, id); if (!h || !h.parent) throw new Error('Nothing to move');
    if (h.node.locked) throw new Error('That element is locked');
    const target = find(project, parentId); if (!target) throw new Error('No such place');
    if (isInside(h.node, parentId)) throw new Error('An element cannot go inside itself');
    if (!accepts(target.node)) throw new Error(`${label(target.node)} cannot hold other elements`);
    h.parent.children.splice(h.index, 1);
    let at = index == null ? target.node.children.length : index;
    if (h.parent === target.node && h.index < at) at--;
    target.node.children.splice(Math.max(0, Math.min(at, target.node.children.length)), 0, h.node);
    return h.node;
  }
  function remove(project, id) { const h = find(project, id); if (!h || !h.parent) throw new Error('Nothing to delete'); if (h.node.locked) throw new Error('That element is locked'); h.parent.children.splice(h.index, 1); return h.parent; }
  function duplicate(project, id) { const h = find(project, id); if (!h || !h.parent) throw new Error('Nothing to duplicate'); const c = reId(clone(h.node)); h.parent.children.splice(h.index + 1, 0, c); return c; }
  function wrap(project, id, type) {
    const h = find(project, id); if (!h || !h.parent) throw new Error('Nothing to wrap');
    const w = makeNode(type || 'container'); if (!w.children) throw new Error('Wrap needs a container');
    h.parent.children.splice(h.index, 1, w); w.children.push(h.node); return w;
  }
  function unwrap(project, id) {
    const h = find(project, id); if (!h || !h.parent || !h.node.children) throw new Error('Only a container with a parent can be unwrapped');
    h.parent.children.splice(h.index, 1, ...h.node.children); return h.parent;
  }
  function convert(project, id, type) {
    const h = find(project, id); if (!h) throw new Error('Nothing to convert'); const d = ELEMENTS[type]; if (!d) throw new Error('Unknown element: ' + type);
    if (h.node.children && h.node.children.length && !d.container) throw new Error(`${d.label} cannot hold the ${h.node.children.length} elements inside; unwrap them first`);
    const keep = h.node.props; h.node.type = type; h.node.props = Object.assign(clone(d.defaults), Object.fromEntries(Object.entries(keep).filter(([k]) => k in d.defaults)));
    if (d.container && !h.node.children) h.node.children = []; if (!d.container) delete h.node.children; return h.node;
  }
  // Sets a value at a path like "props.text", "style.tablet.padding", "a11y.label". An empty value resets it.
  function setValue(project, id, path, value) {
    const h = find(project, id); if (!h) throw new Error('No such element');
    const parts = String(path).split('.'); if (!['props', 'style', 'states', 'a11y', 'adv', 'hidden', 'bind'].includes(parts[0]) && path !== 'locked') throw new Error('That setting cannot be changed');
    if (path === 'locked') { h.node.locked = !!value; return h.node; }
    let o = h.node; for (let i = 0; i < parts.length - 1; i++) { if (o[parts[i]] == null || typeof o[parts[i]] !== 'object') o[parts[i]] = {}; o = o[parts[i]]; }
    const k = parts[parts.length - 1];
    if (value === '' || value == null) delete o[k]; else o[k] = value;
    return h.node;
  }
  function moveBy(project, id, delta) { const h = find(project, id); if (!h || !h.parent) throw new Error('Nothing to move'); const to = Math.max(0, Math.min(h.parent.children.length - 1, h.index + delta)); h.parent.children.splice(h.index, 1); h.parent.children.splice(to, 0, h.node); return h.node; }
  function addPage(project, name, route) {
    const r = String(route || '/' + String(name || 'page').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
    if (!/^\/[a-z0-9/-]*$/.test(r)) throw new Error('A route is a plain path like /about');
    if (project.pages.some((p) => p.route === r)) throw new Error(`Another page already uses ${r}`);
    const pg = { id: newId(), name: String(name || 'Page'), route: r, title: String(name || 'Page'), description: '', root: { id: newId(), type: 'page', children: [] } };
    project.pages.push(pg); return pg;
  }
  const label = (n) => (n.type === 'page' ? 'The page' : (n.adv && n.adv.name) || (ELEMENTS[n.type] ? ELEMENTS[n.type].label : n.type));

  // ---------- history ----------
  function History(limit) { this.limit = limit || 200; this.past = []; this.future = []; }
  History.prototype.record = function (project, what) { this.past.push({ what, snap: JSON.stringify(project) }); if (this.past.length > this.limit) this.past.shift(); this.future = []; };
  History.prototype.undo = function (project) { const e = this.past.pop(); if (!e) return null; this.future.push({ what: e.what, snap: JSON.stringify(project) }); return { project: JSON.parse(e.snap), what: e.what }; };
  History.prototype.redo = function (project) { const e = this.future.pop(); if (!e) return null; this.past.push({ what: e.what, snap: JSON.stringify(project) }); return { project: JSON.parse(e.snap), what: e.what }; };
  History.prototype.list = function () { return this.past.map((e) => e.what); };

  // ---------- render ----------
  const lines = (s) => String(s || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const pairs = (s) => lines(s).map((l) => l.split('|').map((x) => x.trim()));
  function attrs(n, editing) {
    const a = [`data-wb="${esc(n.id)}"`];
    const cls = ['wb-' + n.type].concat(safeClass(n.adv && n.adv.classes)).filter(Boolean).join(' ');
    a.push(`class="${esc(cls)}"`);
    if (n.adv && /^[A-Za-z][A-Za-z0-9_-]{0,60}$/.test(n.adv.htmlId || '')) a.push(`id="${esc(n.adv.htmlId)}"`);
    if (n.a11y && ROLES.includes(n.a11y.role) && n.a11y.role) a.push(`role="${n.a11y.role}"`);
    if (n.a11y && n.a11y.label) a.push(`aria-label="${esc(n.a11y.label)}"`);
    if (n.a11y && /^-?\d{1,3}$/.test(String(n.a11y.tabindex || ''))) a.push(`tabindex="${n.a11y.tabindex}"`);
    for (const [k, v] of Object.entries((n.adv && n.adv.attrs) || {})) { const nm = safeAttrName(k); if (nm) a.push(`${nm}="${esc(v)}"`); }
    if (n.actions && n.actions.length) a.push(`data-actions="${esc(JSON.stringify(n.actions.filter((x) => ACTIONS.includes(x.do))))}"`);
    if (n.bind && n.bind.collection) a.push(`data-bind="${esc(JSON.stringify({ collection: n.bind.collection, field: n.bind.field || '' }))}"`);
    if (editing && n.locked) a.push('data-locked="true"');
    return a.join(' ');
  }
  const ACTIONS = ['navigate', 'open', 'show', 'hide', 'toggle', 'submit', 'call-api', 'toast', 'scroll-to'];
  function renderNode(n, ctx) {
    const d = ELEMENTS[n.type]; const p = n.props || {}; const A = attrs(n, ctx.editing);
    const kids = () => (n.children || []).map((c) => renderNode(c, ctx)).join('') || (ctx.editing ? `<div class="wb-empty">Drop elements into this ${esc(d.label.toLowerCase())}</div>` : '');
    switch (n.type) {
      case 'heading': { const l = ['1', '2', '3', '4'].includes(String(p.level)) ? p.level : '2'; return `<h${l} ${A}>${esc(p.text)}</h${l}>`; }
      case 'text': return `<p ${A}>${esc(p.text)}</p>`;
      case 'richtext': return `<div ${A}>${sanitizeRich(p.html)}</div>`;
      case 'quote': return `<blockquote ${A}><p>${esc(p.text)}</p>${p.cite ? `<footer>${esc(p.cite)}</footer>` : ''}</blockquote>`;
      case 'code': return `<pre ${A}><code>${esc(p.code)}</code></pre>`;
      case 'badge': return `<span ${A}>${esc(p.text)}</span>`;
      case 'callout': return `<aside ${A}><strong>${esc(p.title)}</strong><p>${esc(p.text)}</p></aside>`;
      case 'divider': return `<hr ${A}>`;
      case 'spacer': return `<div ${A} aria-hidden="true"></div>`;
      case 'image': { const s = safeUrl(p.src, 'image'); return s ? `<img ${A} src="${esc(s)}" alt="${esc(p.alt)}">` : `<div ${A} role="img" aria-label="${esc(p.alt || 'Image')}"><span class="wb-ph">Choose an image</span></div>`; }
      case 'video': { const s = safeUrl(p.src); const po = safeUrl(p.poster, 'image'); return s ? `<video ${A} src="${esc(s)}" controls${po ? ` poster="${esc(po)}"` : ''}></video>` : `<div ${A}><span class="wb-ph">Add a video address</span></div>`; }
      case 'audio': { const s = safeUrl(p.src); return s ? `<audio ${A} src="${esc(s)}" controls></audio>` : `<div ${A}><span class="wb-ph">Add an audio address</span></div>`; }
      case 'icon': return `<span ${A} role="img" aria-label="${esc(p.label)}">${esc(p.name)}</span>`;
      case 'gallery': { const imgs = lines(p.images).map((u) => safeUrl(u, 'image')).filter(Boolean); return `<div ${A}>${imgs.length ? imgs.map((u) => `<img src="${esc(u)}" alt="">`).join('') : '<span class="wb-ph">Add image addresses, one per line</span>'}</div>`; }
      case 'map': return `<div ${A}><a href="https://www.openstreetmap.org/search?query=${encodeURIComponent(p.place || '')}">Map of ${esc(p.place)}</a></div>`;
      case 'button': return `<a ${A} data-variant="${esc(['filled', 'outlined', 'text'].includes(p.variant) ? p.variant : 'filled')}" href="${esc(safeUrl(p.href) || '#')}">${esc(p.label)}</a>`;
      case 'link': return `<a ${A} href="${esc(safeUrl(p.href) || '#')}">${esc(p.label)}</a>`;
      case 'backtotop': return `<a ${A} href="#top">${esc(p.label)}</a>`;
      case 'tabs': { const t = pairs(p.tabs); const k = 'tb' + n.id; return `<div ${A} data-tabs><div role="tablist">${t.map(([ti], i) => `<button role="tab" aria-selected="${i === 0}" aria-controls="${k}-${i}" id="${k}-t${i}">${esc(ti)}</button>`).join('')}</div>${t.map(([, tx], i) => `<div role="tabpanel" id="${k}-${i}" aria-labelledby="${k}-t${i}"${i ? ' hidden' : ''}>${esc(tx || '')}</div>`).join('')}</div>`; }
      case 'accordion': return `<div ${A}>${pairs(p.qa).map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a || '')}</p></details>`).join('')}</div>`;
      case 'carousel': return `<div ${A} data-carousel><div class="wb-slides">${lines(p.slides).map((s, i) => `<div class="wb-slide"${i ? ' hidden' : ''}>${esc(s)}</div>`).join('')}</div><button data-prev aria-label="Previous slide">‹</button><button data-next aria-label="Next slide">›</button></div>`;
      case 'countdown': return `<div ${A} data-until="${esc(p.until)}" role="timer">${esc(p.until)}</div>`;
      case 'copybox': return `<div ${A}><code>${esc(p.text)}</code><button data-copy>Copy</button></div>`;
      case 'navbar': return `<nav ${A}><strong>${esc(p.brand)}</strong><ul>${pairs(p.links).map(([l, h]) => `<li><a href="${esc(safeUrl(h) || '#')}">${esc(l)}</a></li>`).join('')}</ul></nav>`;
      case 'breadcrumbs': return `<nav ${A} aria-label="Breadcrumbs"><ol>${pairs(p.links).map(([l, h]) => `<li><a href="${esc(safeUrl(h) || '#')}">${esc(l)}</a></li>`).join('')}</ol></nav>`;
      case 'list': { const t = p.ordered ? 'ol' : 'ul'; return `<${t} ${A}>${lines(p.items).map((i) => `<li>${esc(i)}</li>`).join('')}</${t}>`; }
      case 'steps': return `<ol ${A}>${lines(p.items).map((i) => `<li>${esc(i)}</li>`).join('')}</ol>`;
      case 'timeline': return `<ol ${A}>${pairs(p.events).map(([w, x]) => `<li><strong>${esc(w)}</strong> ${esc(x || '')}</li>`).join('')}</ol>`;
      case 'table': { const r = pairs(p.rows); return `<table ${A}>${r.length ? `<thead><tr>${r[0].map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${r.slice(1).map((row) => `<tr>${row.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>` : ''}</table>`; }
      case 'stat': return `<div ${A}><strong>${esc(p.value)}</strong><span>${esc(p.label)}</span></div>`;
      case 'progress': { const v = Math.max(0, Math.min(100, Number(p.value) || 0)); return `<label ${A}>${esc(p.label)} <progress max="100" value="${v}">${v}%</progress></label>`; }
      case 'chart': return renderChart(n, A);
      case 'hero': return `<section ${A}><h1>${esc(p.title)}</h1><p>${esc(p.text)}</p>${p.label ? `<a class="wb-btn" href="${esc(safeUrl(p.href) || '#')}">${esc(p.label)}</a>` : ''}</section>`;
      case 'cta': return `<section ${A}><h2>${esc(p.title)}</h2><a class="wb-btn" href="${esc(safeUrl(p.href) || '#')}">${esc(p.label)}</a></section>`;
      case 'faq': return `<section ${A}><h2>${esc(p.title)}</h2>${pairs(p.qa).map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a || '')}</p></details>`).join('')}</section>`;
      case 'pricing': return `<div ${A}>${pairs(p.plans).map(([nm, pr, f]) => `<div class="wb-plan"><h3>${esc(nm)}</h3><p class="wb-price">${esc(pr || '')}</p><ul>${String(f || '').split(';').map((x) => x.trim()).filter(Boolean).map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`).join('')}</div>`;
      case 'testimonial': return `<figure ${A}><blockquote>${esc(p.text)}</blockquote><figcaption>${esc(p.who)}</figcaption></figure>`;
      case 'features': return `<div ${A}>${pairs(p.features).map(([t, x]) => `<div class="wb-feature"><h3>${esc(t)}</h3><p>${esc(x || '')}</p></div>`).join('')}</div>`;
      case 'newsletter': return `<form ${A} data-form="${esc(formName(p.form))}"><h2>${esc(p.title)}</h2><label>Email <input type="email" name="email" required autocomplete="email"></label><button type="submit">${esc(p.label)}</button></form>`;
      case 'form': return `<form ${A} data-form="${esc(formName(p.form))}">${kids()}</form>`;
      case 'input': { const k = ['text', 'email', 'number', 'tel', 'url', 'password', 'date'].includes(p.kind) ? p.kind : 'text'; return `<label ${A}><span>${esc(p.label)}</span><input type="${k}" name="${esc(fieldName(p.name))}"${p.required ? ' required' : ''}></label>`; }
      case 'textarea': return `<label ${A}><span>${esc(p.label)}</span><textarea name="${esc(fieldName(p.name))}"></textarea></label>`;
      case 'select': return `<label ${A}><span>${esc(p.label)}</span><select name="${esc(fieldName(p.name))}">${lines(p.options).map((o) => `<option>${esc(o)}</option>`).join('')}</select></label>`;
      case 'checkbox': return `<label ${A}><input type="checkbox" name="${esc(fieldName(p.name))}"> <span>${esc(p.label)}</span></label>`;
      case 'switch': return `<label ${A}><input type="checkbox" role="switch" name="${esc(fieldName(p.name))}"> <span>${esc(p.label)}</span></label>`;
      case 'radio': return `<fieldset ${A}><legend>${esc(p.label)}</legend>${lines(p.options).map((o) => `<label><input type="radio" name="${esc(fieldName(p.name))}" value="${esc(o)}"> ${esc(o)}</label>`).join('')}</fieldset>`;
      case 'slider': return `<label ${A}><span>${esc(p.label)}</span><input type="range" name="${esc(fieldName(p.name))}" min="${Number(p.min) || 0}" max="${Number(p.max) || 100}"></label>`;
      case 'submit': return `<button type="submit" ${A}>${esc(p.label)}</button>`;
      case 'patternsearch': return `<div ${A} data-pattern-search="${esc(p.target || 'main')}"><label><span>${esc(p.label)}</span><input type="search" placeholder="Words or a /pattern/"></label><output aria-live="polite"></output></div>`;
      case 'themeswitch': return `<button ${A} data-theme-switch aria-pressed="false">Dark theme</button>`;
      case 'motionswitch': return `<button ${A} data-motion-switch aria-pressed="false">Reduce motion</button>`;
      case 'langswitch': return `<label ${A}><span>Language</span><select data-lang-switch>${pairs(p.langs).map(([c, nm]) => `<option value="${esc(c)}">${esc(nm || c)}</option>`).join('')}</select></label>`;
      case 'health': return `<p ${A} data-health="${esc(safeUrl(p.url) || '/healthz')}" role="status">Checking…</p>`;
      case 'toast': return `<button ${A} data-toast="${esc(p.message)}">${esc(p.label)}</button>`;
      case 'embed': return `<iframe ${A} sandbox="" title="Embedded content" srcdoc="${esc(p.html)}"></iframe>`;
      default: { const tag = d && /^(div|section|footer|nav|aside|header|main|article)$/.test(d.tag) ? d.tag : 'div'; return `<${tag} ${A}>${kids()}</${tag}>`; }
    }
  }
  const formName = (s) => String(s || 'form').toLowerCase().replace(/[^a-z0-9-]+/g, '-').slice(0, 40) || 'form';
  const fieldName = (s) => String(s || 'field').replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 40) || 'field';
  // Rich text keeps a small set of formatting tags and links; everything else is escaped.
  function sanitizeRich(html) {
    const ok = ['p', 'strong', 'em', 'b', 'i', 'u', 'ul', 'ol', 'li', 'br', 'h3', 'h4', 'blockquote', 'code'];
    return String(html || '').replace(/<(\/?)([a-zA-Z0-9]+)([^>]*)>|([^<]+)|</g, (m, close, tag, rest, text) => {
      if (text != null) return esc(text);
      if (!tag) return '&lt;';
      const t = tag.toLowerCase();
      if (ok.includes(t)) return `<${close}${t}>`;
      if (t === 'a') { if (close) return '</a>'; const h = /href\s*=\s*"([^"]*)"/i.exec(rest || ''); return `<a href="${esc(safeUrl(h ? h[1] : '') || '#')}">`; }
      return '';
    });
  }
  function renderChart(n, A) {
    const p = n.props; const d = pairs(p.data).map(([l, v]) => [l, Math.max(0, Number(v) || 0)]); const max = Math.max(1, ...d.map((x) => x[1]));
    const desc = d.map(([l, v]) => `${l}: ${v}`).join(', ');
    let body = '';
    if (p.kind === 'pie') {
      const total = d.reduce((s, x) => s + x[1], 0) || 1; let a = 0; const cols = ['var(--seed)', '#7c6cf2', '#0f7f5a', '#b4570e', '#c23a75'];
      body = d.map(([, v], i) => { const a0 = a; a += (v / total) * Math.PI * 2; const big = a - a0 > Math.PI ? 1 : 0; const x0 = 50 + 40 * Math.cos(a0), y0 = 50 + 40 * Math.sin(a0), x1 = 50 + 40 * Math.cos(a), y1 = 50 + 40 * Math.sin(a); return `<path d="M50 50 L${x0.toFixed(2)} ${y0.toFixed(2)} A40 40 0 ${big} 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z" fill="${cols[i % cols.length]}"/>`; }).join('');
    } else if (p.kind === 'line') {
      const pts = d.map(([, v], i) => `${(10 + (i * 80) / Math.max(1, d.length - 1)).toFixed(1)},${(90 - (v / max) * 75).toFixed(1)}`).join(' ');
      body = `<polyline points="${pts}" fill="none" stroke="var(--seed)" stroke-width="2"/>`;
    } else {
      const w = 80 / Math.max(1, d.length);
      body = d.map(([, v], i) => `<rect x="${(10 + i * w + w * 0.15).toFixed(1)}" y="${(90 - (v / max) * 75).toFixed(1)}" width="${(w * 0.7).toFixed(1)}" height="${((v / max) * 75).toFixed(1)}" rx="1.5" fill="var(--seed)"/>`).join('');
    }
    return `<figure ${A}><svg viewBox="0 0 100 100" role="img" aria-label="${esc((p.title ? p.title + ': ' : '') + desc)}">${body}</svg><figcaption>${esc(p.title)}</figcaption></figure>`;
  }

  // ---------- styles ----------
  const BASE_CSS = `*{box-sizing:border-box}body{margin:0;font-family:var(--font);color:var(--ink);background:var(--surface);line-height:1.55}
[data-theme=dark]{--ink:#e6f1f5;--surface:#0b1620}h1,h2,h3{font-family:var(--heading);line-height:1.2}
a{color:var(--seed)}.wb-btn,.wb-button[data-variant=filled],.wb-submit,.wb-newsletter button{display:inline-block;padding:12px 20px;min-height:44px;border-radius:999px;background:var(--seed);color:#fff;text-decoration:none;border:0;font:inherit;font-weight:650;cursor:pointer}
.wb-hero .wb-btn{background:#fff;color:var(--seed)}.wb-button[data-variant=outlined]{display:inline-block;padding:10px 18px;border:2px solid var(--seed);border-radius:999px;text-decoration:none}
.wb-navbar{display:flex;align-items:center;gap:16px;padding:12px 24px}.wb-navbar ul{display:flex;gap:16px;list-style:none;margin:0 0 0 auto;padding:0}
.wb-breadcrumbs ol{display:flex;gap:8px;list-style:none;padding:0}.wb-breadcrumbs li+li:before{content:'›';margin-right:8px}
.wb-badge{display:inline-block;padding:2px 10px;border-radius:999px;background:var(--seed);color:#fff;font-size:.85em}
.wb-callout{padding:12px 16px;border-left:4px solid var(--seed);background:color-mix(in srgb,var(--seed) 10%,transparent);border-radius:8px}
.wb-stat strong{display:block;font-size:2em}.wb-plan,.wb-feature{padding:16px;border:1px solid color-mix(in srgb,var(--ink) 18%,transparent);border-radius:var(--radius)}
.wb-price{font-size:1.6em;font-weight:700}.wb-table{border-collapse:collapse;width:100%}.wb-table th,.wb-table td{border-bottom:1px solid color-mix(in srgb,var(--ink) 18%,transparent);padding:8px;text-align:left}
.wb-input,.wb-textarea,.wb-select,.wb-slider{display:flex;flex-direction:column;gap:4px}input,textarea,select{font:inherit;padding:10px;border-radius:10px;border:1px solid color-mix(in srgb,var(--ink) 30%,transparent);min-height:44px;background:transparent;color:inherit}
.wb-tabs [role=tablist]{display:flex;gap:4px}.wb-tabs [role=tab]{min-height:44px;padding:8px 14px;border:0;border-radius:999px;background:transparent;font:inherit;cursor:pointer}.wb-tabs [aria-selected=true]{background:var(--seed);color:#fff}
.wb-carousel{position:relative}.wb-slide{padding:32px;text-align:center;border-radius:var(--radius);background:color-mix(in srgb,var(--seed) 12%,transparent)}
.wb-chart svg{width:100%;max-width:420px}.wb-gallery img{width:100%;border-radius:8px}.wb-embed{width:100%;min-height:160px;border:0}
.wb-ph{display:grid;place-items:center;min-height:120px;border:2px dashed color-mix(in srgb,var(--ink) 25%,transparent);border-radius:12px;color:color-mix(in srgb,var(--ink) 60%,transparent)}
.wb-toast{position:fixed;bottom:16px;left:50%;transform:translateX(-50%);padding:10px 16px;border-radius:12px;background:var(--ink);color:var(--surface)}
:focus-visible{outline:3px solid var(--seed);outline-offset:2px}
@media (prefers-reduced-motion: reduce){*{transition:none!important;animation:none!important}}[data-motion=reduce] *{transition:none!important;animation:none!important}`;
  const sel = (n) => `[data-wb="${n.id}"]`;
  function projectCss(project, editing) {
    const t = project.tokens || {};
    const tok = `:root,:host{--seed:${safeCssValue(t.seed) || '#0B7DA3'};--ink:${safeCssValue(t.ink) || '#0d1f29'};--surface:${safeCssValue(t.surface) || '#fff'};--radius:${safeCssValue(t.radius) || '16px'};--font:${safeCssValue(t.font) || 'system-ui,sans-serif'};--heading:${safeCssValue(t.headingFont) || 'Georgia,serif'}}`;
    const base = [], tablet = [], phone = [], states = [];
    for (const pg of project.pages) walk(pg.root, (n) => {
      if (n.type === 'page') return;
      const s = n.style || {};
      const b = cssDecls(s.base) + (n.adv && n.adv.css ? ';' + safeCustomCss(n.adv.css) : '');
      if (b) base.push(`${sel(n)}{${b}}`);
      if (cssDecls(s.tablet)) tablet.push(`${sel(n)}{${cssDecls(s.tablet)}}`);
      if (cssDecls(s.phone)) phone.push(`${sel(n)}{${cssDecls(s.phone)}}`);
      for (const st of STATES) { const x = cssDecls((n.states || {})[st]); if (x) states.push(st === 'disabled' ? `${sel(n)}:disabled,${sel(n)}[aria-disabled=true]{${x}}` : `${sel(n)}:${st === 'focus' ? 'focus-visible' : st}{${x}}`); }
      if (n.hidden && n.hidden.base) base.push(`${sel(n)}{display:none}`);
      if (n.hidden && n.hidden.tablet) tablet.push(`${sel(n)}{display:none}`);
      if (n.hidden && n.hidden.phone) phone.push(`${sel(n)}{display:none}`);
    });
    const ed = editing ? '\n.wb-root{font-family:var(--font);color:var(--ink);background:var(--surface);line-height:1.55}.wb-root h1,.wb-root h2,.wb-root h3{font-family:var(--heading)}.wb-empty{padding:16px;border:2px dashed color-mix(in srgb,var(--ink) 25%,transparent);border-radius:10px;text-align:center;font-size:13px;opacity:.75}' : '';
    return `${tok}\n${BASE_CSS}${ed}\n${base.join('\n')}\n${states.join('\n')}\n@media (max-width: 900px){${tablet.join('')}}\n@media (max-width: 560px){${phone.join('')}}\n`;
  }
  function renderPageBody(project, page, editing) { return (page.root.children || []).map((n) => renderNode(n, { editing, project })).join('\n'); }

  // ---------- generated project ----------
  const RUNTIME = `'use strict';
// Runs the built web app's interactive parts: tabs, carousels, actions, data bindings, forms,
// pattern search, theme, motion and language switches, toasts, countdowns and the health status.
(function () {
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const toast = (t) => { const d = document.createElement('div'); d.className = 'wb-toast'; d.setAttribute('role', 'status'); d.textContent = t; document.body.append(d); setTimeout(() => d.remove(), 3000); };
  const store = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
  document.documentElement.dataset.theme = store.get('wb.theme', matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  if (store.get('wb.motion', '') === 'reduce') document.documentElement.dataset.motion = 'reduce';
  $$('[data-tabs]').forEach((t) => { const tabs = $$('[role=tab]', t); tabs.forEach((b, i) => { b.addEventListener('click', () => { tabs.forEach((x, j) => { x.setAttribute('aria-selected', String(i === j)); document.getElementById(x.getAttribute('aria-controls')).hidden = i !== j; }); }); b.addEventListener('keydown', (e) => { const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (k) { const n = tabs[(i + k + tabs.length) % tabs.length]; n.focus(); n.click(); } }); }); });
  $$('[data-carousel]').forEach((c) => { const s = $$('.wb-slide', c); let i = 0; const go = (d) => { s[i].hidden = true; i = (i + d + s.length) % s.length; s[i].hidden = false; }; c.querySelector('[data-prev]').addEventListener('click', () => go(-1)); c.querySelector('[data-next]').addEventListener('click', () => go(1)); });
  $$('[data-copy]').forEach((b) => b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(b.previousElementSibling.textContent); toast('Copied.'); } catch { toast('Could not copy.'); } }));
  $$('[data-toast]').forEach((b) => b.addEventListener('click', () => toast(b.dataset.toast)));
  $$('[data-theme-switch]').forEach((b) => { const sync = () => b.setAttribute('aria-pressed', String(document.documentElement.dataset.theme === 'dark')); sync(); b.addEventListener('click', () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = t; store.set('wb.theme', t); sync(); }); });
  $$('[data-motion-switch]').forEach((b) => { const sync = () => b.setAttribute('aria-pressed', String(document.documentElement.dataset.motion === 'reduce')); sync(); b.addEventListener('click', () => { const on = document.documentElement.dataset.motion !== 'reduce'; if (on) document.documentElement.dataset.motion = 'reduce'; else delete document.documentElement.dataset.motion; store.set('wb.motion', on ? 'reduce' : ''); sync(); }); });
  $$('[data-lang-switch]').forEach((s) => { s.value = store.get('wb.lang', s.value); document.documentElement.lang = s.value; s.addEventListener('change', () => { document.documentElement.lang = s.value; store.set('wb.lang', s.value); }); });
  $$('[data-until]').forEach((el) => { const end = Date.parse(el.dataset.until); const tick = () => { const ms = Math.max(0, end - Date.now()); const d = Math.floor(ms / 864e5), h = Math.floor(ms / 36e5) % 24, m = Math.floor(ms / 6e4) % 60, s = Math.floor(ms / 1e3) % 60; el.textContent = isNaN(end) ? 'Set a date' : d + 'd ' + h + 'h ' + m + 'm ' + s + 's'; }; tick(); setInterval(tick, 1000); });
  $$('[data-health]').forEach(async (el) => { const t0 = performance.now(); try { const r = await fetch(el.dataset.health, { cache: 'no-store' }); el.textContent = r.ok ? 'Healthy · answered in ' + Math.round(performance.now() - t0) + ' ms' : 'Unhealthy · status ' + r.status; } catch { el.textContent = 'Unreachable'; } });
  $$('[data-pattern-search]').forEach((w) => { const input = w.querySelector('input'); const out = w.querySelector('output'); input.addEventListener('input', () => { const q = input.value; const scope = document.querySelector(w.dataset.patternSearch) || document.body; let rx = null; const m = /^\\/(.+)\\/([a-z]*)$/.exec(q); try { rx = m ? new RegExp(m[1], m[2].replace(/g/g, '')) : null; } catch { out.textContent = 'That pattern is not valid.'; return; } const items = $$('p,li,h1,h2,h3,td,summary', scope); let n = 0; items.forEach((el) => { const hit = !q || (rx ? rx.test(el.textContent) : el.textContent.toLowerCase().includes(q.toLowerCase())); el.style.opacity = hit ? '' : '.35'; if (q && hit) n++; }); out.textContent = q ? n + ' matches' : ''; }); });
  const data = window.__WB_DATA__ || {};
  async function collection(name) { const c = data[name]; if (!c) return []; if (c.kind === 'rest') { const r = await fetch(c.url); return r.json(); } return c.value || []; }
  $$('[data-bind]').forEach(async (el) => { let b; try { b = JSON.parse(el.dataset.bind); } catch { return; } try { const rows = await collection(b.collection); if (b.field === 'count' || !b.field) { el.textContent = Array.isArray(rows) ? String(rows.length) : ''; return; } if (el.tagName === 'UL' || el.tagName === 'OL') { el.innerHTML = ''; for (const r of rows) { const li = document.createElement('li'); li.textContent = String(r[b.field] ?? ''); el.append(li); } } else el.textContent = String((rows[0] || {})[b.field] ?? ''); } catch { el.textContent = 'Could not load ' + b.collection; } });
  $$('form[data-form]').forEach((f) => f.addEventListener('submit', async (e) => { e.preventDefault(); const body = Object.fromEntries(new FormData(f)); try { const r = await fetch('/api/forms/' + encodeURIComponent(f.dataset.form), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); toast(r.ok ? 'Sent. Thank you.' : 'Could not send (status ' + r.status + ').'); if (r.ok) f.reset(); } catch { toast('Could not send: the server did not answer.'); } }));
  $$('[data-actions]').forEach((el) => { let list; try { list = JSON.parse(el.dataset.actions); } catch { return; } el.addEventListener('click', async (e) => { for (const a of list) { const t = a.target || ''; if (a.do === 'navigate') { e.preventDefault(); if (/^(\\/|#|https?:)/.test(t)) location.href = t; } else if (a.do === 'open') { e.preventDefault(); if (/^https?:/.test(t)) window.open(t, '_blank', 'noopener'); } else if (a.do === 'show' || a.do === 'hide' || a.do === 'toggle') { const x = document.querySelector(t); if (x) x.hidden = a.do === 'hide' ? true : a.do === 'show' ? false : !x.hidden; } else if (a.do === 'scroll-to') { const x = document.querySelector(t); if (x) x.scrollIntoView({ behavior: document.documentElement.dataset.motion === 'reduce' ? 'auto' : 'smooth' }); } else if (a.do === 'toast') toast(t); else if (a.do === 'submit') { const x = document.querySelector(t); if (x && x.requestSubmit) x.requestSubmit(); } else if (a.do === 'call-api') { try { const r = await fetch(t, { method: a.method === 'POST' ? 'POST' : 'GET' }); toast(r.ok ? 'Done.' : 'Failed: status ' + r.status); } catch { toast('The API did not answer.'); } } } }); });
})();
`;
  const SERVER = `'use strict';
// Serves the built web app and stores form submissions. No dependencies; Node.js 22 or newer.
const http = require('http');
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, 'public');
const DATA = process.env.DATA_DIR || path.join(__dirname, 'data');
const PORT = Number(process.env.PORT) || 8080;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon' };
const HEADERS = { 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'self'; img-src 'self' https: data:; media-src 'self' https:; style-src 'self'; script-src 'self'; frame-src 'self'; connect-src 'self' https:" };
function send(res, code, type, body) { res.writeHead(code, Object.assign({ 'content-type': type }, HEADERS)); res.end(body); }
http.createServer((req, res) => {
  const url = new URL(req.url, 'http://local');
  if (url.pathname === '/healthz') return send(res, 200, 'application/json', '{"ok":true}');
  const form = /^\\/api\\/forms\\/([a-z0-9-]{1,40})$/.exec(url.pathname);
  if (form && req.method === 'POST') {
    let body = ''; req.on('data', (c) => { body += c; if (body.length > 64 * 1024) req.destroy(); });
    req.on('end', () => { let v; try { v = JSON.parse(body); } catch { return send(res, 400, 'application/json', '{"error":"not JSON"}'); } fs.mkdirSync(DATA, { recursive: true }); fs.appendFileSync(path.join(DATA, form[1] + '.jsonl'), JSON.stringify({ at: new Date().toISOString(), fields: v }) + '\\n'); send(res, 201, 'application/json', '{"ok":true}'); });
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'text/plain', 'Method not allowed');
  let p = path.normalize(decodeURIComponent(url.pathname)).replace(/^([.][.][\\/\\\\])+/, '');
  let f = path.join(ROOT, p);
  if (!f.startsWith(ROOT)) return send(res, 403, 'text/plain', 'Forbidden');
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { const nf = path.join(ROOT, '404.html'); return send(res, 404, 'text/html; charset=utf-8', fs.existsSync(nf) ? fs.readFileSync(nf) : 'Not found'); }
  send(res, 200, TYPES[path.extname(f)] || 'application/octet-stream', fs.readFileSync(f));
}).listen(PORT, () => console.log('Listening on ' + PORT));
`;
  function pagePath(route) { const r = route.replace(/^\/+|\/+$/g, ''); return 'public/' + (r ? r + '/' : '') + 'index.html'; }
  function slug(s) { return String(s || 'web-app').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'web-app'; }
  function generate(project) {
    const errs = validateProject(project); if (errs.length) throw new Error(errs.join('; '));
    const name = slug(project.name);
    const files = {};
    const dataJs = 'window.__WB_DATA__ = ' + JSON.stringify(Object.fromEntries((project.data || []).map((c) => [c.name, c.kind === 'rest' ? { kind: 'rest', url: safeUrl(c.url) } : { kind: 'json', value: c.value }]))).replace(/</g, '\\u003c') + ';\n';
    for (const pg of project.pages) {
      const depth = pg.route.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean).length; const up = depth ? '../'.repeat(depth) : './';
      files[pagePath(pg.route)] = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(pg.title || pg.name)}</title>
${pg.description ? `<meta name="description" content="${esc(pg.description)}">\n` : ''}<link rel="stylesheet" href="${up}assets/site.css">
</head>
<body id="top">
<main>
${renderPageBody(project, pg, false)}
</main>
<script src="${up}assets/data.js"></script>
<script src="${up}assets/app.js"></script>
</body>
</html>
`;
    }
    files['public/assets/site.css'] = projectCss(project, false);
    files['public/assets/app.js'] = RUNTIME;
    files['public/assets/data.js'] = dataJs;
    files['public/404.html'] = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Not found</title><link rel="stylesheet" href="/assets/site.css"></head><body><main style="padding:48px;text-align:center"><h1>Not found</h1><p><a href="/">Go to the home page</a></p></main></body></html>\n`;
    files['server.js'] = SERVER;
    files['package.json'] = JSON.stringify({ name, version: '1.0.0', private: true, description: `${project.name}, built with the Material VM Labs web app builder`, main: 'server.js', scripts: { start: 'node server.js' }, engines: { node: '>=22' } }, null, 2) + '\n';
    files['Dockerfile'] = `FROM node:22-alpine
WORKDIR /app
COPY package.json server.js ./
COPY public ./public
ENV PORT=8080 DATA_DIR=/data
RUN mkdir -p /data && chown node:node /data
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
CMD ["node", "server.js"]
`;
    files['compose.yaml'] = `services:
  ${name}:
    build: .
    image: ${name}:latest
    ports:
      - "8080:8080"
    volumes:
      - ${name}-data:/data
    restart: unless-stopped
volumes:
  ${name}-data:
`;
    files['.dockerignore'] = 'data\nnode_modules\n*.mvlweb.json\n';
    files['README.md'] = `# ${project.name}

Built with the Material VM Labs web app builder. This is a plain project: edit it by hand or open
\`${name}.mvlweb.json\` in the builder again.

- Run without Docker: \`node server.js\` (Node.js 22 or newer), then open http://localhost:8080.
- Run with Docker: \`docker compose up --build\`, then open http://localhost:8080.
- Form submissions are stored as JSON lines in \`data/\` (or the \`/data\` volume in Docker).
- \`/healthz\` answers \`{"ok":true}\` for health checks.

Pages: ${project.pages.map((p) => `${p.name} (${p.route})`).join(', ')}.
`;
    files[`${name}.mvlweb.json`] = JSON.stringify(project, null, 2) + '\n';
    return files;
  }
  // The page the editor canvas and the preview show: one page, inline styles, no scripts.
  function previewDocument(project, page, editing) {
    return `<style>${projectCss(project, editing)}</style><div class="wb-root">${renderPageBody(project, page, editing)}</div>`;
  }

  // Element-level changes from project a to project b, for the version compare.
  function diffProjects(a, b) {
    const index = (p) => { const m = new Map(); for (const pg of p.pages) walk(pg.root, (n, parent) => { if (n.type !== 'page') m.set(n.id, { n, parent: parent ? parent.id : null, at: parent ? parent.children.indexOf(n) : 0, page: pg.name }); }); return m; };
    const A = index(a), B = index(b); const out = [];
    const same = (x, y) => JSON.stringify(x == null ? null : x) === JSON.stringify(y == null ? null : y);
    for (const [id, x] of B) {
      const y = A.get(id);
      if (!y) { out.push({ kind: 'added', id, label: label(x.n), page: x.page }); continue; }
      if (x.parent !== y.parent || x.at !== y.at || x.page !== y.page) out.push({ kind: 'moved', id, label: label(x.n), page: x.page });
      if (x.n.type !== y.n.type || !same(x.n.props, y.n.props)) out.push({ kind: 'content', id, label: label(x.n), page: x.page });
      if (!same(x.n.style, y.n.style) || !same(x.n.states, y.n.states) || !same(x.n.hidden, y.n.hidden)) out.push({ kind: 'restyled', id, label: label(x.n), page: x.page });
      if (!same(x.n.a11y, y.n.a11y) || !same(x.n.adv, y.n.adv) || !same(x.n.actions, y.n.actions) || !same(x.n.bind, y.n.bind) || !!x.n.locked !== !!y.n.locked) out.push({ kind: 'settings', id, label: label(x.n), page: x.page });
    }
    for (const [id, y] of A) if (!B.has(id)) out.push({ kind: 'removed', id, label: label(y.n), page: y.page });
    if (!same(a.tokens, b.tokens)) out.push({ kind: 'theme', id: null, label: 'Theme', page: '' });
    const pa = a.pages.map((p) => p.id + p.name + p.route).join(), pb = b.pages.map((p) => p.id + p.name + p.route).join();
    if (pa !== pb) out.push({ kind: 'pages', id: null, label: 'Pages', page: '' });
    if (!same(a.data, b.data)) out.push({ kind: 'data', id: null, label: 'Collections', page: '' });
    return out;
  }
  // A line diff of two texts (longest common subsequence), for the generated source compare.
  function lineDiff(x, y) {
    const a = String(x).split('\n'), b = String(y).split('\n');
    if (a.length * b.length > 4e6) return [{ op: 'note', text: 'These files are too large to compare line by line.' }];
    const L = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
    for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const out = []; let i = 0, j = 0;
    while (i < a.length && j < b.length) { if (a[i] === b[j]) { out.push({ op: ' ', text: a[i] }); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) out.push({ op: '-', text: a[i++] }); else out.push({ op: '+', text: b[j++] }); }
    while (i < a.length) out.push({ op: '-', text: a[i++] }); while (j < b.length) out.push({ op: '+', text: b[j++] });
    return out;
  }

  return { SCHEMA, BREAKPOINTS, STATES, ACTIONS, ELEMENTS, GROUP_ORDER, CSS_PROPS, ROLES, makeNode, createProject, validateProject, walk, find, isInside, accepts,
    insert, move, remove, duplicate, wrap, unwrap, convert, setValue, moveBy, addPage, label, History, renderNode, projectCss, renderPageBody, previewDocument, generate,
    diffProjects, lineDiff, safeUrl, safeCssValue, safeCustomCss, sanitizeRich, slug, esc, PRESETS: Object.keys(PRESETS) };
});
