import { Body, Controller, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import {
  ClaimPrintJobsDto,
  CreatePairingCodeDto,
  CreateTestPrintJobDto,
  ListPrintJobsQueryDto,
  PairAgentDto,
  ReportPrintJobResultDto,
  UpdatePrintingConfigDto,
} from './dto';
import { PrintingService } from './printing.service';

@Controller('printing')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class PrintingController {
  constructor(private readonly printingService: PrintingService) {}

  @Get('config')
  getConfig(@Req() req: any) {
    return this.printingService.getAdminConfig(req.restaurantId);
  }

  @Patch('config')
  updateConfig(@Req() req: any, @Body() dto: UpdatePrintingConfigDto) {
    return this.printingService.updateAdminConfig(req.restaurantId, dto);
  }

  @Post('config/rotate-token')
  rotateToken(@Req() req: any) {
    return this.printingService.rotateAgentToken(req.restaurantId);
  }

  @Post('pairing-code')
  createPairingCode(@Req() req: any, @Body() dto: CreatePairingCodeDto) {
    return this.printingService.createPairingCode(req.restaurantId, dto);
  }

  @Get('jobs')
  listJobs(@Req() req: any, @Query() query: ListPrintJobsQueryDto) {
    return this.printingService.listJobs(req.restaurantId, query);
  }

  @Post('jobs/:id/retry')
  retryJob(@Req() req: any, @Param('id') id: string) {
    return this.printingService.retryJob(req.restaurantId, id);
  }

  @Post('jobs/recover-stale')
  recoverStale(@Req() req: any) {
    return this.printingService.recoverStaleJobs(req.restaurantId);
  }

  @Post('test-ticket')
  createTestTicket(@Req() req: any, @Body() dto: CreateTestPrintJobDto) {
    return this.printingService.createTestJob(req.restaurantId, dto);
  }
}

@Controller('public/printing')
export class PublicPrintingController {
  constructor(private readonly printingService: PrintingService) {}

  @Post('pair')
  pair(@Body() dto: PairAgentDto) {
    return this.printingService.pairAgent(dto);
  }

  @Post('claim')
  claim(@Body() dto: ClaimPrintJobsDto) {
    return this.printingService.claimJobs(dto);
  }

  @Post('jobs/:id/result')
  reportResult(@Param('id') id: string, @Body() dto: ReportPrintJobResultDto) {
    return this.printingService.reportJobResult(id, dto);
  }
}
