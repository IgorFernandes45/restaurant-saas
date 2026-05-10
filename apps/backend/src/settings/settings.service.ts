import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RestaurantsService } from '../restaurants/restaurants.service';
import {
  CreateDeliveryZoneDto,
  UpdateBillingSettingsDto,
  UpdateDeliverySettingsDto,
  UpdateDeliveryZoneDto,
} from './dto';

const DEFAULT_CUSTOMER_QR_SESSION_TIMEOUT_MINUTES = 30;
const MIN_CUSTOMER_QR_SESSION_TIMEOUT_MINUTES = 1;
const MAX_CUSTOMER_QR_SESSION_TIMEOUT_MINUTES = 240;

@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly restaurantsService: RestaurantsService,
  ) {}

  async getBillingConfig(restaurantId: string) {
    const settings = await this.prisma.restaurantSettings.upsert({
      where: { restaurantId },
      create: {
        restaurantId,
        serviceFeePercent: 10,
        serviceFeeDefaultEnabled: true,
        couvertEnabled: false,
        couvertValue: 0,
        couvertLabel: 'Couvert artistico',
        themeJson: {
          customerQrSessionTimeoutMinutes: DEFAULT_CUSTOMER_QR_SESSION_TIMEOUT_MINUTES,
        },
      },
      update: {},
      select: {
        serviceFeePercent: true,
        serviceFeeDefaultEnabled: true,
        couvertEnabled: true,
        couvertValue: true,
        couvertLabel: true,
        themeJson: true,
      },
    });

    return {
      serviceFeePercent: Number(settings.serviceFeePercent),
      serviceFeeDefaultEnabled: settings.serviceFeeDefaultEnabled,
      couvertEnabled: settings.couvertEnabled,
      couvertValue: Number(settings.couvertValue),
      couvertLabel: settings.couvertLabel || 'Couvert artistico',
      customerQrSessionTimeoutMinutes: this.extractCustomerQrSessionTimeoutMinutes(settings.themeJson),
    };
  }

  async updateBillingConfig(restaurantId: string, dto: UpdateBillingSettingsDto) {
    const existing = await this.prisma.restaurantSettings.findUnique({
      where: { restaurantId },
      select: { themeJson: true },
    });

    const customerQrSessionTimeoutMinutes =
      dto.customerQrSessionTimeoutMinutes != null
        ? this.normalizeCustomerQrSessionTimeoutMinutes(dto.customerQrSessionTimeoutMinutes)
        : undefined;

    const nextThemeJson =
      customerQrSessionTimeoutMinutes != null
        ? this.withCustomerQrSessionTimeout(existing?.themeJson, customerQrSessionTimeoutMinutes)
        : undefined;

    const settings = await this.prisma.restaurantSettings.upsert({
      where: { restaurantId },
      create: {
        restaurantId,
        serviceFeePercent: dto.serviceFeePercent ?? 10,
        serviceFeeDefaultEnabled: dto.serviceFeeDefaultEnabled ?? true,
        couvertEnabled: dto.couvertEnabled ?? false,
        couvertValue: dto.couvertValue ?? 0,
        couvertLabel: dto.couvertLabel?.trim() || 'Couvert artistico',
        themeJson: this.withCustomerQrSessionTimeout(
          existing?.themeJson,
          customerQrSessionTimeoutMinutes ?? DEFAULT_CUSTOMER_QR_SESSION_TIMEOUT_MINUTES,
        ),
      },
      update: {
        ...(dto.serviceFeePercent != null ? { serviceFeePercent: dto.serviceFeePercent } : {}),
        ...(dto.serviceFeeDefaultEnabled != null
          ? { serviceFeeDefaultEnabled: dto.serviceFeeDefaultEnabled }
          : {}),
        ...(dto.couvertEnabled != null ? { couvertEnabled: dto.couvertEnabled } : {}),
        ...(dto.couvertValue != null ? { couvertValue: dto.couvertValue } : {}),
        ...(dto.couvertLabel != null ? { couvertLabel: dto.couvertLabel.trim() || 'Couvert artistico' } : {}),
        ...(nextThemeJson ? { themeJson: nextThemeJson } : {}),
      },
      select: {
        serviceFeePercent: true,
        serviceFeeDefaultEnabled: true,
        couvertEnabled: true,
        couvertValue: true,
        couvertLabel: true,
        themeJson: true,
      },
    });
    void this.restaurantsService.invalidatePublicMenuCache(restaurantId);

    return {
      serviceFeePercent: Number(settings.serviceFeePercent),
      serviceFeeDefaultEnabled: settings.serviceFeeDefaultEnabled,
      couvertEnabled: settings.couvertEnabled,
      couvertValue: Number(settings.couvertValue),
      couvertLabel: settings.couvertLabel || 'Couvert artistico',
      customerQrSessionTimeoutMinutes: this.extractCustomerQrSessionTimeoutMinutes(settings.themeJson),
    };
  }

  async getDeliveryConfig(restaurantId: string) {
    const settings = await this.prisma.restaurantSettings.upsert({
      where: { restaurantId },
      create: {
        restaurantId,
        allowDelivery: true,
      },
      update: {},
      select: {
        allowDelivery: true,
        whatsappPhone: true,
      },
    });

    return {
      allowDelivery: settings.allowDelivery,
      whatsappPhone: settings.whatsappPhone || '',
    };
  }

  async updateDeliveryConfig(restaurantId: string, dto: UpdateDeliverySettingsDto) {
    const settings = await this.prisma.restaurantSettings.upsert({
      where: { restaurantId },
      create: {
        restaurantId,
        allowDelivery: dto.allowDelivery ?? true,
        whatsappPhone: dto.whatsappPhone?.trim() || null,
      },
      update: {
        ...(dto.allowDelivery != null ? { allowDelivery: dto.allowDelivery } : {}),
        ...(dto.whatsappPhone != null ? { whatsappPhone: dto.whatsappPhone.trim() || null } : {}),
      },
      select: {
        allowDelivery: true,
        whatsappPhone: true,
      },
    });

    return {
      allowDelivery: settings.allowDelivery,
      whatsappPhone: settings.whatsappPhone || '',
    };
  }

  listDeliveryZones(restaurantId: string) {
    return this.prisma.deliveryZone.findMany({
      where: { restaurantId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
  }

  createDeliveryZone(restaurantId: string, dto: CreateDeliveryZoneDto) {
    return this.prisma.deliveryZone.create({
      data: {
        restaurantId,
        label: dto.label.trim(),
        district: dto.district.trim(),
        city: dto.city?.trim() || null,
        fee: dto.fee,
        sortOrder: dto.sortOrder ?? 0,
        isActive: dto.isActive ?? true,
      },
    });
  }

  async updateDeliveryZone(restaurantId: string, zoneId: string, dto: UpdateDeliveryZoneDto) {
    await this.prisma.deliveryZone.findFirstOrThrow({
      where: { id: zoneId, restaurantId },
      select: { id: true },
    });

    return this.prisma.deliveryZone.update({
      where: { id: zoneId },
      data: {
        ...(dto.label != null ? { label: dto.label.trim() } : {}),
        ...(dto.district != null ? { district: dto.district.trim() } : {}),
        ...(dto.city != null ? { city: dto.city.trim() || null } : {}),
        ...(dto.fee != null ? { fee: dto.fee } : {}),
        ...(dto.sortOrder != null ? { sortOrder: dto.sortOrder } : {}),
        ...(dto.isActive != null ? { isActive: dto.isActive } : {}),
      },
    });
  }

  async deleteDeliveryZone(restaurantId: string, zoneId: string) {
    await this.prisma.deliveryZone.findFirstOrThrow({
      where: { id: zoneId, restaurantId },
      select: { id: true },
    });

    await this.prisma.deliveryZone.delete({ where: { id: zoneId } });
    return { ok: true };
  }

  async getPublicDeliveryConfig(restaurantSlug: string) {
    const slug = String(restaurantSlug || '').trim().toLowerCase();
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { slug },
      select: {
        id: true,
        name: true,
        slug: true,
        settings: {
          select: {
            allowDelivery: true,
            whatsappPhone: true,
          },
        },
      },
    });

    if (!restaurant) return null;

    const zones = await this.prisma.deliveryZone.findMany({
      where: { restaurantId: restaurant.id, isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        label: true,
        district: true,
        city: true,
        fee: true,
      },
    });

    return {
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      restaurantSlug: restaurant.slug,
      allowDelivery: restaurant.settings?.allowDelivery ?? true,
      whatsappPhone: restaurant.settings?.whatsappPhone || '',
      deliveryLink: `${process.env.FRONTEND_PUBLIC_URL || 'http://localhost:3000'}/delivery/${restaurant.slug}`,
      zones: zones.map((zone) => ({
        ...zone,
        fee: Number(zone.fee),
      })),
    };
  }

  async resolveDeliveryFeeByAddress(
    restaurantId: string,
    address: { district?: string | null; city?: string | null },
  ) {
    const district = this.normalize(address?.district);
    const city = this.normalize(address?.city);
    if (!district) return null;

    const zones = await this.prisma.deliveryZone.findMany({
      where: { restaurantId, isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        fee: true,
        district: true,
        city: true,
      },
    });

    const exactCity = zones.find((zone) => {
      const zoneDistrict = this.normalize(zone.district);
      const zoneCity = this.normalize(zone.city);
      return zoneDistrict === district && zoneCity && city && zoneCity === city;
    });
    if (exactCity) {
      return { zoneId: exactCity.id, fee: Number(exactCity.fee) };
    }

    const districtOnly = zones.find((zone) => {
      const zoneDistrict = this.normalize(zone.district);
      const zoneCity = this.normalize(zone.city);
      return zoneDistrict === district && !zoneCity;
    });
    if (districtOnly) {
      return { zoneId: districtOnly.id, fee: Number(districtOnly.fee) };
    }

    const districtAnyCity = zones.find((zone) => this.normalize(zone.district) === district);
    if (districtAnyCity) {
      return { zoneId: districtAnyCity.id, fee: Number(districtAnyCity.fee) };
    }

    return null;
  }

  private normalize(value?: string | null) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase();
  }

  private normalizeCustomerQrSessionTimeoutMinutes(value: number) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) {
      return DEFAULT_CUSTOMER_QR_SESSION_TIMEOUT_MINUTES;
    }
    return Math.min(
      MAX_CUSTOMER_QR_SESSION_TIMEOUT_MINUTES,
      Math.max(MIN_CUSTOMER_QR_SESSION_TIMEOUT_MINUTES, Math.round(numeric)),
    );
  }

  private extractCustomerQrSessionTimeoutMinutes(themeJson: unknown) {
    if (!themeJson || typeof themeJson !== 'object' || Array.isArray(themeJson)) {
      return DEFAULT_CUSTOMER_QR_SESSION_TIMEOUT_MINUTES;
    }
    const value = (themeJson as Record<string, unknown>).customerQrSessionTimeoutMinutes;
    return this.normalizeCustomerQrSessionTimeoutMinutes(Number(value));
  }

  private withCustomerQrSessionTimeout(themeJson: unknown, timeoutMinutes: number): Prisma.InputJsonValue {
    const base =
      themeJson && typeof themeJson === 'object' && !Array.isArray(themeJson)
        ? { ...(themeJson as Record<string, unknown>) }
        : {};
    base.customerQrSessionTimeoutMinutes =
      this.normalizeCustomerQrSessionTimeoutMinutes(timeoutMinutes);
    return base as Prisma.InputJsonValue;
  }
}
