'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { api } from '@/lib/api';
import { useAuthGuard } from '@/hooks/use-auth-guard';

type DeliveryConfig = {
  allowDelivery: boolean;
  whatsappPhone: string;
};

type DeliveryZone = {
  id: string;
  label: string;
  district: string;
  city?: string | null;
  fee: number | string;
  isActive: boolean;
  sortOrder: number;
};

const defaultConfig: DeliveryConfig = {
  allowDelivery: true,
  whatsappPhone: '',
};

const defaultZone = {
  label: '',
  district: '',
  city: '',
  fee: '0.00',
  sortOrder: '0',
};

function toMoney(value: number | string | null | undefined) {
  return `R$ ${Number(value || 0).toFixed(2)}`;
}

export default function AdminDeliveryPage() {
  useAuthGuard();

  const [restaurantSlug, setRestaurantSlug] = useState('restaurante-demo');
  const [config, setConfig] = useState<DeliveryConfig>(defaultConfig);
  const [zones, setZones] = useState<DeliveryZone[]>([]);
  const [newZone, setNewZone] = useState(defaultZone);
  const [loading, setLoading] = useState(true);
  const [savingConfig, setSavingConfig] = useState(false);
  const [savingZone, setSavingZone] = useState(false);
  const [editingZoneId, setEditingZoneId] = useState('');
  const [deletingZoneId, setDeletingZoneId] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const restaurantRaw = localStorage.getItem('restaurant');
    if (!restaurantRaw) return;
    try {
      const restaurant = JSON.parse(restaurantRaw);
      if (restaurant?.slug) setRestaurantSlug(String(restaurant.slug));
    } catch {}
  }, []);

  async function loadAll() {
    setLoading(true);
    setError('');
    try {
      const [configRes, zonesRes] = await Promise.all([
        api.get('/settings/delivery'),
        api.get('/settings/delivery/zones'),
      ]);
      setConfig({
        allowDelivery: Boolean(configRes.data?.allowDelivery ?? true),
        whatsappPhone: String(configRes.data?.whatsappPhone ?? ''),
      });
      setZones(Array.isArray(zonesRes.data) ? zonesRes.data : []);
    } catch (err: any) {
      const messageText =
        err?.response?.data?.message || err?.message || 'Erro ao carregar configuracoes de delivery.';
      setError(Array.isArray(messageText) ? messageText.join(', ') : String(messageText));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  const deliveryLink = useMemo(() => `/delivery/${restaurantSlug}`, [restaurantSlug]);

  async function saveConfig() {
    setSavingConfig(true);
    setMessage('');
    setError('');
    try {
      await api.patch('/settings/delivery', {
        allowDelivery: config.allowDelivery,
        whatsappPhone: config.whatsappPhone.trim(),
      });
      setMessage('Configuracoes de delivery salvas com sucesso.');
    } catch (err: any) {
      const messageText =
        err?.response?.data?.message || err?.message || 'Erro ao salvar configuracoes de delivery.';
      setError(Array.isArray(messageText) ? messageText.join(', ') : String(messageText));
    } finally {
      setSavingConfig(false);
    }
  }

  async function createZone() {
    if (!newZone.label.trim() || !newZone.district.trim()) {
      setError('Informe nome da regiao e bairro para cadastrar a taxa.');
      return;
    }
    setSavingZone(true);
    setMessage('');
    setError('');
    try {
      await api.post('/settings/delivery/zones', {
        label: newZone.label.trim(),
        district: newZone.district.trim(),
        city: newZone.city.trim() || undefined,
        fee: Number(newZone.fee || 0),
        sortOrder: Number(newZone.sortOrder || 0),
        isActive: true,
      });
      setNewZone(defaultZone);
      setMessage('Taxa de entrega cadastrada com sucesso.');
      await loadAll();
    } catch (err: any) {
      const messageText = err?.response?.data?.message || err?.message || 'Erro ao cadastrar taxa de entrega.';
      setError(Array.isArray(messageText) ? messageText.join(', ') : String(messageText));
    } finally {
      setSavingZone(false);
    }
  }

  async function saveZone(zone: DeliveryZone) {
    setEditingZoneId(zone.id);
    setMessage('');
    setError('');
    try {
      await api.patch(`/settings/delivery/zones/${zone.id}`, {
        label: zone.label.trim(),
        district: zone.district.trim(),
        city: (zone.city || '').trim() || undefined,
        fee: Number(zone.fee || 0),
        sortOrder: Number(zone.sortOrder || 0),
        isActive: zone.isActive,
      });
      setMessage('Taxa de entrega atualizada com sucesso.');
      await loadAll();
    } catch (err: any) {
      const messageText = err?.response?.data?.message || err?.message || 'Erro ao salvar taxa de entrega.';
      setError(Array.isArray(messageText) ? messageText.join(', ') : String(messageText));
    } finally {
      setEditingZoneId('');
    }
  }

  async function deleteZone(zoneId: string) {
    setDeletingZoneId(zoneId);
    setMessage('');
    setError('');
    try {
      await api.delete(`/settings/delivery/zones/${zoneId}`);
      setMessage('Taxa de entrega removida com sucesso.');
      await loadAll();
    } catch (err: any) {
      const messageText = err?.response?.data?.message || err?.message || 'Erro ao excluir taxa de entrega.';
      setError(Array.isArray(messageText) ? messageText.join(', ') : String(messageText));
    } finally {
      setDeletingZoneId('');
    }
  }

  function updateZone(zoneId: string, patch: Partial<DeliveryZone>) {
    setZones((prev) => prev.map((zone) => (zone.id === zoneId ? { ...zone, ...patch } : zone)));
  }

  return (
    <main className="mx-auto max-w-7xl px-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm uppercase tracking-[0.2em] text-emerald-400">Admin</p>
          <h1 className="text-4xl font-black">Delivery</h1>
          <p className="mt-2 text-slate-400">
            Ative o delivery, configure numero de contato e defina taxa por bairro/cidade.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a href={deliveryLink} target="_blank" rel="noreferrer" className="btn-primary">
            Abrir link delivery
          </a>
          <Link href="/admin/comandas" className="btn-secondary">
            Ver comandas
          </Link>
        </div>
      </div>

      {message ? (
        <p className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          {message}
        </p>
      ) : null}
      {error ? (
        <p className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p>
      ) : null}
      {loading ? <p className="mt-4 text-slate-400">Carregando configuracoes...</p> : null}

      <section className="panel mt-6 p-6">
        <h2 className="text-2xl font-bold">Configuracoes gerais do delivery</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="field">
            <span className="field-title">Ativar delivery</span>
            <label className="flex items-center gap-2 rounded-2xl border border-[#f1dfd2] bg-[#fffaf5] px-4 py-3 text-sm text-[#6a4631]">
              <input
                type="checkbox"
                checked={config.allowDelivery}
                onChange={(event) => setConfig((prev) => ({ ...prev, allowDelivery: event.target.checked }))}
              />
              Ativar pedidos delivery no restaurante
            </label>
          </div>
          <label className="field">
            <span className="field-title">WhatsApp do restaurante</span>
            <input
              className="input"
              placeholder="WhatsApp do restaurante (somente numeros)"
              value={config.whatsappPhone}
              onChange={(event) => setConfig((prev) => ({ ...prev, whatsappPhone: event.target.value }))}
            />
          </label>
        </div>
        <p className="mt-3 text-sm text-[#7b5f4d]">
          Link publico do delivery: <span className="font-semibold">{deliveryLink}</span>
        </p>
        <div className="mt-4">
          <button className="btn-primary" onClick={() => void saveConfig()} disabled={savingConfig}>
            {savingConfig ? 'Salvando...' : 'Salvar configuracoes'}
          </button>
        </div>
      </section>

      <section className="panel mt-6 p-6">
        <h2 className="text-2xl font-bold">Taxas por endereco</h2>
        <p className="mt-2 text-sm text-slate-400">
          O cliente informa bairro/cidade no checkout e o sistema aplica automaticamente a taxa configurada.
        </p>

        <div className="mt-4 grid gap-3 rounded-2xl border border-[#f1dfd2] bg-[#fffaf5] p-4 md:grid-cols-6">
          <label className="field md:col-span-2">
            <span className="field-title">Nome da regiao</span>
            <input
              className="input"
              placeholder="Nome da regiao (ex: Centro)"
              value={newZone.label}
              onChange={(event) => setNewZone((prev) => ({ ...prev, label: event.target.value }))}
            />
          </label>
          <label className="field">
            <span className="field-title">Bairro</span>
            <input
              className="input"
              placeholder="Bairro"
              value={newZone.district}
              onChange={(event) => setNewZone((prev) => ({ ...prev, district: event.target.value }))}
            />
          </label>
          <label className="field">
            <span className="field-title">Cidade (opcional)</span>
            <input
              className="input"
              placeholder="Cidade (opcional)"
              value={newZone.city}
              onChange={(event) => setNewZone((prev) => ({ ...prev, city: event.target.value }))}
            />
          </label>
          <label className="field">
            <span className="field-title">Taxa (R$)</span>
            <input
              className="input"
              type="number"
              step="0.01"
              min={0}
              placeholder="Taxa (R$)"
              value={newZone.fee}
              onChange={(event) => setNewZone((prev) => ({ ...prev, fee: event.target.value }))}
            />
          </label>
          <label className="field">
            <span className="field-title">Ordem</span>
            <input
              className="input"
              type="number"
              min={0}
              placeholder="Ordem"
              value={newZone.sortOrder}
              onChange={(event) => setNewZone((prev) => ({ ...prev, sortOrder: event.target.value }))}
            />
          </label>
        </div>
        <div className="mt-3">
          <button className="btn-secondary" onClick={() => void createZone()} disabled={savingZone}>
            {savingZone ? 'Cadastrando...' : 'Cadastrar taxa'}
          </button>
        </div>

        <div className="mt-5 space-y-3">
          {!zones.length ? (
            <p className="rounded-2xl border border-dashed border-[#f1d9c8] bg-[#fffaf5] px-4 py-3 text-sm text-[#8b6b56]">
              Nenhuma taxa cadastrada ainda.
            </p>
          ) : null}

          {zones.map((zone) => (
            <article key={zone.id} className="rounded-2xl border border-[#f1dfd2] bg-white p-4">
              <div className="grid gap-3 md:grid-cols-6">
                <label className="field md:col-span-2">
                  <span className="field-title">Nome da regiao</span>
                  <input
                    className="input"
                    value={zone.label}
                    onChange={(event) => updateZone(zone.id, { label: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span className="field-title">Bairro</span>
                  <input
                    className="input"
                    value={zone.district}
                    onChange={(event) => updateZone(zone.id, { district: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span className="field-title">Cidade</span>
                  <input
                    className="input"
                    value={zone.city || ''}
                    onChange={(event) => updateZone(zone.id, { city: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span className="field-title">Taxa (R$)</span>
                  <input
                    className="input"
                    type="number"
                    step="0.01"
                    min={0}
                    value={Number(zone.fee || 0)}
                    onChange={(event) => updateZone(zone.id, { fee: Number(event.target.value || 0) })}
                  />
                </label>
                <label className="field">
                  <span className="field-title">Ordem</span>
                  <input
                    className="input"
                    type="number"
                    min={0}
                    value={Number(zone.sortOrder || 0)}
                    onChange={(event) => updateZone(zone.id, { sortOrder: Number(event.target.value || 0) })}
                  />
                </label>
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <div className="field">
                  <span className="field-title">Status da regiao</span>
                  <label className="flex items-center gap-2 text-sm text-[#7b5f4d]">
                    <input
                      type="checkbox"
                      checked={zone.isActive}
                      onChange={(event) => updateZone(zone.id, { isActive: event.target.checked })}
                    />
                    Ativa
                  </label>
                </div>
                <div className="flex flex-wrap gap-2">
                  <span className="rounded-full bg-[#fff1e6] px-3 py-1 text-xs font-semibold text-[#a84a24]">
                    Taxa {toMoney(zone.fee)}
                  </span>
                  <button
                    className="btn-secondary"
                    onClick={() => void saveZone(zone)}
                    disabled={editingZoneId === zone.id}
                  >
                    {editingZoneId === zone.id ? 'Salvando...' : 'Salvar'}
                  </button>
                  <button
                    className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700"
                    onClick={() => void deleteZone(zone.id)}
                    disabled={deletingZoneId === zone.id}
                  >
                    {deletingZoneId === zone.id ? 'Excluindo...' : 'Excluir'}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
