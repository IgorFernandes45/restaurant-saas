import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ProductSector, UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { OrdersService } from './orders.service';
import {
  CloseOrderDto,
  CreateOrderDto,
  PartialCloseOrderDto,
  RequestBillDto,
  SplitPreviewDto,
  TransferOrderTableDto,
  UpdateOrderDto,
  UpdateOrderItemDto,
  UpdateOrderItemStatusDto,
} from './dto';

@Controller()
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post('public/restaurants/:slug/orders')
  createPublic(@Param('slug') slug: string, @Body() dto: CreateOrderDto, @Query('lite') lite?: string) {
    const liteMode = ['1', 'true', 'yes', 'on'].includes(String(lite || '').toLowerCase());
    return this.ordersService.createPublic(slug, dto, { lite: liteMode });
  }

  @Get('public/restaurants/:slug/commands/by-table/:tableNumber')
  findOpenByTablePublic(
    @Param('slug') slug: string,
    @Param('tableNumber') tableNumber: string,
    @Query('tableToken') tableToken?: string,
  ) {
    return this.ordersService.findOpenByTablePublic(slug, Number(tableNumber), tableToken);
  }

  @Post('public/restaurants/:slug/commands/:tableNumber/request-bill')
  requestBillPublic(
    @Param('slug') slug: string,
    @Param('tableNumber') tableNumber: string,
    @Body() dto: RequestBillDto,
    @Query('tableToken') tableToken?: string,
  ) {
    return this.ordersService.requestBillPublic(slug, Number(tableNumber), dto, tableToken);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get('orders')
  @Roles(UserRole.ADMIN, UserRole.WAITER)
  findAll(@Req() req: any) {
    return this.ordersService.findAll(req.restaurantId);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get('orders/:id')
  @Roles(UserRole.ADMIN, UserRole.WAITER)
  findOne(@Req() req: any, @Param('id') id: string) {
    return this.ordersService.findOne(req.restaurantId, id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get('orders/:id/receipt')
  @Roles(UserRole.ADMIN, UserRole.WAITER, UserRole.KITCHEN, UserRole.BARMAN)
  receipt(@Req() req: any, @Param('id') id: string) {
    return this.ordersService.receipt(req.restaurantId, id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get('commands/open')
  @Roles(UserRole.ADMIN, UserRole.WAITER)
  findOpenCommands(@Req() req: any, @Query('summary') summary?: string) {
    const summaryEnabled = ['1', 'true', 'yes', 'on'].includes(String(summary || '').toLowerCase());
    return this.ordersService.findOpenCommands(req.restaurantId, { summary: summaryEnabled });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get('commands/open/by-table/:tableNumber')
  @Roles(UserRole.ADMIN, UserRole.WAITER)
  findOpenByTable(@Req() req: any, @Param('tableNumber') tableNumber: string) {
    return this.ordersService.findOpenByTable(req.restaurantId, Number(tableNumber));
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post('orders')
  @Roles(UserRole.ADMIN, UserRole.WAITER)
  create(@Req() req: any, @Body() dto: CreateOrderDto, @Query('lite') lite?: string) {
    const liteMode = ['1', 'true', 'yes', 'on'].includes(String(lite || '').toLowerCase());
    return this.ordersService.create(req.restaurantId, dto, req.user, { lite: liteMode });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Patch('orders/:id')
  @Roles(UserRole.ADMIN, UserRole.WAITER)
  update(@Req() req: any, @Param('id') id: string, @Body() dto: UpdateOrderDto, @Query('lite') lite?: string) {
    const liteMode = ['1', 'true', 'yes', 'on'].includes(String(lite || '').toLowerCase());
    return this.ordersService.update(req.restaurantId, id, dto, req.user, { lite: liteMode });
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Patch('orders/:id/items/:itemId')
  @Roles(UserRole.ADMIN, UserRole.WAITER)
  updateItem(
    @Req() req: any,
    @Param('id') id: string,
    @Param('itemId') itemId: string,
    @Body() dto: UpdateOrderItemDto,
  ) {
    return this.ordersService.updateItem(req.restaurantId, id, itemId, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Patch('orders/:id/request-bill')
  @Roles(UserRole.ADMIN, UserRole.WAITER)
  requestBill(@Req() req: any, @Param('id') id: string, @Body() dto: RequestBillDto) {
    return this.ordersService.requestBill(req.restaurantId, id, req.user, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Patch('orders/:id/close')
  @Roles(UserRole.ADMIN)
  close(@Req() req: any, @Param('id') id: string, @Body() dto: CloseOrderDto) {
    return this.ordersService.close(req.restaurantId, id, dto, req.user);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post('orders/:id/split-preview')
  @Roles(UserRole.ADMIN)
  splitPreview(@Req() req: any, @Param('id') id: string, @Body() dto: SplitPreviewDto) {
    return this.ordersService.splitPreview(req.restaurantId, id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Patch('orders/:id/partial-close')
  @Roles(UserRole.ADMIN)
  partialClose(@Req() req: any, @Param('id') id: string, @Body() dto: PartialCloseOrderDto) {
    return this.ordersService.partialClose(req.restaurantId, id, dto, req.user);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Patch('orders/:id/transfer-table')
  @Roles(UserRole.ADMIN)
  transfer(@Req() req: any, @Param('id') id: string, @Body() dto: TransferOrderTableDto) {
    return this.ordersService.transferTable(req.restaurantId, id, dto, req.user);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get('production/kitchen')
  @Roles(UserRole.KITCHEN, UserRole.ADMIN)
  findKitchen(@Req() req: any) {
    return this.ordersService.findProductionQueue(req.restaurantId, ProductSector.KITCHEN);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get('production/bar')
  @Roles(UserRole.BARMAN, UserRole.ADMIN)
  findBar(@Req() req: any) {
    return this.ordersService.findProductionQueue(req.restaurantId, ProductSector.BAR);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Patch('orders/:id/sector-status')
  @Roles(UserRole.KITCHEN, UserRole.BARMAN, UserRole.ADMIN)
  updateSectorStatus(@Req() req: any, @Param('id') id: string, @Body() dto: UpdateOrderItemStatusDto) {
    return this.ordersService.updateSectorStatus(req.restaurantId, id, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Patch('orders/:id/cancel')
  @Roles(UserRole.ADMIN)
  cancel(@Req() req: any, @Param('id') id: string) {
    return this.ordersService.cancel(req.restaurantId, id, req.user);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Patch('orders/:id/items/:itemId/cancel')
  @Roles(UserRole.ADMIN)
  cancelItem(@Req() req: any, @Param('id') id: string, @Param('itemId') itemId: string) {
    return this.ordersService.cancelItem(req.restaurantId, id, itemId);
  }
}
