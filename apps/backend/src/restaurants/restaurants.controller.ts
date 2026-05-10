import { Controller, Get, Param, Query } from '@nestjs/common';
import { RestaurantsService } from './restaurants.service';

@Controller('public/restaurants')
export class RestaurantsController {
  constructor(private readonly restaurantsService: RestaurantsService) {}

  @Get(':slug/menu')
  getMenu(@Param('slug') slug: string, @Query('mode') mode?: string) {
    return this.restaurantsService.findPublicMenu(slug, mode);
  }
}
