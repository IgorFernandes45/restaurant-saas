import { Body, Controller, Get, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { ReportsOverviewQueryDto, UpdateAutoCloseConfigDto } from './dto';
import { ReportsService } from './reports.service';

@Controller('reports')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('overview')
  overview(@Req() req: any, @Query() query: ReportsOverviewQueryDto) {
    return this.reportsService.overview(req.restaurantId, query);
  }

  @Get('auto-close-config')
  autoCloseConfig(@Req() req: any) {
    return this.reportsService.getAutoCloseConfig(req.restaurantId);
  }

  @Patch('auto-close-config')
  updateAutoCloseConfig(@Req() req: any, @Body() dto: UpdateAutoCloseConfigDto) {
    return this.reportsService.updateAutoCloseConfig(req.restaurantId, dto);
  }

  @Post('close-shift')
  closeShift(@Req() req: any) {
    return this.reportsService.closeShift(req.restaurantId, req.user);
  }
}
