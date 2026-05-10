import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { SaasService } from './saas.service';
import { OnboardRestaurantDto } from './dto';
import { PlatformJwtAuthGuard } from '../platform-auth/platform-jwt-auth.guard';

@Controller('saas')
export class SaasController {
  constructor(private readonly saasService: SaasService) {}

  @Post('onboarding')
  onboardPublic(@Body() dto: OnboardRestaurantDto) {
    return this.saasService.onboardRestaurant(dto);
  }

  @UseGuards(PlatformJwtAuthGuard)
  @Get('restaurants')
  restaurants() {
    return this.saasService.listRestaurants();
  }

  @UseGuards(PlatformJwtAuthGuard)
  @Get('restaurants/:id')
  restaurant(@Param('id') id: string) {
    return this.saasService.getRestaurant(id);
  }

  @UseGuards(PlatformJwtAuthGuard)
  @Get('restaurants/:id/qrcodes')
  qrcodes(@Param('id') id: string) {
    return this.saasService.getRestaurantQRCodes(id);
  }

  @UseGuards(PlatformJwtAuthGuard)
  @Post('restaurants')
  onboardProtected(@Req() req: any, @Body() dto: OnboardRestaurantDto) {
    return this.saasService.onboardRestaurant(dto, req.user);
  }
}
