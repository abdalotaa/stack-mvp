import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import s from './admin-proposal.module.css';
import Icon from './Icon';
import {
  activity, ageLevel, dayLabel, inventory as seedInventory, money, operations as seedOperations,
  places, priceRefs, stages, type Item, type Operation, type Stage,
} from './data';

type Section = 'hoy' | 'operaciones' | 'inventario' | 'precios' | 'actividad' | 'ajustes';
type Drawer = { kind: 'op'; id: string } | { kind: 'item'; id: string } | { kind: 'new-item' } | null;

const nav: { key: Section; label: string; icon: string; group: 'main' | 'more' }[] = [
  { key: 'hoy', label: 'Hoy', icon: 'home', group: 'main' },
  { key: 'operaciones', label: 'Operaciones', icon: 'inbox', group: 'main' },
  { key: 'inventario', label: 'Inventario', icon: 'box', group: 'main' },
  { key: 'precios', label: 'Precios', icon: 'tag', group: 'more' },
  { key: 'actividad', label: 'Actividad', icon: 'pulse', group: 'more' },
  { key: 'ajustes', label: 'Ajustes', icon: 'gear', group: 'more' },
];

const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(' ');

// Lo que hay que hacer con una operación, en una frase y un botón.
function nextStep(op: Operation): { text: string; action: string; to?: Stage } {
  if (op.stage === 'Cerrada') return { text: op.result === 'Concretada' ? 'Operación concretada. Consulta el historial.' : 'Operación cerrada sin concretar.', action: 'Ver historial' };
  if (op.overdue) return { text: 'La visita ya pasó. Registra si el cliente asistió.', action: 'Registrar asistencia', to: 'En revisión' };
  if (op.stage === 'Por confirmar') return { text: 'Confirma la visita con el cliente. Al aceptar se autoriza la revisión.', action: 'Confirmar visita', to: 'Confirmada' };
  if (op.stage === 'Confirmada') return { text: op.visit?.day === 0 ? `Visita hoy a las ${op.visit.time}. Al llegar, inicia la revisión.` : 'Visita confirmada. Al llegar el cliente, inicia la revisión.', action: 'Cliente llegó · iniciar revisión', to: 'En revisión' };
  if (op.stage === 'En revisión') return { text: op.kind === 'Compra' ? 'Revisa el equipo con el cliente y registra la venta.' : 'Revisa el equipo y captura la oferta final.', action: op.kind === 'Compra' ? 'Registrar venta' : 'Capturar oferta final', to: op.kind === 'Compra' ? 'Cerrada' : 'Oferta final' };
  return { text: `Oferta final de ${money(op.finalOffer ?? op.estimate)}. Confirma importes y cierra.`, action: 'Cerrar operación', to: 'Cerrada' };
}

function useHashSection(): [Section, (s: Section) => void] {
  const [section, setSection] = useState<Section>('hoy');
  useEffect(() => {
    const read = () => { const h = location.hash.slice(1).split('/')[0] as Section; if (nav.some(n => n.key === h)) setSection(h); };
    read(); window.addEventListener('hashchange', read); return () => window.removeEventListener('hashchange', read);
  }, []);
  const go = useCallback((next: Section) => { history.replaceState(null, '', `#${next}`); setSection(next); }, []);
  return [section, go];
}

export default function AdminProposal() {
  const [section, go] = useHashSection();
  const [items, setItems] = useState<Item[]>(seedInventory);
  const [ops, setOps] = useState<Operation[]>(seedOperations);
  const [drawer, setDrawer] = useState<Drawer>(null);
  const [palette, setPalette] = useState(false);
  const [toast, setToast] = useState('');
  const toastTimer = useRef<number | undefined>(undefined);

  const notify = useCallback((text: string) => {
    setToast(text); window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 2600);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && /input|textarea|select/i.test(e.target.tagName);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette(p => !p); return; }
      if (e.key === 'Escape') { setPalette(false); setDrawer(null); return; }
      if (typing) return;
      if (e.key === '/') { e.preventDefault(); setPalette(true); }
      const jump: Record<string, Section> = { '1': 'hoy', '2': 'operaciones', '3': 'inventario' };
      if (jump[e.key]) go(jump[e.key]);
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  // Abrir directamente una ficha desde la URL (#operaciones/o1) para revisión y capturas.
  useEffect(() => {
    const [, id] = location.hash.slice(1).split('/');
    if (!id) return;
    if (id === 'nuevo') setDrawer({ kind: 'new-item' });
    else if (seedOperations.some(o => o.id === id)) setDrawer({ kind: 'op', id });
    else if (seedInventory.some(i => i.id === id)) setDrawer({ kind: 'item', id });
    if (location.hash.endsWith('?k')) setPalette(true);
  }, []);

  const advance = (op: Operation) => {
    const step = nextStep(op);
    if (!step.to) return;
    setOps(list => list.map(o => o.id === op.id ? { ...o, stage: step.to!, overdue: false, result: step.to === 'Cerrada' ? 'Concretada' : o.result } : o));
    notify(`${op.folio}: ${step.action.toLowerCase()} · simulado, no se guardó nada`);
  };

  const counts = {
    pendientes: ops.filter(o => o.stage === 'Por confirmar' || o.overdue).length,
    rojos: items.filter(i => i.status !== 'Vendido' && ageLevel(i.days) === 'red').length,
  };

  const title = nav.find(n => n.key === section)!.label;

  return (
    <div className={s.root}>
      <div className={s.proposalBar}>
        <span><b>Propuesta de panel</b> · Datos de ejemplo, nada se guarda.</span>
        <a href="/demo#admin/inicio">Ver panel actual <Icon name="ext" size={14} /></a>
      </div>
      <div className={s.shell}>
        <aside className={s.sidebar} aria-label="Panel">
          <a className={s.brand} href="#hoy" onClick={e => { e.preventDefault(); go('hoy'); }}>
            <img src="/assets/brand/vector/stack-horizontal-core-on-light.svg" width={104} height={33} alt="STACK" />
          </a>
          <button className={s.searchTrigger} onClick={() => setPalette(true)}>
            <Icon name="search" size={16} /><span>Buscar o ir a…</span><kbd>⌘K</kbd>
          </button>
          <nav className={s.nav}>
            {nav.filter(n => n.group === 'main').map(n => (
              <a key={n.key} href={`#${n.key}`} aria-current={section === n.key ? 'page' : undefined} onClick={e => { e.preventDefault(); go(n.key); }}>
                <Icon name={n.icon} /><span>{n.label}</span>
                {n.key === 'operaciones' && counts.pendientes > 0 && <em className={s.navCount}>{counts.pendientes}</em>}
                {n.key === 'inventario' && counts.rojos > 0 && <em className={cx(s.navCount, s.navCountWarn)}>{counts.rojos}</em>}
              </a>
            ))}
            <p className={s.navLabel}>Herramientas</p>
            {nav.filter(n => n.group === 'more').map(n => (
              <a key={n.key} href={`#${n.key}`} aria-current={section === n.key ? 'page' : undefined} onClick={e => { e.preventDefault(); go(n.key); }}>
                <Icon name={n.icon} /><span>{n.label}</span>
              </a>
            ))}
          </nav>
          <div className={s.account}>
            <span className={s.avatar}>E</span>
            <span><b>Edgar</b><small>Administrador</small></span>
            <a href="/" title="Ir a la tienda" aria-label="Ir a la tienda"><Icon name="ext" size={16} /></a>
          </div>
        </aside>

        <main className={s.main}>
          <header className={s.topbar}>
            <h1>{title}</h1>
            <div className={s.topActions}>
              <button className={s.iconBtn} onClick={() => setPalette(true)} aria-label="Buscar"><Icon name="search" /></button>
              <NewMenu onPick={kind => { if (kind === 'item') setDrawer({ kind: 'new-item' }); else { go('operaciones'); notify(kind === 'cita' ? 'Nueva cita: abriría el selector de horario' : 'Bloquear horario: abriría el selector de horario'); } }} />
            </div>
          </header>
          <div className={s.content}>
            {section === 'hoy' && <Today ops={ops} items={items} open={setDrawer} advance={advance} go={go} />}
            {section === 'operaciones' && <Operations ops={ops} items={items} open={setDrawer} advance={advance} />}
            {section === 'inventario' && <Inventory items={items} setItems={setItems} open={setDrawer} notify={notify} />}
            {section === 'precios' && <Prices notify={notify} />}
            {section === 'actividad' && <Activity />}
            {section === 'ajustes' && <Settings notify={notify} />}
          </div>
        </main>
      </div>

      <nav className={s.bottomNav} aria-label="Panel">
        {nav.filter(n => n.group === 'main').map(n => (
          <a key={n.key} href={`#${n.key}`} aria-current={section === n.key ? 'page' : undefined} onClick={e => { e.preventDefault(); go(n.key); }}>
            <Icon name={n.icon} size={20} /><span>{n.label}</span>
            {n.key === 'operaciones' && counts.pendientes > 0 && <em>{counts.pendientes}</em>}
          </a>
        ))}
        <button onClick={() => setPalette(true)}><Icon name="menu" size={20} /><span>Más</span></button>
      </nav>

      {drawer && <DrawerPanel drawer={drawer} ops={ops} items={items} close={() => setDrawer(null)} advance={advance} setItems={setItems} notify={notify} />}
      {palette && <Palette close={() => setPalette(false)} ops={ops} items={items} go={go} open={setDrawer} />}
      <div className={cx(s.toast, toast && s.toastOn)} role="status">{toast}</div>
    </div>
  );
}

function NewMenu({ onPick }: { onPick: (kind: 'item' | 'cita' | 'bloqueo') => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={s.menuWrap}>
      <button className={s.primary} onClick={() => setOpen(o => !o)} aria-expanded={open}><Icon name="plus" size={16} />Nuevo</button>
      {open && <div className={s.menu} role="menu" onMouseLeave={() => setOpen(false)}>
        <button role="menuitem" onClick={() => { setOpen(false); onPick('item'); }}><Icon name="box" size={16} />Equipo en inventario</button>
        <button role="menuitem" onClick={() => { setOpen(false); onPick('cita'); }}><Icon name="cal" size={16} />Cita</button>
        <button role="menuitem" onClick={() => { setOpen(false); onPick('bloqueo'); }}><Icon name="clock" size={16} />Bloquear horario</button>
      </div>}
    </div>
  );
}

const KindBadge = ({ kind }: { kind: Operation['kind'] }) => <span className={cx(s.kind, kind === 'Vende' ? s.kindSell : kind === 'Compra' ? s.kindBuy : s.kindTrade)}>{kind}</span>;
const StageBadge = ({ op }: { op: Operation }) => {
  const tone = op.overdue ? s.toneBad : op.stage === 'Por confirmar' ? s.toneWarn : op.stage === 'Cerrada' ? (op.result === 'Concretada' ? s.toneGood : s.toneMuted) : s.toneBlue;
  return <span className={cx(s.pill, tone)}>{op.overdue ? 'Visita vencida' : op.stage === 'Cerrada' ? op.result : op.stage}</span>;
};
const Cond = ({ c }: { c: string }) => <span className={cx(s.cond, s[`cond${c}`])}>{c}</span>;
const Age = ({ days }: { days: number }) => <span className={cx(s.age, s[`age_${ageLevel(days)}`])}><i />{days === 0 ? 'Hoy' : `${days} d`}</span>;

/* ----------------------------- Hoy ----------------------------- */
function Today({ ops, items, open, advance, go }: { ops: Operation[]; items: Item[]; open: (d: Drawer) => void; advance: (o: Operation) => void; go: (s: Section) => void }) {
  const todo = ops.filter(o => o.stage !== 'Cerrada' && (o.overdue || o.stage === 'Por confirmar' || o.stage === 'En revisión' || o.stage === 'Oferta final'))
    .sort((a, b) => Number(!!b.overdue) - Number(!!a.overdue));
  const agenda = ops.filter(o => o.visit?.day === 0 && o.stage !== 'Cerrada').sort((a, b) => a.visit!.time.localeCompare(b.visit!.time));
  const stock = items.filter(i => i.status !== 'Vendido');
  const red = stock.filter(i => ageLevel(i.days) === 'red').sort((a, b) => b.days - a.days);
  const kpis = [
    { label: 'En stock', value: String(stock.filter(i => i.status === 'Stock').length), hint: `${stock.filter(i => i.status === 'Apartado').length} apartado` },
    { label: 'Ventas · 7 días', value: money(6990), hint: '1 equipo' },
    { label: 'Por confirmar', value: String(ops.filter(o => o.stage === 'Por confirmar').length), hint: 'solicitudes nuevas' },
    { label: 'Visitas hoy', value: String(agenda.length), hint: 'Hora de CDMX' },
    { label: 'Margen promedio', value: '24 %', hint: 'ventas registradas' },
  ];
  return <>
    <p className={s.greeting}>Martes 17 de noviembre · <b>{todo.length} cosas por resolver</b></p>
    <dl className={s.kpis}>{kpis.map(k => <div key={k.label}><dt>{k.label}</dt><dd>{k.value}</dd><small>{k.hint}</small></div>)}</dl>
    <div className={s.todayGrid}>
      <section className={s.card}>
        <header className={s.cardHead}><h2>Por hacer</h2><span className={s.muted}>Ordenado por urgencia</span></header>
        <ul className={s.queue}>
          {todo.map(o => { const step = nextStep(o); return (
            <li key={o.id} className={cx(o.overdue && s.queueUrgent)}>
              <button className={s.queueMain} onClick={() => open({ kind: 'op', id: o.id })}>
                <span className={s.queueTop}><StageBadge op={o} /><KindBadge kind={o.kind} /><span className={s.muted}>{o.folio}</span></span>
                <strong>{o.client} · {o.device}</strong>
                <span className={s.muted}>{step.text}</span>
              </button>
              <div className={s.queueActions}>
                <a className={s.ghostIcon} href={`https://wa.me/52${o.phone}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp a ${o.client}`} title="Abrir WhatsApp"><Icon name="chat" /></a>
                {step.to && <button className={s.secondary} onClick={() => advance(o)}>{step.action}</button>}
              </div>
            </li>); })}
          {!todo.length && <li className={s.empty}><Icon name="check" /> Todo al día.</li>}
        </ul>
      </section>
      <div className={s.stack}>
        <section className={s.card}>
          <header className={s.cardHead}><h2>Agenda de hoy</h2><button className={s.link} onClick={() => go('operaciones')}>Ver semana</button></header>
          <ol className={s.timeline}>
            {agenda.map(o => (
              <li key={o.id}><button onClick={() => open({ kind: 'op', id: o.id })}>
                <time>{o.visit!.time}</time>
                <span><strong>{o.client}</strong><small>{o.kind} · {o.device}</small><small><Icon name="pin" size={12} /> {o.visit!.place}</small></span>
                <StageBadge op={o} />
              </button></li>
            ))}
          </ol>
        </section>
        <section className={s.card}>
          <header className={s.cardHead}><h2>Inventario detenido</h2><button className={s.link} onClick={() => go('inventario')}>Ver todo</button></header>
          <ul className={s.mini}>
            {red.map(i => <li key={i.id}><button onClick={() => open({ kind: 'item', id: i.id })}><img src={i.image} alt="" /><span><strong>{i.model}</strong><small>{i.sku} · {money(i.price)}</small></span><Age days={i.days} /></button></li>)}
          </ul>
          <p className={s.footnote}>18 días o más sin venderse. Considera promoverlos o ajustar precio.</p>
        </section>
      </div>
    </div>
  </>;
}

/* -------------------------- Operaciones -------------------------- */
function Operations({ ops, items, open, advance }: { ops: Operation[]; items: Item[]; open: (d: Drawer) => void; advance: (o: Operation) => void }) {
  const [view, setView] = useState<'lista' | 'agenda'>('lista');
  const [stage, setStage] = useState<'Activas' | Stage>('Activas');
  const [kind, setKind] = useState<'Todas' | Operation['kind']>('Todas');
  const [q, setQ] = useState('');
  const rows = ops.filter(o => (stage === 'Activas' ? o.stage !== 'Cerrada' : o.stage === stage) && (kind === 'Todas' || o.kind === kind)
    && (!q || `${o.client} ${o.device} ${o.folio}`.toLowerCase().includes(q.toLowerCase())));
  const tabs: ('Activas' | Stage)[] = ['Activas', ...stages];
  return <>
    <div className={s.toolbar}>
      <div className={s.tabs} role="tablist">
        {tabs.map(t => <button key={t} role="tab" aria-selected={stage === t} onClick={() => setStage(t)}>{t}<span>{t === 'Activas' ? ops.filter(o => o.stage !== 'Cerrada').length : ops.filter(o => o.stage === t).length}</span></button>)}
      </div>
      <div className={s.toolbarRight}>
        <label className={s.search}><Icon name="search" size={16} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Cliente, equipo o folio" aria-label="Buscar operaciones" /></label>
        <select className={s.select} value={kind} onChange={e => setKind(e.target.value as typeof kind)} aria-label="Tipo de operación"><option>Todas</option><option>Vende</option><option>Compra</option><option>Trade-In</option></select>
        <div className={s.segment} role="group" aria-label="Vista">
          <button aria-pressed={view === 'lista'} onClick={() => setView('lista')}><Icon name="list" size={16} />Lista</button>
          <button aria-pressed={view === 'agenda'} onClick={() => setView('agenda')}><Icon name="cal" size={16} />Agenda</button>
        </div>
      </div>
    </div>
    {view === 'lista' ? (
      <div className={s.tableCard}>
        <table className={s.table}>
          <thead><tr><th>Cliente</th><th>Operación</th><th>Visita</th><th>Estimado</th><th>Estado</th><th aria-label="Acciones" /></tr></thead>
          <tbody>
            {rows.map(o => { const step = nextStep(o); const store = items.find(i => i.id === o.storeItemId); return (
              <tr key={o.id} onClick={() => open({ kind: 'op', id: o.id })} className={cx(o.overdue && s.rowUrgent)}>
                <td><strong>{o.client}</strong><small>{o.folio} · {o.createdAgo}</small></td>
                <td><KindBadge kind={o.kind} /> {o.device}{store && <small>{o.kind === 'Trade-In' ? `Por ${store.model} · ${store.sku}` : `Equipo de STACK · ${store.sku}`}</small>}</td>
                <td>{o.visit ? <>{dayLabel(o.visit.day)} · {o.visit.time}<small>{o.visit.place}</small></> : '—'}</td>
                <td className={s.num}>{o.kind === 'Compra' ? <span className={s.muted}>{money(store?.price)}</span> : money(o.finalOffer ?? o.estimate)}</td>
                <td><StageBadge op={o} /></td>
                <td className={s.rowActions} onClick={e => e.stopPropagation()}>{step.to && <button className={s.secondary} onClick={() => advance(o)}>{step.action}</button>}</td>
              </tr>); })}
          </tbody>
        </table>
        {!rows.length && <p className={s.empty}>Sin operaciones con estos filtros.</p>}
      </div>
    ) : <Week ops={rows} open={open} />}
  </>;
}

function Week({ ops, open }: { ops: Operation[]; open: (d: Drawer) => void }) {
  const days = [{ d: -1, l: 'Lun 16' }, { d: 0, l: 'Mar 17' }, { d: 1, l: 'Mié 18' }, { d: 2, l: 'Jue 19' }, { d: 3, l: 'Vie 20' }, { d: 4, l: 'Sáb 21' }];
  return <div className={s.week}>
    {days.map(day => <div key={day.d} className={cx(s.weekCol, day.d === 0 && s.weekToday)}>
      <h3>{day.l}{day.d === 0 && <span>Hoy</span>}</h3>
      {ops.filter(o => o.visit?.day === day.d).sort((a, b) => a.visit!.time.localeCompare(b.visit!.time)).map(o => (
        <button key={o.id} className={cx(s.weekCard, o.stage === 'Por confirmar' && s.weekPending, o.overdue && s.weekOverdue)} onClick={() => open({ kind: 'op', id: o.id })}>
          <time>{o.visit!.time}</time><strong>{o.client}</strong><small>{o.kind} · {o.visit!.place}</small>
        </button>
      ))}
    </div>)}
  </div>;
}

/* --------------------------- Inventario --------------------------- */
function Inventory({ items, setItems, open, notify }: { items: Item[]; setItems: (f: (i: Item[]) => Item[]) => void; open: (d: Drawer) => void; notify: (t: string) => void }) {
  const [filter, setFilter] = useState('En venta');
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const filters: [string, (i: Item) => boolean][] = [
    ['En venta', i => i.status !== 'Vendido'], ['Stock', i => i.status === 'Stock'], ['Apartados', i => i.status === 'Apartado'],
    ['Detenidos', i => i.status !== 'Vendido' && ageLevel(i.days) === 'red'], ['Ocultos', i => !i.visible && i.status !== 'Vendido'], ['Vendidos', i => i.status === 'Vendido'],
  ];
  const test = filters.find(f => f[0] === filter)![1];
  const rows = items.filter(i => test(i) && (!q || `${i.sku} ${i.brand} ${i.model} ${i.spec}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => b.days - a.days);
  const toggle = (id: string) => setSel(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const bulk = (label: string, patch: Partial<Item>) => { setItems(list => list.map(i => sel.has(i.id) ? { ...i, ...patch } : i)); notify(`${sel.size} equipos: ${label} · simulado`); setSel(new Set()); };
  return <>
    <div className={s.toolbar}>
      <div className={s.chips} role="group" aria-label="Filtrar inventario">
        {filters.map(([label, f]) => <button key={label} aria-pressed={filter === label} onClick={() => { setFilter(label); setSel(new Set()); }}>{label}<span>{items.filter(f).length}</span></button>)}
      </div>
      <div className={s.toolbarRight}>
        <label className={s.search}><Icon name="search" size={16} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="SKU, marca o modelo" aria-label="Buscar inventario" /></label>
        <button className={s.secondary} onClick={() => notify('Importar stock CSV: abriría el asistente de columnas')}><Icon name="upload" size={16} />Importar</button>
      </div>
    </div>
    {sel.size > 0 && <div className={s.bulk}>
      <b>{sel.size} seleccionados</b>
      <button onClick={() => bulk('apartados', { status: 'Apartado' })}>Apartar</button>
      <button onClick={() => bulk('ocultos del catálogo', { visible: false })}>Ocultar del catálogo</button>
      <button onClick={() => bulk('visibles en catálogo', { visible: true })}>Mostrar en catálogo</button>
      <button onClick={() => notify('Ajustar precio: abriría un ajuste por % o monto para la selección')}>Ajustar precio</button>
      <button className={s.bulkClose} onClick={() => setSel(new Set())} aria-label="Quitar selección"><Icon name="x" size={16} /></button>
    </div>}
    <div className={s.tableCard}>
      <table className={s.table}>
        <thead><tr><th className={s.checkCol}><input type="checkbox" aria-label="Seleccionar todo" checked={rows.length > 0 && rows.every(r => sel.has(r.id))} onChange={e => setSel(e.target.checked ? new Set(rows.map(r => r.id)) : new Set())} /></th><th>Equipo</th><th>Cond.</th><th>En inventario</th><th>Catálogo</th><th className={s.num}>Precio</th><th className={s.num}>Margen</th><th aria-label="Acciones" /></tr></thead>
        <tbody>
          {rows.map(i => (
            <tr key={i.id} onClick={() => open({ kind: 'item', id: i.id })} className={cx(sel.has(i.id) && s.rowSelected)}>
              <td className={s.checkCol} onClick={e => e.stopPropagation()}><input type="checkbox" checked={sel.has(i.id)} onChange={() => toggle(i.id)} aria-label={`Seleccionar ${i.model}`} /></td>
              <td><div className={s.itemCell}><img src={i.image} alt="" /><span><strong>{i.model}</strong><small>{i.sku} · {i.spec}</small></span></div></td>
              <td><Cond c={i.condition} /></td>
              <td>{i.status === 'Vendido' ? <span className={cx(s.pill, s.toneGood)}>Vendido</span> : <><Age days={i.days} />{i.status === 'Apartado' && <span className={cx(s.pill, s.toneWarn, s.ml)}>Apartado</span>}</>}</td>
              <td>{i.visible ? <span className={s.muted}><Icon name="eye" size={14} /> Visible{i.photos < 5 && ` · ${i.photos}/5 fotos`}</span> : <span className={s.warnText}><Icon name="eyeOff" size={14} /> Oculto · {i.photos === 0 ? 'sin fotos' : `${i.photos}/5 fotos`}</span>}</td>
              <td className={s.num}><strong>{money(i.price)}</strong></td>
              <td className={s.num}><span className={s.muted}>{Math.round((i.price - i.cost) / i.price * 100)} %</span></td>
              <td className={s.rowActions} onClick={e => e.stopPropagation()}>
                {i.status !== 'Vendido' && <button className={s.secondary} onClick={() => { setItems(list => list.map(x => x.id === i.id ? { ...x, status: 'Vendido' } : x)); notify(`${i.sku} vendido · simulado`); }}>Vender</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!rows.length && <p className={s.empty}>Sin equipos con estos filtros.</p>}
    </div>
    <p className={s.footnote}><span className={cx(s.age, s.age_green)}><i />0–10 d</span> <span className={cx(s.age, s.age_amber)}><i />11–17 d</span> <span className={cx(s.age, s.age_red)}><i />18 d o más</span> · Ordenado por días en inventario.</p>
  </>;
}

/* ----------------------------- Precios ----------------------------- */
function Prices({ notify }: { notify: (t: string) => void }) {
  const [q, setQ] = useState('');
  const rows = priceRefs.filter(r => !q || `${r.model} ${r.cap} ${r.box}`.toLowerCase().includes(q.toLowerCase()));
  return <>
    <section className={cx(s.card, s.importCard)}>
      <div><h2>Catálogo STACK_MASTER</h2><p className={s.muted}>7 referencias de ejemplo · Última importación: 15 nov, 18:20 · Oferta = promedio de Efectivo + $1 de ajuste</p></div>
      <button className={s.primary} onClick={() => notify('Importar: mostraría vista previa de nuevas, actualizadas y excluidas antes de confirmar')}><Icon name="upload" size={16} />Importar CSV</button>
    </section>
    <div className={s.toolbar}>
      <label className={cx(s.search, s.searchWide)}><Icon name="search" size={16} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Modelo, capacidad o BoxID (busca mientras escribes)" aria-label="Buscar referencias" /></label>
    </div>
    <div className={s.tableCard}>
      <table className={s.table}>
        <thead><tr><th>Modelo</th><th>Cond.</th><th className={s.num}>Efectivo</th><th className={s.num}>Vale</th><th className={s.num}>Venta</th><th className={s.num}>Oferta STACK</th><th>Actualizado</th></tr></thead>
        <tbody>{rows.map(r => <tr key={r.box}><td><strong>{r.model}</strong><small>{r.cap} · {r.box}</small></td><td><Cond c={r.cond} /></td><td className={s.num}>{money(r.cash)}</td><td className={s.num}>{money(r.voucher)}</td><td className={s.num}>{money(r.sale)}</td><td className={s.num}><strong>{money(r.cash + 1)}</strong></td><td className={s.muted}>{r.updated}</td></tr>)}</tbody>
      </table>
    </div>
  </>;
}

/* ---------------------------- Actividad ---------------------------- */
function Activity() {
  const funnel = [['Fichas consultadas', 184], ['Iniciaron cotización', 41], ['Aceptaron estimado', 22], ['Pidieron visita', 14], ['Asistieron', 9]] as const;
  return <div className={s.todayGrid}>
    <section className={s.card}>
      <header className={s.cardHead}><h2>Últimos movimientos</h2><select className={s.select} aria-label="Periodo"><option>Últimos 7 días</option><option>Hoy</option><option>30 días</option></select></header>
      <ul className={s.feed}>{activity.map((a, n) => <li key={n}><span className={s.feedIcon}><Icon name={a.icon} size={16} /></span><span>{a.text}<small>{a.t}</small></span><span className={cx(s.pill, s.toneMuted)}>{a.tag}</span></li>)}</ul>
    </section>
    <section className={s.card}>
      <header className={s.cardHead}><h2>Del interés a la visita</h2><span className={s.muted}>7 días</span></header>
      <ol className={s.funnel}>{funnel.map(([label, value]) => <li key={label}><span>{label}</span><b>{value}</b><i style={{ width: `${Math.max(6, value / funnel[0][1] * 100)}%` }} /></li>)}</ol>
      <p className={s.footnote}>Cifras ilustrativas.</p>
    </section>
  </div>;
}

/* ----------------------------- Ajustes ----------------------------- */
function Settings({ notify }: { notify: (t: string) => void }) {
  const groups = ['Tienda y contacto', 'Precios y Trade-In', 'Citas y horarios', 'Medición y privacidad', 'Texto legal'];
  const [active, setActive] = useState(groups[0]);
  const [dirty, setDirty] = useState(false);
  const field = (label: string, value: string, hint?: string) => <label className={s.field}><span>{label}</span><input defaultValue={value} onChange={() => setDirty(true)} />{hint && <small>{hint}</small>}</label>;
  return <div className={s.settings}>
    <nav className={s.subnav}>{groups.map(g => <button key={g} aria-current={g === active ? 'true' : undefined} onClick={() => setActive(g)}>{g}</button>)}</nav>
    <section className={s.card}>
      <header className={s.cardHead}><h2>{active}</h2></header>
      <div className={s.formGrid}>
        {active === 'Tienda y contacto' && <>{field('WhatsApp de la tienda', '525646746029', 'Con código de país, sin espacios.')}{field('Dirección', 'Av. Juárez 2915, Puebla')}{field('Garantía para el cliente', '30 días en funcionamiento')}</>}
        {active === 'Precios y Trade-In' && <>{field('Bonificación Trade-In', '0 %')}{field('Ajuste en plaza', '$100')}{field('Ajuste sobre Efectivo', '$1')}</>}
        {active === 'Citas y horarios' && <>{field('Duración por cita', '30 min')}{field('Puntos de entrega', places.join(', '))}{field('Horario', 'Lun a sáb · 10:00 a 19:00')}</>}
        {active === 'Medición y privacidad' && <>{field('Conservar eventos', '90 días')}{field('Versión de consentimiento', '2026-10')}</>}
        {active === 'Texto legal' && <label className={cx(s.field, s.fieldWide)}><span>Aviso de privacidad</span><textarea defaultValue="STACK usa tus datos únicamente para dar seguimiento a tu solicitud…" onChange={() => setDirty(true)} /></label>}
      </div>
    </section>
    {dirty && <div className={s.saveBar}><span>Tienes cambios sin guardar</span><button className={s.secondary} onClick={() => setDirty(false)}>Descartar</button><button className={s.primary} onClick={() => { setDirty(false); notify('Configuración guardada · simulado'); }}>Guardar</button></div>}
  </div>;
}

/* ------------------------------ Drawer ------------------------------ */
function DrawerPanel({ drawer, ops, items, close, advance, setItems, notify }: { drawer: NonNullable<Drawer>; ops: Operation[]; items: Item[]; close: () => void; advance: (o: Operation) => void; setItems: (f: (i: Item[]) => Item[]) => void; notify: (t: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.focus(); }, [drawer]);
  let body: ReactNode = null;
  if (drawer.kind === 'op') { const op = ops.find(o => o.id === drawer.id); if (op) body = <OpDetail op={op} items={items} advance={advance} notify={notify} />; }
  else if (drawer.kind === 'item') { const item = items.find(i => i.id === drawer.id); if (item) body = <ItemDetail item={item} setItems={setItems} notify={notify} close={close} />; }
  else body = <NewItem close={close} notify={notify} />;
  return <>
    <div className={s.scrim} onClick={close} />
    <div className={s.drawer} role="dialog" aria-modal="true" tabIndex={-1} ref={ref}>
      <button className={cx(s.iconBtn, s.drawerClose)} onClick={close} aria-label="Cerrar (Esc)"><Icon name="x" /></button>
      {body}
    </div>
  </>;
}

function OpDetail({ op, items, advance, notify }: { op: Operation; items: Item[]; advance: (o: Operation) => void; notify: (t: string) => void }) {
  const step = nextStep(op); const store = items.find(i => i.id === op.storeItemId);
  const current = stages.indexOf(op.stage);
  return <div className={s.detail}>
    <header className={s.detailHead}>
      <span className={s.queueTop}><KindBadge kind={op.kind} /><StageBadge op={op} /><span className={s.muted}>{op.folio} · {op.createdAgo}</span></span>
      <h2>{op.client}</h2>
      <div className={s.contactRow}>
        <a className={s.whatsapp} href={`https://wa.me/52${op.phone}`} target="_blank" rel="noreferrer"><Icon name="chat" size={16} />WhatsApp</a>
        <span className={s.muted}>{op.phone.replace(/(\d{3})(\d{3})(\d{4})/, '$1 $2 $3')}</span>
      </div>
    </header>
    <ol className={s.stepper} aria-label="Avance de la operación">
      {stages.map((st, n) => <li key={st} className={cx(n < current && s.stepDone, n === current && s.stepNow)}><i>{n < current ? <Icon name="check" size={12} /> : n + 1}</i><span>{st}</span></li>)}
    </ol>
    <div className={cx(s.nextBox, op.overdue && s.nextBoxUrgent)}>
      <span><small>Siguiente paso</small>{step.text}</span>
      {step.to && <button className={s.primary} onClick={() => advance(op)}>{step.action}<Icon name="arrow" size={16} /></button>}
    </div>
    <section className={s.block}>
      <h3>{op.kind === 'Trade-In' ? 'Intercambio' : 'Equipo'}</h3>
      {op.kind === 'Trade-In' ? <div className={s.swap}>
        <div><small>Entrega el cliente</small><strong>{op.device}</strong><span>Condición declarada <Cond c={op.deviceCondition} /></span></div>
        <Icon name="swap" />
        <div><small>Entrega STACK</small><strong>{store?.model}</strong><span>{store?.sku} · {money(store?.price)}</span></div>
      </div> : <dl className={s.facts}>
        <div><dt>{op.kind === 'Compra' ? 'Equipo de STACK' : 'Equipo del cliente'}</dt><dd>{op.kind === 'Compra' ? `${store?.model} · ${store?.sku}` : op.device}</dd></div>
        <div><dt>Condición</dt><dd><Cond c={op.deviceCondition} /></dd></div>
        <div><dt>{op.kind === 'Compra' ? 'Precio' : 'Estimado'}</dt><dd>{op.kind === 'Compra' ? money(store?.price) : op.estimate == null ? 'Valoración por asesor' : money(op.estimate)}</dd></div>
        {op.finalOffer != null && <div><dt>Oferta final</dt><dd><strong>{money(op.finalOffer)}</strong></dd></div>}
      </dl>}
      {op.note && <p className={s.note}>{op.note}</p>}
    </section>
    <section className={s.block}>
      <h3>Visita</h3>
      {op.visit ? <div className={s.visitRow}>
        <span><Icon name="cal" size={16} />{dayLabel(op.visit.day)} · {op.visit.time}</span>
        <span><Icon name="pin" size={16} />{op.visit.place}</span>
        <button className={s.link} onClick={() => notify('Reprogramar: abriría los horarios libres de ese día')}>Reprogramar</button>
      </div> : <p className={s.muted}>Sin visita agendada.</p>}
    </section>
    <section className={s.block}>
      <h3>Historial</h3>
      <ul className={s.history}>
        <li><i />Solicitud recibida desde el sitio<small>{op.createdAgo}</small></li>
        {current >= 1 && <li><i />Visita confirmada y revisión autorizada<small>por Edgar</small></li>}
        {current >= 2 && <li><i />Cliente asistió · revisión iniciada</li>}
        {current >= 3 && <li><i />Oferta final capturada</li>}
        {current >= 4 && <li><i />Operación {op.result === 'Concretada' ? 'concretada' : 'cerrada'}</li>}
      </ul>
    </section>
    {op.stage !== 'Cerrada' && <footer className={s.detailFoot}>
      <button className={s.dangerGhost} onClick={() => notify('Cerrar sin concretar: pediría motivo y qué hacer con el apartado')}>Cerrar sin concretar</button>
    </footer>}
  </div>;
}

function ItemDetail({ item, setItems, notify, close }: { item: Item; setItems: (f: (i: Item[]) => Item[]) => void; notify: (t: string) => void; close: () => void }) {
  const [tab, setTab] = useState<'Datos' | 'Fotos' | 'Interno'>('Datos');
  const patch = (p: Partial<Item>, label: string) => { setItems(list => list.map(i => i.id === item.id ? { ...i, ...p } : i)); notify(`${item.sku}: ${label} · simulado`); };
  return <div className={s.detail}>
    <header className={cx(s.detailHead, s.itemHead)}>
      <img src={item.image} alt="" />
      <div>
        <span className={s.queueTop}><Cond c={item.condition} />{item.status === 'Vendido' ? <span className={cx(s.pill, s.toneGood)}>Vendido</span> : <Age days={item.days} />}{item.status === 'Apartado' && <span className={cx(s.pill, s.toneWarn)}>Apartado</span>}</span>
        <h2>{item.model}</h2>
        <p className={s.muted}>{item.brand} · {item.sku} · {item.spec}</p>
      </div>
    </header>
    <div className={s.quickRow}>
      {item.status !== 'Vendido' && <button className={s.primary} onClick={() => patch({ status: 'Vendido' }, 'venta registrada')}><Icon name="cash" size={16} />Registrar venta</button>}
      {item.status === 'Stock' && <button className={s.secondary} onClick={() => patch({ status: 'Apartado' }, 'apartado')}>Apartar</button>}
      {item.status === 'Apartado' && <button className={s.secondary} onClick={() => patch({ status: 'Stock' }, 'liberado')}>Liberar apartado</button>}
      <button className={s.secondary} onClick={() => patch({ visible: !item.visible }, item.visible ? 'oculto' : 'visible')}><Icon name={item.visible ? 'eyeOff' : 'eye'} size={16} />{item.visible ? 'Ocultar' : 'Publicar'}</button>
      <a className={s.secondary} href="/#equipos" target="_blank" rel="noreferrer"><Icon name="ext" size={16} />Ver en tienda</a>
    </div>
    <div className={s.tabs} role="tablist">{(['Datos', 'Fotos', 'Interno'] as const).map(t => <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>{t}{t === 'Fotos' && <span>{item.photos}/5</span>}</button>)}</div>
    {tab === 'Datos' && <div className={s.formGrid}>
      <label className={s.field}><span>Precio de venta</span><input defaultValue={item.price} inputMode="numeric" /></label>
      <label className={s.field}><span>Condición</span><select defaultValue={item.condition}><option>A</option><option>B</option><option>C</option></select></label>
      <label className={s.field}><span>Especificaciones</span><input defaultValue={item.spec} /></label>
      <label className={s.field}><span>Salud de batería</span><input defaultValue={item.battery ? `${item.battery} %` : ''} placeholder="No aplica" /></label>
      <label className={cx(s.field, s.fieldWide)}><span>Detalles visibles para el cliente</span><textarea defaultValue="Marcas leves de uso en la carcasa. Pantalla sin rayones." /></label>
    </div>}
    {tab === 'Fotos' && <div className={s.photos}>{Array.from({ length: 5 }, (_, n) => n < item.photos ? <img key={n} src={item.image} alt={`Foto ${n + 1}`} /> : <button key={n} onClick={() => notify('Subir foto · simulado')}><Icon name="plus" />{n === 4 ? 'Promocional' : 'Agregar'}</button>)}</div>}
    {tab === 'Interno' && <dl className={s.facts}>
      <div><dt>Costo</dt><dd>{money(item.cost)}</dd></div>
      <div><dt>Margen esperado</dt><dd>{money(item.price - item.cost)} · {Math.round((item.price - item.cost) / item.price * 100)} %</dd></div>
      <div><dt>Días en inventario</dt><dd>{item.days}</dd></div>
      <div><dt>Capital detenido</dt><dd>{money(item.cost)}</dd></div>
    </dl>}
    <footer className={s.detailFoot}>
      <button className={s.dangerGhost} onClick={() => notify('Eliminar: pediría confirmación y conservaría el historial')}>Eliminar equipo</button>
      <span className={s.grow} />
      <button className={s.secondary} onClick={close}>Cancelar</button>
      <button className={s.primary} onClick={() => { notify('Cambios guardados · simulado'); close(); }}>Guardar</button>
    </footer>
  </div>;
}

function NewItem({ close, notify }: { close: () => void; notify: (t: string) => void }) {
  return <div className={s.detail}>
    <header className={s.detailHead}><h2>Nuevo equipo</h2><p className={s.muted}>Solo lo indispensable para publicarlo. Lo demás se completa después desde su ficha.</p></header>
    <div className={s.formGrid}>
      <label className={cx(s.field, s.fieldWide)}><span>Modelo</span><input placeholder="Ej. iPhone 14 Pro 256 GB" autoFocus /><small>Sugerimos marca y tipo a partir del modelo.</small></label>
      <label className={s.field}><span>Condición</span><select><option>A</option><option>B</option><option>C</option></select></label>
      <label className={s.field}><span>Precio de venta</span><input inputMode="numeric" placeholder="$" /></label>
      <label className={s.field}><span>Costo de compra</span><input inputMode="numeric" placeholder="$" /><small>Privado. No se muestra en el catálogo.</small></label>
      <label className={s.field}><span>Fecha de compra</span><input type="date" defaultValue="2026-11-17" /></label>
    </div>
    <footer className={s.detailFoot}><span className={s.grow} /><button className={s.secondary} onClick={close}>Cancelar</button><button className={s.primary} onClick={() => { notify('Equipo agregado como oculto hasta subir fotos · simulado'); close(); }}>Agregar</button></footer>
  </div>;
}

/* ------------------------------ Paleta ------------------------------ */
function Palette({ close, ops, items, go, open }: { close: () => void; ops: Operation[]; items: Item[]; go: (s: Section) => void; open: (d: Drawer) => void }) {
  const [q, setQ] = useState('');
  const [cursor, setCursor] = useState(0);
  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    const out: { group: string; label: string; hint: string; icon: string; run: () => void }[] = [];
    nav.forEach(n => { if (!term || n.label.toLowerCase().includes(term)) out.push({ group: 'Ir a', label: n.label, hint: '', icon: n.icon, run: () => go(n.key) }); });
    [['Nuevo equipo', 'box', () => open({ kind: 'new-item' })]].forEach(([label, icon, run]) => { if (!term || (label as string).toLowerCase().includes(term)) out.push({ group: 'Acciones', label: label as string, hint: '', icon: icon as string, run: run as () => void }); });
    if (term) {
      ops.filter(o => `${o.client} ${o.folio} ${o.device}`.toLowerCase().includes(term)).slice(0, 5).forEach(o => out.push({ group: 'Operaciones', label: `${o.client} · ${o.device}`, hint: `${o.folio} · ${o.stage}`, icon: 'inbox', run: () => { go('operaciones'); open({ kind: 'op', id: o.id }); } }));
      items.filter(i => `${i.sku} ${i.model} ${i.brand}`.toLowerCase().includes(term)).slice(0, 5).forEach(i => out.push({ group: 'Inventario', label: i.model, hint: `${i.sku} · ${money(i.price)}`, icon: 'box', run: () => { go('inventario'); open({ kind: 'item', id: i.id }); } }));
    }
    return out;
  }, [q, ops, items, go, open]);
  const pick = (n: number) => { const r = results[n]; if (r) { close(); r.run(); } };
  let lastGroup = '';
  return <>
    <div className={s.scrim} onClick={close} />
    <div className={s.palette} role="dialog" aria-modal="true" aria-label="Buscar">
      <label className={s.paletteInput}><Icon name="search" /><input autoFocus value={q} placeholder="Busca clientes, folios, SKU o secciones…" onChange={e => { setQ(e.target.value); setCursor(0); }}
        onKeyDown={e => { if (e.key === 'ArrowDown') { e.preventDefault(); setCursor(c => Math.min(c + 1, results.length - 1)); } if (e.key === 'ArrowUp') { e.preventDefault(); setCursor(c => Math.max(c - 1, 0)); } if (e.key === 'Enter') pick(cursor); }} /><kbd>Esc</kbd></label>
      <ul className={s.paletteList}>
        {results.map((r, n) => { const head = r.group !== lastGroup; lastGroup = r.group; return (
          <li key={`${r.group}-${r.label}-${n}`}>
            {head && <p className={s.paletteGroup}>{r.group}</p>}
            <button className={cx(n === cursor && s.paletteActive)} onMouseEnter={() => setCursor(n)} onClick={() => pick(n)}><Icon name={r.icon} size={16} /><span>{r.label}</span><small>{r.hint}</small></button>
          </li>); })}
        {!results.length && <li className={s.empty}>Sin resultados para «{q}».</li>}
      </ul>
      <p className={s.paletteHelp}><kbd>↑</kbd><kbd>↓</kbd> moverse · <kbd>Enter</kbd> abrir · <kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> secciones · <kbd>/</kbd> buscar</p>
    </div>
  </>;
}
