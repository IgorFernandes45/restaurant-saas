'use client';

import { use, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, fetchPublicMenu, type PublicMenuProduct, type PublicMenuResponse } from '@/lib/api';

type CartState = Record<string, number>;
type CartNotesState = Record<string, string>;
type CategoryCustomizations = {
  meatPoints: string[];
  sauces: string[];
  ingredientAddons: Array<{ name: string; price: number }>;
  flavorOptions: Array<{ name: string; price: number }>;
  volumeOptions: Array<{ name: string; price: number }>;
  sizeOptions: Array<{ name: string; price: number }>;
  drinkOptions: {
    allowIce: boolean;
    allowLemon: boolean;
    allowSugar: boolean;
  };
};
type MenuProductWithCategory = PublicMenuProduct & {
  categoryName: string;
  categoryId: string;
  categoryCustomizations: CategoryCustomizations;
};
type MenuCategoryGroup = {
  id: string;
  name: string;
  products: MenuProductWithCategory[];
};

type CommandItem = {
  id: string;
  productName: string;
  quantity: number;
  total: number | string;
  status: string;
  notes?: string | null;
};

type OpenCommand = {
  id: string;
  commandNumber: number | null;
  status: string;
  source: string;
  createdByUserName?: string | null;
  customerName?: string | null;
  subtotal: number | string;
  serviceFeeApplied: boolean;
  serviceFeePercent: number | string;
  serviceFeeAmount: number | string;
  couvertAmount: number | string;
  billRequestedAt?: string | null;
  billRequestedBySource?: string | null;
  billRequestedByName?: string | null;
  total: number | string;
  items: CommandItem[];
};

const DEFAULT_CUSTOMER_QR_SESSION_TIMEOUT_MINUTES = 30;
const MIN_CUSTOMER_QR_SESSION_TIMEOUT_MINUTES = 1;
const MAX_CUSTOMER_QR_SESSION_TIMEOUT_MINUTES = 240;

function money(value: number | string | null | undefined) {
  return `R$ ${Number(value || 0).toFixed(2)}`;
}

function normalizeQrSessionTimeoutMinutes(value: unknown) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return DEFAULT_CUSTOMER_QR_SESSION_TIMEOUT_MINUTES;
  }
  return Math.min(
    MAX_CUSTOMER_QR_SESSION_TIMEOUT_MINUTES,
    Math.max(MIN_CUSTOMER_QR_SESSION_TIMEOUT_MINUTES, Math.round(numeric)),
  );
}

function resolveCustomerQrSessionTimeoutMinutes(settings: unknown) {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    return DEFAULT_CUSTOMER_QR_SESSION_TIMEOUT_MINUTES;
  }
  const payload = settings as Record<string, unknown>;
  if (payload.customerQrSessionTimeoutMinutes != null) {
    return normalizeQrSessionTimeoutMinutes(payload.customerQrSessionTimeoutMinutes);
  }
  const theme =
    payload.themeJson && typeof payload.themeJson === 'object' && !Array.isArray(payload.themeJson)
      ? (payload.themeJson as Record<string, unknown>)
      : null;
  if (theme?.customerQrSessionTimeoutMinutes != null) {
    return normalizeQrSessionTimeoutMinutes(theme.customerQrSessionTimeoutMinutes);
  }
  return DEFAULT_CUSTOMER_QR_SESSION_TIMEOUT_MINUTES;
}

export default function MenuPage({
  params,
}: {
  params: Promise<{ slug: string; tableNumber: string }>;
}) {
  const { slug, tableNumber } = use(params);
  const searchParams = useSearchParams();

  const [menu, setMenu] = useState<PublicMenuResponse | null>(null);
  const [cart, setCart] = useState<CartState>({});
  const [cartNotes, setCartNotes] = useState<CartNotesState>({});
  const [selectedMeatPoint, setSelectedMeatPoint] = useState<Record<string, string>>({});
  const [selectedSauces, setSelectedSauces] = useState<Record<string, string[]>>({});
  const [selectedIngredientAddons, setSelectedIngredientAddons] = useState<Record<string, Record<string, number>>>({});
  const [selectedFlavorOption, setSelectedFlavorOption] = useState<Record<string, string>>({});
  const [selectedVolumeOption, setSelectedVolumeOption] = useState<Record<string, string>>({});
  const [selectedSizeOption, setSelectedSizeOption] = useState<Record<string, string>>({});
  const [selectedIceChoice, setSelectedIceChoice] = useState<Record<string, 'COM' | 'SEM' | ''>>({});
  const [selectedLemonChoice, setSelectedLemonChoice] = useState<Record<string, 'COM' | 'SEM' | ''>>({});
  const [selectedSugarChoice, setSelectedSugarChoice] = useState<Record<string, 'COM' | 'SEM' | ''>>({});
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [loading, setLoading] = useState(true);
  const [menuError, setMenuError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [openCommand, setOpenCommand] = useState<OpenCommand | null>(null);
  const [loadingCommand, setLoadingCommand] = useState(false);
  const [commandError, setCommandError] = useState('');
  const [removingItemId, setRemovingItemId] = useState('');
  const [updatingItemId, setUpdatingItemId] = useState('');
  const [requestingBill, setRequestingBill] = useState(false);
  const [restaurantRole, setRestaurantRole] = useState('');
  const [showMobileCart, setShowMobileCart] = useState(false);
  const [activeCategoryId, setActiveCategoryId] = useState('');
  const [highlightedProductId, setHighlightedProductId] = useState('');
  const [qrSessionStartedAt, setQrSessionStartedAt] = useState<number | null>(null);
  const [qrSessionNowMs, setQrSessionNowMs] = useState(Date.now());
  const [qrSessionExpired, setQrSessionExpired] = useState(false);

  const sourceRaw = searchParams.get('source')?.toLowerCase();
  const source = sourceRaw === 'waiter' ? 'WAITER' : sourceRaw === 'admin' ? 'ADMIN' : 'CUSTOMER_QR';
  const isWaiterFastMode = source === 'WAITER';
  const tableToken = searchParams.get('tableToken')?.trim() || '';
  const waiterNameQuery = searchParams.get('waiterName')?.trim() || '';
  const waiterIdQuery = searchParams.get('waiterId')?.trim() || '';
  const [resolvedWaiterName, setResolvedWaiterName] = useState(waiterNameQuery);
  const [resolvedWaiterId, setResolvedWaiterId] = useState(waiterIdQuery);
  const parsedTableNumber = Number(tableNumber);
  const canEditCommandItems =
    source !== 'CUSTOMER_QR' && (restaurantRole === 'ADMIN' || restaurantRole === 'WAITER');
  const isAuthenticatedWaiter = source === 'WAITER' && restaurantRole === 'WAITER';

  useEffect(() => {
    const userRaw = localStorage.getItem('user');
    if (!userRaw) return;
    try {
      const user = JSON.parse(userRaw);
      setRestaurantRole(String(user?.role || ''));
    } catch {}
  }, []);

  useEffect(() => {
    setResolvedWaiterName(waiterNameQuery);
    setResolvedWaiterId(waiterIdQuery);

    const userRaw = localStorage.getItem('user');
    if (!userRaw) return;

    try {
      const user = JSON.parse(userRaw);
      const fallbackWaiterId = user?.id || user?.sub || '';
      if (!waiterNameQuery && user?.name) setResolvedWaiterName(String(user.name));
      if (!waiterIdQuery && fallbackWaiterId) setResolvedWaiterId(String(fallbackWaiterId));
    } catch {}
  }, [waiterIdQuery, waiterNameQuery]);

  const customerQrSessionTimeoutMinutes = useMemo(
    () => resolveCustomerQrSessionTimeoutMinutes(menu?.settings),
    [menu?.settings],
  );
  const customerQrSessionTimeoutMs = customerQrSessionTimeoutMinutes * 60 * 1000;
  const qrSessionSecondsLeft =
    source === 'CUSTOMER_QR' && qrSessionStartedAt && !qrSessionExpired
      ? Math.max(
          0,
          Math.floor((qrSessionStartedAt + customerQrSessionTimeoutMs - qrSessionNowMs) / 1000),
        )
      : 0;

  useEffect(() => {
    if (source !== 'CUSTOMER_QR' || !menu) {
      setQrSessionStartedAt(null);
      setQrSessionExpired(false);
      return;
    }

    setQrSessionStartedAt(Date.now());
    setQrSessionNowMs(Date.now());
    setQrSessionExpired(false);
    setSubmitError('');
    setCommandError('');
  }, [source, slug, tableNumber, tableToken, menu?.id]);

  useEffect(() => {
    if (source !== 'CUSTOMER_QR' || !qrSessionStartedAt || qrSessionExpired) return;
    const interval = window.setInterval(() => {
      setQrSessionNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [source, qrSessionExpired, qrSessionStartedAt]);

  useEffect(() => {
    if (source !== 'CUSTOMER_QR' || !qrSessionStartedAt || qrSessionExpired) return;
    if (qrSessionNowMs - qrSessionStartedAt < customerQrSessionTimeoutMs) return;

    setQrSessionExpired(true);
    setShowMobileCart(false);
    setCart({});
    setCartNotes({});
    setSelectedMeatPoint({});
    setSelectedSauces({});
    setSelectedIngredientAddons({});
    setSelectedFlavorOption({});
    setSelectedVolumeOption({});
    setSelectedSizeOption({});
    setSelectedIceChoice({});
    setSelectedLemonChoice({});
    setSelectedSugarChoice({});
    setSubmitError('Sessao QR expirada. Leia o QR Code da mesa novamente para continuar.');
    setCommandError('Sessao QR expirada. Leia o QR Code da mesa novamente para continuar.');
  }, [
    source,
    qrSessionStartedAt,
    qrSessionExpired,
    qrSessionNowMs,
    customerQrSessionTimeoutMs,
  ]);

  useEffect(() => {
    setLoading(true);
    setMenuError('');
    fetchPublicMenu(slug, { mode: isWaiterFastMode ? 'waiter' : 'default' })
      .then((data) => {
        setMenu(data);
        if (!data) {
          setMenuError(
            `Cardapio nao encontrado para o restaurante "${slug}". Verifique se o slug esta correto.`,
          );
        }
      })
      .catch((err: any) => {
        const message = err?.response?.data?.message || err?.message || 'Erro ao carregar cardapio.';
        setMenuError(Array.isArray(message) ? message.join(', ') : String(message));
        setMenu(null);
      })
      .finally(() => setLoading(false));
  }, [slug, isWaiterFastMode]);

  useEffect(() => {
    setCartNotes((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const productId of Object.keys(prev)) {
        if (!cart[productId]) {
          delete next[productId];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setSelectedMeatPoint((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const productId of Object.keys(prev)) {
        if (!cart[productId]) {
          delete next[productId];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setSelectedSauces((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const productId of Object.keys(prev)) {
        if (!cart[productId]) {
          delete next[productId];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setSelectedIngredientAddons((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const productId of Object.keys(prev)) {
        if (!cart[productId]) {
          delete next[productId];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setSelectedFlavorOption((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const productId of Object.keys(prev)) {
        if (!cart[productId]) {
          delete next[productId];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setSelectedVolumeOption((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const productId of Object.keys(prev)) {
        if (!cart[productId]) {
          delete next[productId];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setSelectedSizeOption((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const productId of Object.keys(prev)) {
        if (!cart[productId]) {
          delete next[productId];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setSelectedIceChoice((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const productId of Object.keys(prev)) {
        if (!cart[productId]) {
          delete next[productId];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setSelectedLemonChoice((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const productId of Object.keys(prev)) {
        if (!cart[productId]) {
          delete next[productId];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
    setSelectedSugarChoice((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const productId of Object.keys(prev)) {
        if (!cart[productId]) {
          delete next[productId];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [cart]);

  async function loadOpenCommand() {
    if (!Number.isFinite(parsedTableNumber)) {
      setOpenCommand(null);
      return;
    }

    setLoadingCommand(true);
    setCommandError('');
    try {
      const usePublicCommandRoute = source === 'CUSTOMER_QR' || (source === 'WAITER' && !isAuthenticatedWaiter);
      const { data } =
        usePublicCommandRoute
          ? await api.get(`/public/restaurants/${slug}/commands/by-table/${parsedTableNumber}`, {
              params: tableToken ? { tableToken } : undefined,
            })
          : await api.get(`/commands/open/by-table/${parsedTableNumber}`);
      setOpenCommand(data || null);
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao carregar comanda da mesa.';
      setCommandError(Array.isArray(message) ? message.join(', ') : String(message));
      setOpenCommand(null);
    } finally {
      setLoadingCommand(false);
    }
  }

  useEffect(() => {
    void loadOpenCommand();
  }, [source, isAuthenticatedWaiter, parsedTableNumber, slug, tableToken]);

  const categoryGroups = useMemo<MenuCategoryGroup[]>(() => {
    if (!menu) return [];
    return menu.categories.map((category) => ({
      id: category.id,
      name: category.name,
      products: category.products.map((product) => ({
        ...product,
        categoryName: category.name,
        categoryId: category.id,
        categoryCustomizations: {
          meatPoints: category.customizations?.meatPoints ?? [],
          sauces: category.customizations?.sauces ?? [],
          ingredientAddons: (category.customizations?.ingredientAddons ?? []).map((addon) => ({
            name: addon.name,
            price: Number(addon.price),
          })),
          flavorOptions: (category.customizations?.flavorOptions ?? []).map((option) => ({
            name: option.name,
            price: Number(option.price),
          })),
          volumeOptions: (category.customizations?.volumeOptions ?? []).map((option) => ({
            name: option.name,
            price: Number(option.price),
          })),
          sizeOptions: (category.customizations?.sizeOptions ?? []).map((option) => ({
            name: option.name,
            price: Number(option.price),
          })),
          drinkOptions: {
            allowIce: Boolean(category.customizations?.drinkOptions?.allowIce),
            allowLemon: Boolean(category.customizations?.drinkOptions?.allowLemon),
            allowSugar: Boolean(category.customizations?.drinkOptions?.allowSugar),
          },
        },
      })),
    }));
  }, [menu]);

  const allProducts = useMemo<MenuProductWithCategory[]>(
    () => categoryGroups.flatMap((category) => category.products),
    [categoryGroups],
  );

  const filteredCategoryGroups = useMemo<MenuCategoryGroup[]>(() => {
    const normalized = deferredSearch.trim().toLowerCase();
    if (!normalized) {
      return categoryGroups.filter((category) => category.products.length > 0);
    }

    return categoryGroups
      .map((category) => ({
        ...category,
        products: category.products.filter((product) => {
          return (
            product.name.toLowerCase().includes(normalized) ||
            category.name.toLowerCase().includes(normalized) ||
            (product.description || '').toLowerCase().includes(normalized)
          );
        }),
      }))
      .filter((category) => category.products.length > 0);
  }, [categoryGroups, deferredSearch]);

  const quickSearchResults = useMemo<MenuProductWithCategory[]>(() => {
    if (!isWaiterFastMode) return [];
    const normalized = deferredSearch.trim().toLowerCase();
    if (!normalized) return [];

    return allProducts
      .filter((product) => {
        return (
          product.name.toLowerCase().includes(normalized) ||
          product.categoryName.toLowerCase().includes(normalized) ||
          (product.description || '').toLowerCase().includes(normalized)
        );
      })
      .slice(0, 8);
  }, [allProducts, isWaiterFastMode, deferredSearch]);

  useEffect(() => {
    if (!filteredCategoryGroups.length) {
      setActiveCategoryId('');
      return;
    }
    setActiveCategoryId((prev) =>
      filteredCategoryGroups.some((category) => category.id === prev) ? prev : filteredCategoryGroups[0].id,
    );
  }, [filteredCategoryGroups]);

  useEffect(() => {
    if (!filteredCategoryGroups.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (!visible) return;
        const next = (visible.target as HTMLElement).dataset.categoryId || '';
        if (next) setActiveCategoryId(next);
      },
      {
        rootMargin: '-190px 0px -52% 0px',
        threshold: [0.15, 0.4, 0.7],
      },
    );

    filteredCategoryGroups.forEach((category) => {
      const section = document.getElementById(`cat-${category.id}`);
      if (section) observer.observe(section);
    });
    return () => observer.disconnect();
  }, [filteredCategoryGroups]);

  const cartItems = allProducts.filter((product) => cart[product.id]);
  const cartUnits = cartItems.reduce((sum, item) => sum + (cart[item.id] || 0), 0);
  const cartSubtotal = cartItems.reduce((acc, item) => acc + getProductLineTotal(item), 0);
  const activeCommandSubtotal = openCommand ? Number(openCommand.subtotal || 0) : cartSubtotal;
  const activeCommandTotal = openCommand ? Number(openCommand.total || 0) : Number(activeCommandSubtotal.toFixed(2));

  useEffect(() => {
    if (cartUnits === 0) setShowMobileCart(false);
  }, [cartUnits]);

  useEffect(() => {
    if (!highlightedProductId) return;
    const timeout = setTimeout(() => setHighlightedProductId(''), 1100);
    return () => clearTimeout(timeout);
  }, [highlightedProductId]);

  function increment(id: string) {
    setCart((prev) => ({ ...prev, [id]: (prev[id] || 0) + 1 }));
  }

  function decrement(id: string) {
    setCart((prev) => {
      const current = prev[id] || 0;
      if (current <= 1) {
        const clone = { ...prev };
        delete clone[id];
        return clone;
      }
      return { ...prev, [id]: current - 1 };
    });
  }

  function goToCategory(categoryId: string) {
    setActiveCategoryId(categoryId);
    const section = document.getElementById(`cat-${categoryId}`);
    if (!section) return;
    const top = section.getBoundingClientRect().top + window.scrollY - (isWaiterFastMode ? 168 : 190);
    window.scrollTo({ top, behavior: 'smooth' });
  }

  function goToProduct(productId: string, categoryId: string) {
    setActiveCategoryId(categoryId);
    const productCard = document.getElementById(`prod-${productId}`);
    if (!productCard) {
      goToCategory(categoryId);
      return;
    }
    const top = productCard.getBoundingClientRect().top + window.scrollY - (isWaiterFastMode ? 154 : 178);
    window.scrollTo({ top, behavior: 'smooth' });
    setHighlightedProductId(productId);
  }

  function getIngredientAddonUnitTotal(product: MenuProductWithCategory) {
    const selected = selectedIngredientAddons[product.id] || {};
    return product.categoryCustomizations.ingredientAddons.reduce((sum, addon) => {
      const qty = selected[addon.name] || 0;
      return sum + Number(addon.price) * qty;
    }, 0);
  }

  function getSelectedPricedOption(
    options: Array<{ name: string; price: number }>,
    selectedName: string | undefined,
  ) {
    if (!selectedName) return null;
    return options.find((option) => option.name === selectedName) ?? null;
  }

  function getConfiguredOptionUnitTotal(product: MenuProductWithCategory) {
    const selectedFlavor = getSelectedPricedOption(
      product.categoryCustomizations.flavorOptions,
      selectedFlavorOption[product.id],
    );
    const selectedVolume = getSelectedPricedOption(
      product.categoryCustomizations.volumeOptions,
      selectedVolumeOption[product.id],
    );
    const selectedSize = getSelectedPricedOption(
      product.categoryCustomizations.sizeOptions,
      selectedSizeOption[product.id],
    );

    return Number(selectedFlavor?.price || 0) + Number(selectedVolume?.price || 0) + Number(selectedSize?.price || 0);
  }

  function getProductLineTotal(product: MenuProductWithCategory) {
    const qty = cart[product.id] || 0;
    const base = Number(product.price) * qty;
    const addon = getIngredientAddonUnitTotal(product) * qty;
    const configured = getConfiguredOptionUnitTotal(product) * qty;
    return base + addon + configured;
  }

  function changeIngredientAddonQty(productId: string, addonName: string, delta: number) {
    setSelectedIngredientAddons((prev) => {
      const perProduct = { ...(prev[productId] || {}) };
      const current = perProduct[addonName] || 0;
      const nextQty = Math.max(0, current + delta);
      if (nextQty === 0) {
        delete perProduct[addonName];
      } else {
        perProduct[addonName] = nextQty;
      }
      return { ...prev, [productId]: perProduct };
    });
  }

  function toggleSauce(productId: string, sauce: string) {
    setSelectedSauces((prev) => {
      const current = prev[productId] || [];
      const exists = current.includes(sauce);
      const next = exists ? current.filter((item) => item !== sauce) : [...current, sauce];
      return { ...prev, [productId]: next };
    });
  }

  async function requestBill() {
    if (source === 'CUSTOMER_QR' && qrSessionExpired) {
      const message = 'Sessao QR expirada. Leia o QR Code da mesa novamente para pedir a conta.';
      setCommandError(message);
      setSubmitError(message);
      return;
    }

    setRequestingBill(true);
    setCommandError('');
    setSubmitError('');
    setSubmitSuccess('');
    try {
      if (source === 'CUSTOMER_QR') {
        await api.post(
          `/public/restaurants/${slug}/commands/${parsedTableNumber}/request-bill`,
          {
            source: 'CUSTOMER_QR',
            qrCodeToken: tableToken || undefined,
            customerName: customerName.trim() || 'Cliente QR',
            requesterName: customerName.trim() || 'Cliente QR',
          },
          {
            params: tableToken ? { tableToken } : undefined,
          },
        );
      } else if (source === 'WAITER' && !isAuthenticatedWaiter) {
        await api.post(
          `/public/restaurants/${slug}/commands/${parsedTableNumber}/request-bill`,
          {
            source: 'WAITER',
            qrCodeToken: tableToken || undefined,
            waiterId: resolvedWaiterId || undefined,
            waiterName: resolvedWaiterName || 'Garcom',
            requesterName: resolvedWaiterName || 'Garcom',
          },
          {
            params: tableToken ? { tableToken } : undefined,
          },
        );
      } else if (openCommand) {
        await api.patch(`/orders/${openCommand.id}/request-bill`, {
          requesterName: source === 'ADMIN' ? 'Restaurante' : resolvedWaiterName || 'Garcom',
        });
      } else {
        throw new Error('Nenhuma comanda aberta para solicitar conta.');
      }

      setSubmitSuccess('Conta solicitada com sucesso. O restaurante foi avisado.');
      await loadOpenCommand();
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao solicitar conta.';
      const parsed = Array.isArray(message) ? message.join(', ') : String(message);
      setCommandError(parsed);
      setSubmitError(parsed);
    } finally {
      setRequestingBill(false);
    }
  }

  async function submitOrder() {
    if (!cartItems.length) {
      setSubmitError('Adicione pelo menos 1 item antes de enviar.');
      return;
    }

    if (!Number.isFinite(parsedTableNumber)) {
      setSubmitError('Mesa invalida para lancamento de pedido.');
      return;
    }

    if (source === 'CUSTOMER_QR' && !customerName.trim()) {
      setSubmitError('Informe seu nome para registrar o pedido na comanda.');
      return;
    }
    if (source === 'CUSTOMER_QR' && qrSessionExpired) {
      setSubmitError('Sessao QR expirada. Leia o QR Code da mesa novamente para continuar.');
      return;
    }
    if (source === 'WAITER' && !isAuthenticatedWaiter && !resolvedWaiterId.trim()) {
      setSubmitError('Garcom nao identificado. Refaca o login do garcom e abra a mesa novamente.');
      return;
    }

    setSubmitting(true);
    setSubmitError('');
    setSubmitSuccess('');

    try {
      const items = cartItems.map((item) => {
        const meatPoint = selectedMeatPoint[item.id]?.trim();
        const sauces = selectedSauces[item.id] || [];
        const selectedAddons = selectedIngredientAddons[item.id] || {};
        const selectedFlavor = selectedFlavorOption[item.id] || '';
        const selectedVolume = selectedVolumeOption[item.id] || '';
        const selectedSize = selectedSizeOption[item.id] || '';
        const iceChoice = selectedIceChoice[item.id] || '';
        const lemonChoice = selectedLemonChoice[item.id] || '';
        const sugarChoice = selectedSugarChoice[item.id] || '';

        const noteParts = [cartNotes[item.id]?.trim() || ''];
        if (meatPoint) noteParts.push(`Ponto da carne: ${meatPoint}`);
        if (sauces.length) noteParts.push(`Molhos: ${sauces.join(', ')}`);
        if (selectedFlavor) noteParts.push(`Sabor: ${selectedFlavor}`);
        if (selectedVolume) noteParts.push(`ML: ${selectedVolume}`);
        if (selectedSize) noteParts.push(`Tamanho: ${selectedSize}`);
        if (item.categoryCustomizations.drinkOptions.allowIce && iceChoice) {
          noteParts.push(`Gelo: ${iceChoice === 'COM' ? 'com gelo' : 'sem gelo'}`);
        }
        if (item.categoryCustomizations.drinkOptions.allowLemon && lemonChoice) {
          noteParts.push(`Limao: ${lemonChoice === 'COM' ? 'com limao' : 'sem limao'}`);
        }
        if (item.categoryCustomizations.drinkOptions.allowSugar && sugarChoice) {
          noteParts.push(`Acucar: ${sugarChoice === 'COM' ? 'com acucar' : 'sem acucar'}`);
        }

        const extras = item.categoryCustomizations.ingredientAddons
          .map((addon) => {
            const qty = selectedAddons[addon.name] || 0;
            if (qty <= 0) return null;
            const totalAddonPrice = Number(addon.price) * qty;
            return {
              name: qty > 1 ? `${addon.name} x${qty}` : addon.name,
              price: totalAddonPrice,
            };
          })
          .filter((addon): addon is { name: string; price: number } => !!addon);

        const selectedFlavorOptionItem = item.categoryCustomizations.flavorOptions.find(
          (option) => option.name === selectedFlavor,
        );
        if (selectedFlavorOptionItem) {
          extras.push({
            name: `Sabor: ${selectedFlavorOptionItem.name}`,
            price: Number(selectedFlavorOptionItem.price),
          });
        }

        const selectedVolumeOptionItem = item.categoryCustomizations.volumeOptions.find(
          (option) => option.name === selectedVolume,
        );
        if (selectedVolumeOptionItem) {
          extras.push({
            name: `ML: ${selectedVolumeOptionItem.name}`,
            price: Number(selectedVolumeOptionItem.price),
          });
        }

        const selectedSizeOptionItem = item.categoryCustomizations.sizeOptions.find(
          (option) => option.name === selectedSize,
        );
        if (selectedSizeOptionItem) {
          extras.push({
            name: `Tamanho: ${selectedSizeOptionItem.name}`,
            price: Number(selectedSizeOptionItem.price),
          });
        }

        return {
          productId: item.id,
          quantity: cart[item.id] || 0,
          notes: noteParts.filter(Boolean).join(' | ') || undefined,
          extras,
        };
      });

      const payload = {
        type: 'DINE_IN',
        tableNumber: parsedTableNumber,
        qrCodeToken: tableToken || undefined,
        customerName: source === 'CUSTOMER_QR' ? customerName.trim() : undefined,
        source,
        waiterName: source === 'WAITER' ? resolvedWaiterName || 'Garcom' : undefined,
        waiterId: source === 'WAITER' ? resolvedWaiterId || undefined : undefined,
        items,
      };

      const response =
        source === 'ADMIN' || isAuthenticatedWaiter
          ? await api.post('/orders', payload, { params: { lite: 1 } })
          : await api.post(`/public/restaurants/${slug}/orders`, payload, { params: { lite: 1 } });

      const data = response.data;
      setCart({});
      setCartNotes({});
      setSelectedMeatPoint({});
      setSelectedSauces({});
      setSelectedIngredientAddons({});
      setSelectedFlavorOption({});
      setSelectedVolumeOption({});
      setSelectedSizeOption({});
      setSelectedIceChoice({});
      setSelectedLemonChoice({});
      setSelectedSugarChoice({});
      setShowMobileCart(false);
      setSubmitSuccess(`Pedido enviado com sucesso. Comanda ${data.commandNumber ?? '-'} / Pedido #${data.code}.`);
      await loadOpenCommand();
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao enviar pedido.';
      setSubmitError(Array.isArray(message) ? message.join(', ') : String(message));
    } finally {
      setSubmitting(false);
    }
  }

  async function cancelCommandItem(orderItemId: string) {
    if (!openCommand || restaurantRole !== 'ADMIN') return;
    setRemovingItemId(orderItemId);
    setCommandError('');
    setSubmitSuccess('');
    try {
      await api.patch(`/orders/${openCommand.id}/items/${orderItemId}/cancel`, {});
      await loadOpenCommand();
      setSubmitSuccess('Item excluido da comanda com sucesso.');
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao excluir item da comanda.';
      setCommandError(Array.isArray(message) ? message.join(', ') : String(message));
    } finally {
      setRemovingItemId('');
    }
  }

  async function updateCommandItemQuantity(item: CommandItem, nextQuantity: number) {
    if (!openCommand || !canEditCommandItems || nextQuantity < 1 || item.status === 'CANCELLED') {
      return;
    }

    setUpdatingItemId(item.id);
    setCommandError('');
    setSubmitSuccess('');
    try {
      await api.patch(`/orders/${openCommand.id}/items/${item.id}`, { quantity: nextQuantity });
      await loadOpenCommand();
      setSubmitSuccess('Quantidade do item atualizada com sucesso.');
    } catch (err: any) {
      const message = err?.response?.data?.message || err?.message || 'Erro ao editar item da comanda.';
      setCommandError(Array.isArray(message) ? message.join(', ') : String(message));
    } finally {
      setUpdatingItemId('');
    }
  }

  if (loading) {
    return <main className="min-h-screen bg-[#fff8f0] p-6 text-[#5a3c2b]">Carregando cardapio...</main>;
  }

  if (!menu) {
    return (
      <main className="min-h-screen bg-[#fff8f0] p-6 text-[#5a3c2b]">
        {menuError || 'Cardapio nao encontrado.'}
      </main>
    );
  }

  const cartPanelInner = (
    <>
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.2em] text-[#d9480f]">pedido</p>
          <h2 className="text-xl font-black text-[#2f1f14]">Mesa {tableNumber}</h2>
        </div>
        <span className="rounded-full bg-[#fff2e8] px-3 py-1 text-sm text-[#8a3b1a]">{cartUnits} itens</span>
      </div>

      {source === 'CUSTOMER_QR' ? (
        <div className="mt-4">
          <label className="field block">
            <span className="field-title">Seu nome (obrigatorio)</span>
            <input
              value={customerName}
              onChange={(event) => setCustomerName(event.target.value)}
              className="w-full rounded-2xl border border-[#f1d5c3] bg-white px-4 py-3 text-sm text-[#3a2619] outline-none focus:border-[#e4572e] focus:ring-2 focus:ring-[#e4572e]/20"
              placeholder="Digite seu nome"
            />
          </label>
        </div>
      ) : null}

      <div className="mt-5 space-y-3">
        {cartItems.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#f1d5c3] bg-[#fff8f0] p-4 text-sm text-[#8b6b56]">
            Adicione produtos para montar seu pedido.
          </div>
        ) : (
          cartItems.map((item) => (
            <div key={item.id} className="rounded-2xl border border-[#f3dfd1] bg-[#fffaf5] p-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-[#2f1f14]">{item.name}</p>
                  <p className="text-sm text-[#7c5a45]">
                    {cart[item.id]}x | R$ {Number(item.price).toFixed(2)}
                  </p>
                  {selectedMeatPoint[item.id] ? (
                    <p className="text-xs text-[#7c5a45]">Ponto: {selectedMeatPoint[item.id]}</p>
                  ) : null}
                  {(selectedSauces[item.id] || []).length ? (
                    <p className="text-xs text-[#7c5a45]">Molhos: {(selectedSauces[item.id] || []).join(', ')}</p>
                  ) : null}
                  {selectedFlavorOption[item.id] ? (
                    <p className="text-xs text-[#7c5a45]">Sabor: {selectedFlavorOption[item.id]}</p>
                  ) : null}
                  {selectedVolumeOption[item.id] ? (
                    <p className="text-xs text-[#7c5a45]">ML: {selectedVolumeOption[item.id]}</p>
                  ) : null}
                  {selectedSizeOption[item.id] ? (
                    <p className="text-xs text-[#7c5a45]">Tamanho: {selectedSizeOption[item.id]}</p>
                  ) : null}
                  {selectedIceChoice[item.id] ? (
                    <p className="text-xs text-[#7c5a45]">
                      Gelo: {selectedIceChoice[item.id] === 'COM' ? 'com gelo' : 'sem gelo'}
                    </p>
                  ) : null}
                  {selectedLemonChoice[item.id] ? (
                    <p className="text-xs text-[#7c5a45]">
                      Limao: {selectedLemonChoice[item.id] === 'COM' ? 'com limao' : 'sem limao'}
                    </p>
                  ) : null}
                  {selectedSugarChoice[item.id] ? (
                    <p className="text-xs text-[#7c5a45]">
                      Acucar: {selectedSugarChoice[item.id] === 'COM' ? 'com acucar' : 'sem acucar'}
                    </p>
                  ) : null}
                </div>
                <p className="font-bold text-[#2f1f14]">R$ {getProductLineTotal(item).toFixed(2)}</p>
              </div>
              {item.categoryCustomizations.ingredientAddons.some(
                (addon) => (selectedIngredientAddons[item.id]?.[addon.name] || 0) > 0,
              ) ||
              selectedFlavorOption[item.id] ||
              selectedVolumeOption[item.id] ||
              selectedSizeOption[item.id] ? (
                <div className="mt-1 text-xs text-[#7c5a45]">
                  +{' '}
                  {[
                    ...item.categoryCustomizations.ingredientAddons
                      .filter((addon) => (selectedIngredientAddons[item.id]?.[addon.name] || 0) > 0)
                      .map((addon) => {
                        const qty = selectedIngredientAddons[item.id]?.[addon.name] || 0;
                        return `${addon.name}${qty > 1 ? ` x${qty}` : ''}`;
                      }),
                    selectedFlavorOption[item.id] ? `Sabor: ${selectedFlavorOption[item.id]}` : '',
                    selectedVolumeOption[item.id] ? `ML: ${selectedVolumeOption[item.id]}` : '',
                    selectedSizeOption[item.id] ? `Tamanho: ${selectedSizeOption[item.id]}` : '',
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </div>
              ) : null}
              <label className="field mt-3 block">
                <span className="field-title">Observacao cozinha/bar</span>
                <input
                  value={cartNotes[item.id] || ''}
                  onChange={(event) =>
                    setCartNotes((prev) => ({
                      ...prev,
                      [item.id]: event.target.value,
                    }))
                  }
                  className="w-full rounded-2xl border border-[#f1d5c3] bg-white px-4 py-3 text-sm text-[#3a2619] outline-none focus:border-[#e4572e] focus:ring-2 focus:ring-[#e4572e]/20"
                  placeholder="Ex: sem cebola, ponto da carne, pouco gelo"
                />
              </label>
            </div>
          ))
        )}
      </div>

      <div className="mt-6 space-y-2 border-t border-[#f0ddcf] pt-4 text-sm text-[#6c4a37]">
        <div className="flex items-center justify-between">
          <span>Subtotal</span>
          <span>R$ {activeCommandSubtotal.toFixed(2)}</span>
        </div>
      </div>

      <div className="mt-3 flex items-center justify-between">
        <p className="text-lg font-semibold text-[#543726]">Total</p>
        <p className="text-2xl font-black text-[#2f1f14]">R$ {activeCommandTotal.toFixed(2)}</p>
      </div>

      {submitError ? <p className="mt-3 text-sm text-red-600">{submitError}</p> : null}
      {submitSuccess ? <p className="mt-3 text-sm text-green-700">{submitSuccess}</p> : null}
      <p className="mt-2 text-xs text-[#8b6b56]">Taxa de servico e couvert sao definidos somente no fechamento pelo restaurante.</p>

      <button
        className="mt-4 w-full rounded-2xl bg-[#e4572e] px-5 py-4 text-lg font-bold text-white shadow-sm disabled:opacity-60"
        onClick={() => void submitOrder()}
        disabled={submitting || cartItems.length === 0 || (source === 'CUSTOMER_QR' && qrSessionExpired)}
      >
        {submitting ? 'Enviando pedido...' : 'Lancar pedido na comanda'}
      </button>
    </>
  );

  return (
    <main className="min-h-screen bg-[#fff8f0] pb-28 text-[#2f1f14] lg:pb-0">
      <section className="sticky top-0 z-20 border-b border-[#f1d9c8] bg-[#fffdfa]/95 backdrop-blur">
        <div className="mx-auto max-w-7xl px-3 py-3 lg:px-4 lg:py-4">
          <p className="text-xs uppercase tracking-[0.2em] text-[#d9480f]">
            {isWaiterFastMode ? 'lancamento rapido' : 'cardapio digital'}
          </p>
          <div className="mt-2 flex items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-black leading-tight text-[#2f1f14] lg:text-5xl">{menu.name}</h1>
              <p className="mt-1 text-xs text-[#7b5f4d] lg:text-base">
                Mesa {tableNumber} |{' '}
                {source === 'WAITER'
                  ? `Garcom ${resolvedWaiterName || 'nao informado'}`
                  : source === 'ADMIN'
                  ? 'Restaurante'
                  : 'Cliente QR'}
              </p>
            </div>
            <div className="rounded-xl border border-[#ffd7c2] bg-[#fff1e6] px-3 py-2 text-right text-xs text-[#a1431f] lg:rounded-2xl lg:px-4 lg:py-3 lg:text-sm">
              <p>{menu.categories.length} categorias</p>
              <p>{allProducts.length} itens</p>
            </div>
          </div>

          <label className="field mt-3 block">
            <span className="field-title">Busca no cardapio</span>
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              autoFocus={isWaiterFastMode}
              placeholder={isWaiterFastMode ? 'Pesquisar produto ou categoria para lancar rapido' : 'Buscar no cardapio'}
              className="w-full rounded-2xl border border-[#f1d5c3] bg-white px-4 py-3 text-[#3a2619] outline-none placeholder:text-[#b08c76] focus:border-[#e4572e] focus:ring-2 focus:ring-[#e4572e]/20"
            />
          </label>

          {filteredCategoryGroups.length ? (
            <div className="mt-3 overflow-x-auto pb-1">
              <div className="flex min-w-max gap-2">
                {filteredCategoryGroups.map((category) => {
                  const isActive = activeCategoryId === category.id;
                  return (
                    <button
                      key={category.id}
                      onClick={() => goToCategory(category.id)}
                      className={`rounded-full border px-3 py-2 text-xs font-semibold transition ${
                        isActive
                          ? 'border-[#e4572e] bg-[#ffe9de] text-[#b13f1f]'
                          : 'border-[#efd8c8] bg-white text-[#7b5f4d]'
                      }`}
                    >
                      {category.name} ({category.products.length})
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {isWaiterFastMode && quickSearchResults.length ? (
            <div className="mt-3 rounded-2xl border border-[#f1dfd2] bg-white p-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8b6b56]">Busca rapida</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {quickSearchResults.map((product) => (
                  <button
                    key={`quick-${product.id}`}
                    type="button"
                    onClick={() => goToProduct(product.id, product.categoryId)}
                    className="rounded-xl border border-[#f2dfd1] bg-[#fffaf5] px-3 py-2 text-left transition hover:border-[#e4572e]/40"
                  >
                    <p className="line-clamp-1 text-sm font-semibold text-[#2f1f14]">{product.name}</p>
                    <p className="text-xs text-[#7b5f4d]">
                      {product.categoryName} | R$ {Number(product.price).toFixed(2)}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {source === 'CUSTOMER_QR' ? (
            <div
              className={`mt-3 rounded-2xl border px-3 py-2 text-xs ${
                qrSessionExpired
                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                  : 'border-[#ffd7c2] bg-[#fff1e6] text-[#a1431f]'
              }`}
            >
              {qrSessionExpired
                ? 'Sessao QR expirada. Leia o QR Code da mesa novamente para continuar.'
                : `Sessao QR ativa por ${customerQrSessionTimeoutMinutes} min. Tempo restante: ${Math.ceil(
                    qrSessionSecondsLeft / 60,
                  )} min.`}
            </div>
          ) : null}
        </div>
      </section>

      <div className="mx-auto grid max-w-7xl gap-4 px-3 py-4 lg:grid-cols-[1fr_380px] lg:gap-6 lg:px-4 lg:py-6">
        <section className="space-y-4 lg:space-y-6">
          <article className="rounded-3xl border border-[#f1dfd2] bg-white p-4 shadow-[0_4px_18px_rgba(85,52,32,0.06)] lg:p-5">
            <h2 className="text-xl font-black text-[#2f1f14] lg:text-2xl">Comanda da mesa {tableNumber}</h2>
            {loadingCommand ? <p className="mt-3 text-sm text-[#7b5f4d]">Carregando itens da comanda...</p> : null}
            {commandError ? <p className="mt-3 text-sm text-red-600">{commandError}</p> : null}
            {!loadingCommand && !openCommand ? (
              <p className="mt-3 text-sm text-[#8b6b56]">
                Ainda sem itens lancados nessa comanda. Escolha os produtos e lance o primeiro pedido.
              </p>
            ) : null}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="rounded-xl bg-[#1f8a4c] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
                onClick={() => void requestBill()}
                disabled={
                  requestingBill ||
                  !openCommand ||
                  openCommand.status === 'DELIVERED' ||
                  openCommand.status === 'CANCELLED' ||
                  (source === 'CUSTOMER_QR' && qrSessionExpired)
                }
              >
                {requestingBill
                  ? 'Solicitando conta...'
                  : openCommand?.billRequestedAt
                  ? 'Conta ja solicitada'
                  : 'Pedir conta'}
              </button>
              {openCommand?.billRequestedAt ? (
                <span className="rounded-full bg-[#fff2e8] px-3 py-1 text-xs text-[#8a3b1a]">
                  Solicitada por {openCommand.billRequestedByName || 'cliente'} em{' '}
                  {new Date(openCommand.billRequestedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                </span>
              ) : null}
            </div>

            {openCommand ? (
              <div className="mt-4 space-y-3">
                <p className="text-xs text-[#7b5f4d] lg:text-sm">
                  {openCommand.status} | {openCommand.createdByUserName ?? 'Sistema'} | {money(openCommand.total)}
                </p>
                <div className="rounded-2xl border border-[#f1dfd2] bg-white p-3 text-sm text-[#6c4a37]">
                  <div className="flex justify-between"><span>Subtotal</span><span>{money(openCommand.subtotal)}</span></div>
                  <div className="mt-1 text-xs text-[#8b6b56]">Taxa de servico e couvert entram apenas no fechamento pelo restaurante.</div>
                  <div className="mt-2 flex justify-between border-t border-[#f1dfd2] pt-2 font-semibold text-[#2f1f14]"><span>Total</span><span>{money(openCommand.total)}</span></div>
                </div>
                {openCommand.items.map((item) => (
                  <div key={item.id} className="rounded-2xl border border-[#f1dfd2] bg-[#fffaf5] p-3">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="font-semibold text-[#2f1f14]">
                            {item.quantity}x {item.productName}
                          </p>
                          <p className="text-xs text-[#7c5a45] lg:text-sm">Status {item.status}</p>
                        </div>
                        <p className="font-bold text-[#2f1f14]">{money(item.total)}</p>
                      </div>
                      {item.notes ? <p className="text-xs text-[#9a4e2a] lg:text-sm">Obs: {item.notes}</p> : null}
                      <div className="flex flex-wrap items-center gap-2">
                        {canEditCommandItems && item.status !== 'CANCELLED' ? (
                          <>
                            <button
                              className="rounded-xl border border-[#efd8c8] bg-white px-4 py-2 text-sm font-bold text-[#5f3f2f] disabled:opacity-50"
                              onClick={() => void updateCommandItemQuantity(item, item.quantity - 1)}
                              disabled={updatingItemId === item.id || item.quantity <= 1}
                            >
                              -
                            </button>
                            <button
                              className="rounded-xl border border-[#ffd7c2] bg-[#fff1e6] px-4 py-2 text-sm font-bold text-[#b13f1f] disabled:opacity-50"
                              onClick={() => void updateCommandItemQuantity(item, item.quantity + 1)}
                              disabled={updatingItemId === item.id}
                            >
                              +
                            </button>
                          </>
                        ) : null}
                        {restaurantRole === 'ADMIN' ? (
                          <button
                            className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700"
                            onClick={() => void cancelCommandItem(item.id)}
                            disabled={removingItemId === item.id}
                          >
                            {removingItemId === item.id ? 'Excluindo...' : 'Excluir item'}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </article>

          {!filteredCategoryGroups.length ? (
            <article className="rounded-3xl border border-dashed border-[#f1d9c8] bg-white p-5 text-sm text-[#8b6b56]">
              Nenhum item encontrado para sua busca.
            </article>
          ) : null}

          {filteredCategoryGroups.map((category) => (
            <section
              key={category.id}
              id={`cat-${category.id}`}
              data-category-id={category.id}
              className="space-y-3 scroll-mt-48"
            >
              <div className="flex items-end justify-between gap-3">
                <h3 className="text-lg font-black tracking-tight text-[#2f1f14] lg:text-2xl">{category.name}</h3>
                <p className="text-xs text-[#7b5f4d] lg:text-sm">{category.products.length} itens</p>
              </div>

              {category.products.map((product) => (
                <article
                  key={product.id}
                  id={`prod-${product.id}`}
                  className={`overflow-hidden rounded-3xl border bg-white shadow-[0_4px_18px_rgba(85,52,32,0.05)] transition ${
                    highlightedProductId === product.id
                      ? 'border-[#e4572e] ring-2 ring-[#e4572e]/30'
                      : 'border-[#f1dfd2]'
                  }`}
                >
                  <div
                    className={`grid gap-3 p-3 md:gap-4 md:p-4 ${
                      isWaiterFastMode ? 'md:grid-cols-1' : 'md:grid-cols-[140px_1fr]'
                    }`}
                  >
                    {!isWaiterFastMode ? (
                      <div className="relative h-28 overflow-hidden rounded-2xl bg-[#f8efe8] md:h-36">
                        {product.imageUrl ? (
                          <img src={product.imageUrl} alt={product.name} className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full items-center justify-center text-sm text-[#b08c76]">sem imagem</div>
                        )}
                      </div>
                    ) : null}

                    <div className="flex flex-col justify-between gap-3">
                      <div>
                        <div className="flex items-start justify-between gap-3">
                          <h2 className={`font-bold leading-tight text-[#2f1f14] ${isWaiterFastMode ? 'text-lg' : 'text-xl lg:text-2xl'}`}>
                            {product.name}
                          </h2>
                          <p className={`font-black text-[#c2410c] ${isWaiterFastMode ? 'text-lg' : 'text-xl lg:text-2xl'}`}>
                            R$ {Number(product.price).toFixed(2)}
                          </p>
                        </div>
                        <p className={`mt-2 text-[#6f5140] ${isWaiterFastMode ? 'text-xs' : 'text-sm'}`}>
                          {product.description || 'Sem descricao cadastrada.'}
                        </p>
                      </div>

                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => decrement(product.id)}
                          className="h-11 w-11 rounded-xl border border-[#efd8c8] bg-white text-lg font-bold text-[#6a4631]"
                        >
                          -
                        </button>
                        <span className="min-w-8 text-center text-lg font-semibold text-[#2f1f14]">{cart[product.id] || 0}</span>
                        <button
                          onClick={() => increment(product.id)}
                          className="h-11 w-11 rounded-xl bg-[#e4572e] text-lg font-bold text-white"
                        >
                          +
                        </button>
                      </div>

                      {(cart[product.id] || 0) > 0 ? (
                        <div className="space-y-3 rounded-2xl border border-[#f2e2d6] bg-[#fff8f0] p-3">
                          {product.categoryCustomizations.meatPoints.length ? (
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#8b6b56]">
                                Ponto da carne
                              </p>
                              <select
                                className="mt-1 w-full rounded-xl border border-[#f1d5c3] bg-white px-3 py-2 text-sm outline-none focus:border-[#e4572e] focus:ring-2 focus:ring-[#e4572e]/20"
                                value={selectedMeatPoint[product.id] || ''}
                                onChange={(event) =>
                                  setSelectedMeatPoint((prev) => ({
                                    ...prev,
                                    [product.id]: event.target.value,
                                  }))
                                }
                              >
                                <option value="">Selecione</option>
                                {product.categoryCustomizations.meatPoints.map((point) => (
                                  <option key={point} value={point}>
                                    {point}
                                  </option>
                                ))}
                              </select>
                            </div>
                          ) : null}

                          {product.categoryCustomizations.sauces.length ? (
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#8b6b56]">Molhos</p>
                              <div className="mt-2 flex flex-wrap gap-2">
                                {product.categoryCustomizations.sauces.map((sauce) => {
                                  const active = (selectedSauces[product.id] || []).includes(sauce);
                                  return (
                                    <button
                                      key={sauce}
                                      type="button"
                                      onClick={() => toggleSauce(product.id, sauce)}
                                      className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                                        active
                                          ? 'border-[#e4572e] bg-[#ffe9de] text-[#b13f1f]'
                                          : 'border-[#efd8c8] bg-white text-[#7b5f4d]'
                                      }`}
                                    >
                                      {sauce}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          ) : null}

                          {product.categoryCustomizations.flavorOptions.length ? (
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#8b6b56]">Sabores</p>
                              <select
                                className="mt-1 w-full rounded-xl border border-[#f1d5c3] bg-white px-3 py-2 text-sm outline-none focus:border-[#e4572e] focus:ring-2 focus:ring-[#e4572e]/20"
                                value={selectedFlavorOption[product.id] || ''}
                                onChange={(event) =>
                                  setSelectedFlavorOption((prev) => ({
                                    ...prev,
                                    [product.id]: event.target.value,
                                  }))
                                }
                              >
                                <option value="">Selecione</option>
                                {product.categoryCustomizations.flavorOptions.map((option) => (
                                  <option key={option.name} value={option.name}>
                                    {option.name} (+R$ {Number(option.price).toFixed(2)})
                                  </option>
                                ))}
                              </select>
                            </div>
                          ) : null}

                          {product.categoryCustomizations.volumeOptions.length ? (
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#8b6b56]">ML</p>
                              <select
                                className="mt-1 w-full rounded-xl border border-[#f1d5c3] bg-white px-3 py-2 text-sm outline-none focus:border-[#e4572e] focus:ring-2 focus:ring-[#e4572e]/20"
                                value={selectedVolumeOption[product.id] || ''}
                                onChange={(event) =>
                                  setSelectedVolumeOption((prev) => ({
                                    ...prev,
                                    [product.id]: event.target.value,
                                  }))
                                }
                              >
                                <option value="">Selecione</option>
                                {product.categoryCustomizations.volumeOptions.map((option) => (
                                  <option key={option.name} value={option.name}>
                                    {option.name} (+R$ {Number(option.price).toFixed(2)})
                                  </option>
                                ))}
                              </select>
                            </div>
                          ) : null}

                          {product.categoryCustomizations.sizeOptions.length ? (
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#8b6b56]">Tamanho</p>
                              <select
                                className="mt-1 w-full rounded-xl border border-[#f1d5c3] bg-white px-3 py-2 text-sm outline-none focus:border-[#e4572e] focus:ring-2 focus:ring-[#e4572e]/20"
                                value={selectedSizeOption[product.id] || ''}
                                onChange={(event) =>
                                  setSelectedSizeOption((prev) => ({
                                    ...prev,
                                    [product.id]: event.target.value,
                                  }))
                                }
                              >
                                <option value="">Selecione</option>
                                {product.categoryCustomizations.sizeOptions.map((option) => (
                                  <option key={option.name} value={option.name}>
                                    {option.name} (+R$ {Number(option.price).toFixed(2)})
                                  </option>
                                ))}
                              </select>
                            </div>
                          ) : null}

                          {(product.categoryCustomizations.drinkOptions.allowIce ||
                            product.categoryCustomizations.drinkOptions.allowLemon ||
                            product.categoryCustomizations.drinkOptions.allowSugar) ? (
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#8b6b56]">
                                Opcoes de bebida
                              </p>
                              <div className="mt-2 space-y-2">
                                {product.categoryCustomizations.drinkOptions.allowIce ? (
                                  <div className="flex items-center justify-between gap-3">
                                    <p className="text-sm text-[#5f4332]">Gelo</p>
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSelectedIceChoice((prev) => ({ ...prev, [product.id]: 'COM' }))
                                        }
                                        className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                                          selectedIceChoice[product.id] === 'COM'
                                            ? 'border-[#e4572e] bg-[#ffe9de] text-[#b13f1f]'
                                            : 'border-[#efd8c8] bg-white text-[#7b5f4d]'
                                        }`}
                                      >
                                        Com gelo
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSelectedIceChoice((prev) => ({ ...prev, [product.id]: 'SEM' }))
                                        }
                                        className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                                          selectedIceChoice[product.id] === 'SEM'
                                            ? 'border-[#e4572e] bg-[#ffe9de] text-[#b13f1f]'
                                            : 'border-[#efd8c8] bg-white text-[#7b5f4d]'
                                        }`}
                                      >
                                        Sem gelo
                                      </button>
                                    </div>
                                  </div>
                                ) : null}

                                {product.categoryCustomizations.drinkOptions.allowLemon ? (
                                  <div className="flex items-center justify-between gap-3">
                                    <p className="text-sm text-[#5f4332]">Limao</p>
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSelectedLemonChoice((prev) => ({ ...prev, [product.id]: 'COM' }))
                                        }
                                        className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                                          selectedLemonChoice[product.id] === 'COM'
                                            ? 'border-[#e4572e] bg-[#ffe9de] text-[#b13f1f]'
                                            : 'border-[#efd8c8] bg-white text-[#7b5f4d]'
                                        }`}
                                      >
                                        Com limao
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSelectedLemonChoice((prev) => ({ ...prev, [product.id]: 'SEM' }))
                                        }
                                        className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                                          selectedLemonChoice[product.id] === 'SEM'
                                            ? 'border-[#e4572e] bg-[#ffe9de] text-[#b13f1f]'
                                            : 'border-[#efd8c8] bg-white text-[#7b5f4d]'
                                        }`}
                                      >
                                        Sem limao
                                      </button>
                                    </div>
                                  </div>
                                ) : null}

                                {product.categoryCustomizations.drinkOptions.allowSugar ? (
                                  <div className="flex items-center justify-between gap-3">
                                    <p className="text-sm text-[#5f4332]">Acucar</p>
                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSelectedSugarChoice((prev) => ({ ...prev, [product.id]: 'COM' }))
                                        }
                                        className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                                          selectedSugarChoice[product.id] === 'COM'
                                            ? 'border-[#e4572e] bg-[#ffe9de] text-[#b13f1f]'
                                            : 'border-[#efd8c8] bg-white text-[#7b5f4d]'
                                        }`}
                                      >
                                        Com acucar
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setSelectedSugarChoice((prev) => ({ ...prev, [product.id]: 'SEM' }))
                                        }
                                        className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                                          selectedSugarChoice[product.id] === 'SEM'
                                            ? 'border-[#e4572e] bg-[#ffe9de] text-[#b13f1f]'
                                            : 'border-[#efd8c8] bg-white text-[#7b5f4d]'
                                        }`}
                                      >
                                        Sem acucar
                                      </button>
                                    </div>
                                  </div>
                                ) : null}
                              </div>
                            </div>
                          ) : null}

                          {product.categoryCustomizations.ingredientAddons.length ? (
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#8b6b56]">
                                Adicionais
                              </p>
                              <div className="mt-2 space-y-2">
                                {product.categoryCustomizations.ingredientAddons.map((addon) => {
                                  const qty = selectedIngredientAddons[product.id]?.[addon.name] || 0;
                                  return (
                                    <div key={addon.name} className="flex items-center justify-between gap-3">
                                      <p className="text-sm text-[#5f4332]">
                                        {addon.name} (+R$ {Number(addon.price).toFixed(2)})
                                      </p>
                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          onClick={() => changeIngredientAddonQty(product.id, addon.name, -1)}
                                          className="h-8 w-8 rounded-lg border border-[#efd8c8] bg-white text-sm font-bold text-[#6a4631]"
                                        >
                                          -
                                        </button>
                                        <span className="min-w-5 text-center text-sm font-semibold text-[#2f1f14]">{qty}</span>
                                        <button
                                          type="button"
                                          onClick={() => changeIngredientAddonQty(product.id, addon.name, 1)}
                                          className="h-8 w-8 rounded-lg bg-[#e4572e] text-sm font-bold text-white"
                                        >
                                          +
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </div>
                </article>
              ))}
            </section>
          ))}
        </section>

        <aside className="hidden h-fit rounded-3xl border border-[#f1dfd2] bg-white p-5 shadow-[0_8px_28px_rgba(85,52,32,0.06)] lg:sticky lg:top-28 lg:block">
          {cartPanelInner}
        </aside>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#f1d9c8] bg-white/95 p-3 backdrop-blur lg:hidden">
        <div className="mx-auto flex max-w-7xl items-center gap-3">
          <button
            className="flex-1 rounded-2xl border border-[#efd8c8] bg-[#fff8f0] px-4 py-3 text-left"
            onClick={() => setShowMobileCart(true)}
          >
            <p className="text-xs uppercase tracking-[0.15em] text-[#8b6b56]">seu pedido</p>
            <p className="text-sm font-bold text-[#3e2a1e]">
              {cartUnits} itens | {money(activeCommandTotal)}
            </p>
          </button>
          <button
            className="rounded-2xl bg-[#e4572e] px-5 py-3 font-bold text-white disabled:opacity-60"
            onClick={() => setShowMobileCart(true)}
            disabled={cartItems.length === 0}
          >
            Lancar
          </button>
        </div>
      </div>

      {showMobileCart ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            aria-label="Fechar pedido"
            className="absolute inset-0 bg-black/40"
            onClick={() => setShowMobileCart(false)}
          />
          <div className="absolute bottom-0 left-0 right-0 max-h-[85vh] overflow-y-auto rounded-t-[28px] border-t border-[#f1d9c8] bg-white p-4">
            <div className="mb-4 flex justify-center">
              <span className="h-1.5 w-16 rounded-full bg-[#d9b8a3]" />
            </div>
            {cartPanelInner}
          </div>
        </div>
      ) : null}
    </main>
  );
}
