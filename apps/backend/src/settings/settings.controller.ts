import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import {
  CreateDeliveryZoneDto,
  UpdateBillingSettingsDto,
  UpdateDeliverySettingsDto,
  UpdateDeliveryZoneDto,
} from './dto';
import { SettingsService } from './settings.service';

@Controller('settings')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get('billing')
  billing(@Req() req: any) {
    return this.settingsService.getBillingConfig(req.restaurantId);
  }

  @Patch('billing')
  updateBilling(@Req() req: any, @Body() dto: UpdateBillingSettingsDto) {
    return this.settingsService.updateBillingConfig(req.restaurantId, dto);
  }

  @Get('delivery')
  delivery(@Req() req: any) {
    return this.settingsService.getDeliveryConfig(req.restaurantId);
  }

  @Patch('delivery')
  updateDelivery(@Req() req: any, @Body() dto: UpdateDeliverySettingsDto) {
    return this.settingsService.updateDeliveryConfig(req.restaurantId, dto);
  }

  @Get('delivery/zones')
  deliveryZones(@Req() req: any) {
    return this.settingsService.listDeliveryZones(req.restaurantId);
  }

  @Patch('delivery/zones/:zoneId')
  updateDeliveryZone(@Req() req: any, @Body() dto: UpdateDeliveryZoneDto, @Param('zoneId') zoneId: string) {
    return this.settingsService.updateDeliveryZone(req.restaurantId, zoneId, dto);
  }

  @Delete('delivery/zones/:zoneId')
  deleteDeliveryZone(@Req() req: any, @Param('zoneId') zoneId: string) {
    return this.settingsService.deleteDeliveryZone(req.restaurantId, zoneId);
  }

  @Post('delivery/zones')
  createDeliveryZone(@Req() req: any, @Body() dto: CreateDeliveryZoneDto) {
    return this.settingsService.createDeliveryZone(req.restaurantId, dto);
  }
}
