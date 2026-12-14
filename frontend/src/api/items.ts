import type { Item, ItemInput } from '../types';
import { api } from './http';

const BASE = '/api/items';

export const itemsApi = {
  getAll: () => api.get<Item[]>(BASE),
  create: (data: ItemInput) => api.post<Item>(BASE, data),
  update: (id: number, data: ItemInput) => api.put<void>(`${BASE}/${id}`, data),
  remove: (id: number) => api.del<void>(`${BASE}/${id}`),
  // A JPEG, PNG or WebP picture, up to 2 MB (see lib/photos.ts, which shrinks it first).
  setPhoto: (id: number, photo: Blob) => {
    const form = new FormData();
    form.append('photo', photo, photo.type === 'image/png' ? 'photo.png' : 'photo.jpg');
    return api.postForm<Item>(`${BASE}/${id}/photo`, form);
  },
  removePhoto: (id: number) => api.del<void>(`${BASE}/${id}/photo`),
};
