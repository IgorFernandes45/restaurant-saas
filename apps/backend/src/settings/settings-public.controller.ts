import { Controller, Get, Param } from '@nestjs/common';
import { SettingsService } from './settings.service';

@Controller('public/restaurants')
export class SettingsPublicController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get(':slug/delivery-config')
  deliveryConfig(@Param('slug') slug: string) {
    return this.settingsService.getPublicDeliveryConfig(slug);
  }
}
