import { useCallback } from 'react';
import { useDialog } from '../lib/useDialog';
import { purchasesApi } from '../api/purchases';
import { useMoney } from '../auth/useMoney';
import { useItems } from '../data/ItemsContext';
import { useI18n } from '../i18n/LanguageContext';
import { useCached } from '../lib/cache';
import { formatDay, formatDateTime, formatMoney, formatTimeAgo, formatUnitMoney } from '../lib/format';
import type { PurchaseChange, PurchaseDetail } from '../types';
import { EditIcon, ReceiptIcon, TrashIcon, XIcon } from './icons';
import { ItemPhoto } from './ItemPhoto';

interface Props {
  open: boolean;
  purchaseId: number | null;
  onClose: () => void;
  onEdit?: (detail: PurchaseDetail) => void; // shown only when given (managers)
}

type T = (key: string, vars?: Record<string, string | number>) => string;

// Wraps a value in Unicode "first strong isolate" marks. Without this, in Arabic
// two English values plus the arrow between them merge into one left-to-right
// run, and the arrow ends up pointing at the OLD value.
const iso = (s: string) => `⁨${s}⁩`;

// Turns one recorded change into a readable line, e.g. "Steel Bolt M8: 100 → 80 pcs".
function describeChange(c: PurchaseChange, t: T, arrow: string): string {
  const qty = (n?: number) => `${n ?? 0} ${c.unit ?? ''}`.trim();
  const change = (from: string, to: string) => `${iso(from)} ${arrow} ${iso(to)}`;

  switch (c.kind) {
    case 'LineAdded':
      return t('purchaseHistory.lineAdded', { item: c.item ?? '', qty: qty(c.toQty), price: formatMoney(c.toPrice) });
    case 'LineRemoved':
      return t('purchaseHistory.lineRemoved', { item: c.item ?? '', qty: qty(c.fromQty), price: formatMoney(c.fromPrice) });
    case 'LineChanged': {
      const parts: string[] = [];
      if (c.fromQty !== c.toQty) parts.push(change(qty(c.fromQty), qty(c.toQty)));
      if (c.fromPrice !== c.toPrice) parts.push(t('purchaseHistory.price', { change: change(formatMoney(c.fromPrice), formatMoney(c.toPrice)) }));
      return `${iso(c.item ?? '')}: ${parts.join(' · ')}`;
    }
    default: {
      if (c.field === 'notes') return t('purchaseHistory.notesChanged');
      const show = (v?: string | null) => {
        if (c.field === 'project') return v ?? t('purchase.general');
        if (c.field === 'date' && v) return formatDay(v);
        return v ?? '—';
      };
      const label = t(`purchaseHistory.field.${c.field}`);
      return `${label}: ${change(show(c.from), show(c.to))}`;
    }
  }
}

// Rendered only while open. Shows the last copy at once (if there is one) and
// always re-checks the server, through the shared request cache.
export function PurchaseDetailModal(props: Props) {
  if (!props.open || props.purchaseId == null) return null;
  return <PurchaseDetailView key={props.purchaseId} {...props} purchaseId={props.purchaseId} />;
}

function PurchaseDetailView({ purchaseId, onClose, onEdit }: Props & { purchaseId: number }) {
  const dialog = useDialog(onClose);
  const { t, dir } = useI18n();
  const { prices } = useMoney(); // employees see no prices
  // Each line's photo, from the shared items list (already loaded for the Store and the forms).
  const { items } = useItems();
  const photoOf = new Map(items.map((i) => [i.id, i.photoUrl]));
  const fetchDetail = useCallback(() => purchasesApi.getById(purchaseId), [purchaseId]);
  const { data: detail, loading, error } = useCached(`purchase:${purchaseId}`, fetchDetail, 0);

  // Arrows point the way the text reads: → in English, ← in Arabic.
  const arrow = dir === 'rtl' ? '←' : '→';

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal-wide" ref={dialog} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head with-close">
          <div>
            <h3>{t('purchaseDetail.title')}</h3>
            <p>{detail ? detail.supplierName : t('purchaseDetail.sub')}</p>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label={t('common.close')}><XIcon /></button>
        </div>

        <div className="modal-body">
          {loading && <div className="notif-empty">{t('common.loading')}</div>}
          {!loading && error && <div className="form-error" role="alert">{error}</div>}

          {!loading && !error && detail && (
            <>
              {/* Header facts */}
              <div className="detail-grid">
                <div><span className="k">{t('purchaseDetail.supplier')}</span><span className="v">{detail.supplierName}</span></div>
                <div><span className="k">{t('purchaseDetail.project')}</span><span className="v">{detail.projectName ?? t('purchase.general')}</span></div>
                <div><span className="k">{t('purchaseDetail.date')}</span><span className="v">{formatDay(detail.date)}</span></div>
                <div><span className="k">{t('purchaseDetail.invoiceNumber')}</span><span className="v">{detail.invoiceNumber ?? '—'}</span></div>
                <div><span className="k">{t('purchaseDetail.recordedBy')}</span><span className="v">{detail.createdByName}</span></div>
                {detail.lastEditedAt && !detail.deletedAt && (
                  <div>
                    <span className="k">{t('purchaseDetail.lastEdited')}</span>
                    <span className="v" title={formatDateTime(detail.lastEditedAt)}>
                      {detail.lastEditedByName} · {formatTimeAgo(detail.lastEditedAt, t)}
                    </span>
                  </div>
                )}
                {detail.deletedAt && (
                  <div>
                    <span className="k">{t('purchaseDetail.deleted')}</span>
                    <span className="v" style={{ color: 'var(--rose)' }} title={formatDateTime(detail.deletedAt)}>
                      {detail.deletedByName} · {formatTimeAgo(detail.deletedAt, t)}
                    </span>
                  </div>
                )}
              </div>

              {detail.notes && <div className="tl-note" style={{ marginTop: 4 }}>“{detail.notes}”</div>}

              {/* Lines */}
              <div className="table-wrap" style={{ marginTop: 16 }}>
                <table className="data">
                  <thead>
                    <tr>
                      <th>{t('purchaseDetail.item')}</th>
                      <th className="num">{t('purchaseDetail.qty')}</th>
                      {prices && <th className="num">{t('purchaseDetail.unitPrice')}</th>}
                      {prices && <th className="num">{t('purchaseDetail.lineTotal')}</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {detail.items.map((li) => (
                      <tr key={li.id}>
                        <td>
                          <div className="line-with-thumb">
                            <ItemPhoto url={photoOf.get(li.itemId)} name={li.itemName} size={36} />
                            <div>
                              <div className="name">{li.itemName}</div>
                              <div className="email">{li.itemCode}</div>
                            </div>
                          </div>
                        </td>
                        <td className="num">{li.quantity} {li.unit}</td>
                        {prices && <td className="num">{formatUnitMoney(li.unitPrice)}</td>}
                        {prices && <td className="num" style={{ fontWeight: 600 }}>{formatMoney(li.lineTotal)}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {prices && (
                <div className="grand-total" style={{ marginTop: 16, justifyContent: 'flex-end' }}>
                  <span>{t('purchaseDetail.total')}</span>
                  <strong>{formatMoney(detail.total)}</strong>
                </div>
              )}

              {/* History — who recorded it, then every edit (oldest first) */}
              <section>
                <h4 className="cost-section-title">{t('purchaseDetail.history')}</h4>
                <div className="timeline">
                  <div className="tl-item">
                    <span className="tl-dot neutral"><ReceiptIcon /></span>
                    <div className="tl-body">
                      <div className="tl-head">
                        <span className="tl-action">{t('purchaseHistory.recorded')}</span>
                        <span className="tl-time" title={formatDateTime(detail.createdAt)}>{formatTimeAgo(detail.createdAt, t)}</span>
                      </div>
                      <div className="tl-actor">{t('docTimeline.by', { name: detail.createdByName })}</div>
                    </div>
                  </div>

                  {detail.history.map((e) => (
                    <div key={e.id} className="tl-item">
                      <span className={`tl-dot ${e.action === 'Deleted' ? 'danger' : 'warn'}`}>
                        {e.action === 'Deleted' ? <TrashIcon /> : <EditIcon />}
                      </span>
                      <div className="tl-body">
                        <div className="tl-head">
                          <span className="tl-action">{t(e.action === 'Deleted' ? 'purchaseHistory.deleted' : 'purchaseHistory.edited')}</span>
                          <span className="tl-time" title={formatDateTime(e.createdAt)}>{formatTimeAgo(e.createdAt, t)}</span>
                        </div>
                        <div className="tl-actor">{t('docTimeline.by', { name: e.actorName })}</div>
                        <ul className="change-list">
                          {e.changes.map((c, i) => <li key={i}>{describeChange(c, t, arrow)}</li>)}
                        </ul>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </>
          )}

          {!loading && !error && !detail && (
            <div className="empty-state"><div className="empty-illus"><ReceiptIcon /></div></div>
          )}
        </div>

        <div className="modal-foot">
          <button className="btn btn-ghost" onClick={onClose}>{t('common.close')}</button>
          {onEdit && detail && !detail.deletedAt && (
            <button className="btn btn-primary" onClick={() => onEdit(detail)}>
              <EditIcon /> {t('purchase.edit')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
