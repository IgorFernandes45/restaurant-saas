import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { ProductsService } from './products.service';
import { UpsertProductDto } from './dto';

@Controller('products')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.WAITER)
  findAll(@Req() req: any) {
    return this.productsService.findAll(req.restaurantId);
  }

  @Post()
  @Roles(UserRole.ADMIN)
  create(@Req() req: any, @Body() dto: UpsertProductDto) {
    return this.productsService.create(req.restaurantId, dto);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN)
  update(@Req() req: any, @Param('id') id: string, @Body() dto: UpsertProductDto) {
    return this.productsService.update(req.restaurantId, id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  remove(@Req() req: any, @Param('id') id: string) {
    return this.productsService.remove(req.restaurantId, id);
  }
}
