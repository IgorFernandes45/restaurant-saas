import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { CacheModule } from './cache/cache.module';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { PlatformAuthModule } from './platform-auth/platform-auth.module';
import { RestaurantsModule } from './restaurants/restaurants.module';
import { UsersModule } from './users/users.module';
import { CategoriesModule } from './categories/categories.module';
import { ProductsModule } from './products/products.module';
import { TablesModule } from './tables/tables.module';
import { OrdersModule } from './orders/orders.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { RestaurantScopeInterceptor } from './common/interceptors/restaurant-scope.interceptor';
import { RolesGuard } from './common/guards/roles.guard';
import { WsEventsGateway } from './sockets/ws-events.gateway';
import { SaasModule } from './saas/saas.module';
import { QrCodeModule } from './qr-code/qr-code.module';
import { ReportsModule } from './reports/reports.module';
import { PrintingModule } from './printing/printing.module';
import { SettingsModule } from './settings/settings.module';
import { HealthController } from './health.controller';

const throttleTtlRaw = Number(process.env.THROTTLE_TTL_MS || 60_000);
const throttleLimitRaw = Number(process.env.THROTTLE_LIMIT || 1200);
const throttleTtl = Number.isFinite(throttleTtlRaw) && throttleTtlRaw > 0 ? throttleTtlRaw : 60_000;
const throttleLimit = Number.isFinite(throttleLimitRaw) && throttleLimitRaw > 0 ? throttleLimitRaw : 1200;

@Module({
  controllers: [HealthController],
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    CacheModule,
    ThrottlerModule.forRoot([{ ttl: throttleTtl, limit: throttleLimit }]),
    PrismaModule,
    QrCodeModule,
    AuthModule,
    PlatformAuthModule,
    SaasModule,
    RestaurantsModule,
    UsersModule,
    CategoriesModule,
    ProductsModule,
    TablesModule,
    OrdersModule,
    DashboardModule,
    ReportsModule,
    PrintingModule,
    SettingsModule,
  ],
  providers: [
    
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    RolesGuard,
    { provide: APP_INTERCEPTOR, useClass: RestaurantScopeInterceptor },
  ],
})
export class AppModule {}
