import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { TablesService } from './tables.service';
import { UpsertTableDto } from './dto';

@Controller('tables')
@UseGuards(JwtAuthGuard, RolesGuard)
export class TablesController {
  constructor(private readonly tablesService: TablesService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.WAITER)
  findAll(@Req() req: any) {
    return this.tablesService.findAll(req.restaurantId);
  }

  @Get(':id/qrcode')
  @Roles(UserRole.ADMIN, UserRole.WAITER)
  qrcode(@Req() req: any, @Param('id') id: string) {
    return this.tablesService.getQrCode(req.restaurantId, id);
  }

  @Get(':id/history')
  @Roles(UserRole.ADMIN, UserRole.WAITER)
  history(@Req() req: any, @Param('id') id: string) {
    return this.tablesService.history(req.restaurantId, id);
  }

  @Post()
  @Roles(UserRole.ADMIN)
  create(@Req() req: any, @Body() dto: UpsertTableDto) {
    return this.tablesService.create(req.restaurantId, dto);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN)
  update(@Req() req: any, @Param('id') id: string, @Body() dto: UpsertTableDto) {
    return this.tablesService.update(req.restaurantId, id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  remove(@Req() req: any, @Param('id') id: string) {
    return this.tablesService.remove(req.restaurantId, id);
  }
}
