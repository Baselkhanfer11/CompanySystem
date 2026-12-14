import { useEffect, useRef, useState } from 'react';
import { useDialog } from '../lib/useDialog';
import { useI18n } from '../i18n/LanguageContext';
import { numberOrNaN } from '../lib/format';
import { shrinkPhoto } from '../lib/photos';
import { UNITS } from '../lib/units';
import type { Item, ItemInput } from '../types';
import { ItemPhoto } from './ItemPhoto';
import { UploadIcon, XIcon } from './icons';

/** What to do with the item's photo when saving: a new picture, take it away, or leave it (null). */
export type PhotoChange = Blob | 'remove' | null;

interface Props {
  open: boolean;
  initial: Item | null; // null = create
  saving: boolean;
  onClose: () => void;
  onSave: (data: ItemInput, photo: PhotoChange) => void;
}

interface FormState {
  name: string;
  code: string;
  quantity: string; // kept as string for the input, parsed on submit
  unit: string;
  price: string;
}

const empty: FormState = { name: '', code: '', quantity: '0', unit: 'pcs', price: '0' };

// Rendered only while open, and fresh each time, so the form always starts
// from the record being edited (or blank).
export function ItemModal(props: Props) {
  if (!props.open) return null;
  return <ItemForm key={props.initial?.id ?? 'new'} {...props} />;
}

function ItemForm({ initial, saving, onClose, onSave }: Props) {
  const dialog = useDialog(onClose);
  const { t } = useI18n();
  const [form, setForm] = useState<FormState>(() =>
    initial
      ? { name: initial.name, code: initial.code, quantity: String(initial.quantity), unit: initial.unit, price: String(initial.price) }
      : empty,
  );
  const [error, setError] = useState('');

  // ---- photo ----
  const fileInput = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<PhotoChange>(null);
  const [preview, setPreview] = useState<string | null>(null); // the newly chosen picture
  const [reading, setReading] = useState(false);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const choosePhoto = async (file: File | undefined) => {
    if (!file) return;
    setReading(true);
    const small = await shrinkPhoto(file);
    setReading(false);
    if (fileInput.current) fileInput.current.value = ''; // the same file can be chosen again
    if (!small) return setError(t('itemModal.photoBad'));
    setError('');
    setPhoto(small);
    setPreview(URL.createObjectURL(small));
  };
  const removePhoto = () => { setPhoto(initial?.photoUrl ? 'remove' : null); setPreview(null); };
  const hasPhoto = preview !== null || (photo !== 'remove' && !!initial?.photoUrl);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));

  const submit = () => {
    if (saving) return;
    if (!form.name.trim()) return setError(t('itemModal.nameRequired'));
    if (!form.code.trim()) return setError(t('itemModal.codeRequired'));
    // A blank box is not a number (Number('') is 0), and the count is whole units.
    const quantity = numberOrNaN(form.quantity);
    const price = numberOrNaN(form.price);
    if (!Number.isInteger(quantity) || quantity < 0) return setError(t('itemModal.qtyInvalid'));
    if (!Number.isFinite(price) || price < 0) return setError(t('itemModal.priceInvalid'));

    onSave({ name: form.name.trim(), code: form.code.trim(), quantity, unit: form.unit, price, quantityWas: initial?.quantity }, photo);
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" ref={dialog} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head with-close">
          <div>
            <h3>{initial ? t('itemModal.editTitle') : t('itemModal.newTitle')}</h3>
            <p>{initial ? t('itemModal.editSub') : t('itemModal.newSub')}</p>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label={t('common.close')}><XIcon /></button>
        </div>

        <div className="modal-body">
          <div className="field">
            <label>{t('itemModal.photo')}</label>
            <div className="photo-pick">
              <div className="item-logo">
                {preview ? <img src={preview} alt={form.name} /> : <ItemPhoto url={photo === 'remove' ? null : initial?.photoUrl} name={form.name} />}
              </div>
              <div>
                <div className="photo-actions">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => fileInput.current?.click()} disabled={saving || reading}>
                    {reading ? <span className="spinner" /> : <UploadIcon />} {hasPhoto ? t('itemModal.changePhoto') : t('itemModal.choosePhoto')}
                  </button>
                  {hasPhoto && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={removePhoto} disabled={saving || reading}>
                      {t('itemModal.removePhoto')}
                    </button>
                  )}
                </div>
                <div className="field-hint">{t('itemModal.photoHint')}</div>
              </div>
              <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => void choosePhoto(e.target.files?.[0])} />
            </div>
          </div>

          <div className="field">
            <label>{t('itemModal.name')} <span className="req">*</span></label>
            <input className="input" autoFocus autoComplete="off" placeholder={t('itemModal.namePlaceholder')} value={form.name} onChange={(e) => set('name', e.target.value)} />
          </div>

          <div className="field-row">
            <div className="field">
              <label>{t('itemModal.code')} <span className="req">*</span></label>
              <input className="input" autoComplete="off" placeholder={t('itemModal.codePlaceholder')} value={form.code} onChange={(e) => set('code', e.target.value)} />
            </div>
            <div className="field">
              <label>{t('itemModal.unit')}</label>
              <select className="select" value={form.unit} onChange={(e) => set('unit', e.target.value)}>
                {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </div>
          </div>

          <div className="field-row">
            <div className="field">
              <label>{t('itemModal.quantity')}</label>
              <input className="input" type="number" min="0" step="1" value={form.quantity} onChange={(e) => set('quantity', e.target.value)} />
            </div>
            <div className="field">
              <label>{t('itemModal.price')}</label>
              <input className="input" type="number" min="0" step="0.0001" value={form.price} onChange={(e) => set('price', e.target.value)} />
            </div>
          </div>

          {error && <div className="form-error" role="alert">{error}</div>}
        </div>

        <div className="modal-foot">
          <button className="btn btn-ghost" onClick={onClose} disabled={saving}>{t('common.cancel')}</button>
          <button className="btn btn-primary" onClick={submit} disabled={saving}>
            {saving && <span className="spinner" />}
            {initial ? t('common.saveChanges') : t('itemModal.create')}
          </button>
        </div>
      </div>
    </div>
  );
}
