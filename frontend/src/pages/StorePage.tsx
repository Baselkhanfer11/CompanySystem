import { useEffect, useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { itemsApi } from '../api/items';
import { useAuth } from '../auth/AuthContext';
import { canProcure } from '../auth/roles';
import { useMoney } from '../auth/useMoney';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ExportButton } from '../components/ExportButton';
import { AlertIcon, BoxesIcon, EditIcon, MapPinIcon, PlusIcon, TrashIcon, TrendingIcon } from '../components/icons';
import { ItemLocationsModal } from '../components/ItemLocationsModal';
import { ItemModal, type PhotoChange } from '../components/ItemModal';
import { ItemPhoto } from '../components/ItemPhoto';
import { PriceHistoryModal } from '../components/PriceHistoryModal';
import { LoadError } from '../components/States';
import { useToast } from '../components/toast';
import { useItems } from '../data/ItemsContext';
import { itemsChanged, NONE, useSiteStock } from '../data/queries';
import { useI18n } from '../i18n/LanguageContext';
import { LOW_STOCK, isOutOfStock } from '../lib/stock';
import { formatPrice } from '../lib/units';
import { sheet } from '../lib/xlsx';
import type { LayoutContext } from '../layouts/AppLayout';
import type { Item, ItemInput, SiteStock } from '../types';

export function StorePage() {
  const { search } = useOutletContext<LayoutContext>();
  const toast = useToast();
  const { t } = useI18n();
  const { user } = useAuth();
  const manage = canProcure(user?.role); // managers + the Procurement Officer
  const { prices } = useMoney(); // employees see no prices

  // Items come from the shared cache (also feeds the notifications bell).
  const { items, shortages, loading, error: loadError, refresh, revalidate } = useItems();
  const shortByItem = useMemo(() => new Map(shortages.filter((s) => s.toBuy > 0).map((s) => [s.itemId, s])), [shortages]);

  // Show the cached items instantly; re-check the server if the copy is getting
  // old (e.g. another user changed stock) — without a loading flash.
  useEffect(() => { revalidate(); }, [revalidate]);

  // What's out on project sites (the card's quantity is what's in the warehouse).
  const siteStock: SiteStock[] = useSiteStock().data ?? NONE;
  const sitesByItem = useMemo(() => {
    const map = new Map<number, SiteStock[]>();
    for (const s of siteStock) map.set(s.itemId, [...(map.get(s.itemId) ?? []), s]);
    return map;
  }, [siteStock]);
  const [locating, setLocating] = useState<Item | null>(null);
  const [pricing, setPricing] = useState<Item | null>(null); // price history

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Item | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<Item | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter((i) => [i.name, i.code, i.unit].some((v) => v.toLowerCase().includes(q)));
  }, [items, search]);

  const onSitesOf = (i: Item) => (sitesByItem.get(i.id) ?? []).reduce((sum, s) => sum + s.quantity, 0);

  // The Excel file: the same items as the cards, one row each.
  const exportSheets = () => [sheet<Item>(t('store.title'), [
    { header: t('itemModal.name'), value: (i) => i.name },
    { header: t('itemModal.code'), value: (i) => i.code },
    { header: t('itemModal.unit'), value: (i) => i.unit },
    { header: t('toBuy.colWarehouse'), type: 'number', value: (i) => i.quantity },
    { header: t('xl.onSites'), type: 'number', value: onSitesOf },
    ...(prices ? [
      { header: t('toBuy.colPrice'), type: 'money' as const, value: (i: Item) => i.price },
      { header: t('xl.value'), type: 'money' as const, value: (i: Item) => i.quantity * (i.price ?? 0) },
    ] : []),
    { header: t('xl.status'), value: (i) => (isOutOfStock(i.quantity) ? t('store.out') : i.quantity <= LOW_STOCK ? t('xl.lowStock') : t('xl.inStock')) },
    { header: t('xl.short'), type: 'number', value: (i) => shortByItem.get(i.id)?.toBuy },
  ], filtered)];

  const openCreate = () => { setEditing(null); setModalOpen(true); };
  const openEdit = (i: Item) => { setEditing(i); setModalOpen(true); };

  const handleSave = async (data: ItemInput, photo: PhotoChange) => {
    setSaving(true);
    let id = editing?.id;
    try {
      if (editing) await itemsApi.update(editing.id, data);
      else id = (await itemsApi.create(data)).id;
    } catch (e) {
      toast('error', (e as Error).message);
      itemsChanged(); // e.g. the stock moved meanwhile: reopening shows the new count
      setSaving(false);
      return;
    }
    // The item is saved; the photo follows. If only the photo fails, say so — the rest stays saved.
    try {
      if (photo instanceof Blob) await itemsApi.setPhoto(id!, photo);
      else if (photo === 'remove') await itemsApi.removePhoto(id!);
      toast('success', editing ? t('store.updated') : t('store.added'));
    } catch (e) { toast('error', t('store.photoFailed', { reason: (e as Error).message })); }
    setModalOpen(false);
    itemsChanged();
    setSaving(false);
  };

  const handleDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await itemsApi.remove(deleting.id);
      toast('success', t('store.removed'));
      setDeleting(null);
      itemsChanged();
    } catch (e) { toast('error', (e as Error).message); }
    finally { setDeleteBusy(false); }
  };

  return (
    <div>
      <div className="page-header with-actions">
        <div>
          <h1>{t('store.title')}</h1>
          <p>{t('store.sub')}</p>
        </div>
        <div className="page-actions">
          <ExportButton fileName="store" sheets={exportSheets} disabled={loading || filtered.length === 0} />
          {manage && <button className="btn btn-primary" onClick={openCreate}><PlusIcon /> {t('store.add')}</button>}
        </div>
      </div>

      {loading && (
        <div className="item-grid">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="item-card">
              <div className="skeleton" style={{ height: 120, borderRadius: 'var(--radius-md)' }} />
              <div className="skeleton" style={{ height: 14, width: '70%', marginTop: 12 }} />
              <div className="skeleton" style={{ height: 12, width: '40%', marginTop: 8 }} />
            </div>
          ))}
        </div>
      )}

      {!loading && loadError && (
        <div className="panel"><LoadError icon={<BoxesIcon />} title={t('store.couldntLoad')} error={loadError} onRetry={refresh} /></div>
      )}

      {!loading && !loadError && filtered.length === 0 && (
        <div className="panel"><div className="empty-state">
          <div className="empty-illus"><BoxesIcon /></div>
          <h4>{search ? t('common.noMatches') : t('store.noneTitle')}</h4>
          <p>{search ? t('common.differentSearch') : t('store.addFirst')}</p>
          {!search && manage && <button className="btn btn-primary" onClick={openCreate}><PlusIcon /> {t('store.add')}</button>}
        </div></div>
      )}

      {!loading && !loadError && filtered.length > 0 && (
        <div className="item-grid">
          {filtered.map((i) => {
            const out = isOutOfStock(i.quantity);
            const low = !out && i.quantity <= LOW_STOCK;
            const short = shortByItem.get(i.id);
            const onSites = onSitesOf(i);
            return (
              <div key={i.id} className="item-card rise">
                <div className="item-logo">
                  <ItemPhoto url={i.photoUrl} name={i.name} />
                  {manage && (
                    <div className="item-actions">
                      <button className="act-btn" onClick={() => openEdit(i)} aria-label={t('common.edit')} data-tip={t('common.edit')}><EditIcon /></button>
                      <button className="act-btn danger" onClick={() => setDeleting(i)} aria-label={t('common.delete')} data-tip={t('common.delete')}><TrashIcon /></button>
                    </div>
                  )}
                </div>
                <div className="item-name" title={i.name}>{i.name}</div>
                <div className="item-code">{i.code}</div>
                <div className="item-meta">
                  <span className={`qty-badge ${out ? 'out' : low ? 'low' : ''}`}>
                    {out ? t('store.out') : `${i.quantity} ${i.unit}${low ? ' · ' + t('store.low') : ''}`}
                  </span>
                  {prices && (
                    <button type="button" className="item-price" onClick={() => setPricing(i)} title={t('prices.open')} aria-label={`${formatPrice(i.price)} · ${t('prices.open')}`}>
                      <TrendingIcon /> {formatPrice(i.price)}
                    </button>
                  )}
                </div>
                {short && (
                  <Link to="/to-buy" className="item-short">
                    <AlertIcon /> {t('store.short', { n: `${short.toBuy} ${i.unit}` })}
                  </Link>
                )}
                {onSites > 0 && (
                  <button type="button" className="item-sites" onClick={() => setLocating(i)} title={t('stock.where')}>
                    <MapPinIcon /> {t('stock.onSitesQty', { n: `${onSites} ${i.unit}` })}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <PriceHistoryModal item={pricing} onClose={() => setPricing(null)} />

      <ItemLocationsModal item={locating} sites={locating ? sitesByItem.get(locating.id) ?? [] : []} onClose={() => setLocating(null)} />

      <ItemModal open={modalOpen} initial={editing} saving={saving} onClose={() => setModalOpen(false)} onSave={handleSave} />

      <ConfirmDialog
        open={!!deleting}
        title={t('store.deleteQ')}
        message={t('store.deleteMsg', { name: deleting?.name ?? '' })}
        busy={deleteBusy}
        onCancel={() => setDeleting(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
