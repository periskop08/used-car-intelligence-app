import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt.guard';
import { GetUser, UserPayload } from '../auth/get-user.decorator';
import { NotificationsService } from './notifications.service';
import { PrismaService } from '../../prisma.service';

@ApiTags('Notifications')
@Controller()
export class NotificationsController {
  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('me/notifications')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Kullanıcının bildirimlerini ve okunmamış sayısını listele' })
  async getMyNotifications(
    @GetUser() user: UserPayload,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.notificationsService.getUserNotifications(
      user.id,
      page ? parseInt(page, 10) : 1,
      limit ? parseInt(limit, 10) : 30,
    );
  }

  @Get('me/notifications/unread-count')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Okunmamış bildirim sayısını getir' })
  async getUnreadCount(@GetUser() user: UserPayload) {
    return this.notificationsService.getUnreadCount(user.id);
  }

  @Patch('me/notifications/:id/read')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Tek bir bildirimi okundu olarak işaretle' })
  async markRead(@GetUser() user: UserPayload, @Param('id') id: string) {
    return this.notificationsService.markAsRead(user.id, id);
  }

  @Patch('me/notifications/read-all')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Tüm bildirimleri okundu olarak işaretle' })
  async markAllRead(@GetUser() user: UserPayload) {
    return this.notificationsService.markAllAsRead(user.id);
  }

  @Delete('me/notifications/:id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Bildirimi sil' })
  async deleteNotification(@GetUser() user: UserPayload, @Param('id') id: string) {
    return this.notificationsService.deleteNotification(user.id, id);
  }

  @Post('me/push-tokens')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Expo Push bildirim token kaydı' })
  async registerPushToken(
    @GetUser() user: UserPayload,
    @Body() body: { token: string; platform?: string },
  ) {
    return this.notificationsService.registerPushToken(
      user.id,
      body?.token,
      body?.platform || 'ios',
    );
  }

  @Delete('me/push-tokens')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Expo Push token kaydını pasife al' })
  async unregisterPushToken(
    @GetUser() user: UserPayload,
    @Body() body: { token: string },
  ) {
    return this.notificationsService.unregisterPushToken(user.id, body?.token);
  }

  @Get('admin/notifications/pending-summary')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: Bekleyen ilan, club gönderisi ve şikayet sayaç özeti (Smart Polling)' })
  async getAdminPendingSummary(@GetUser() user: UserPayload) {
    if (
      user.role !== 'ADMIN' &&
      user.role !== 'SUPER_ADMIN' &&
      user.role !== 'MODERATOR'
    ) {
      throw new ForbiddenException('Bu işlem için yönetici yetkisi gerekir.');
    }
    return this.notificationsService.getAdminPendingSummary();
  }

  @Post('admin/notifications/broadcast')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Admin: Tek kullanıcıya veya tüm kullanıcılara bildirim gönder' })
  async adminBroadcast(
    @GetUser() user: UserPayload,
    @Body()
    body: {
      title: string;
      message: string;
      userIds?: string[];
      actionUrl?: string;
    },
  ) {
    if (user.role !== 'ADMIN' && user.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException('Bu işlem için admin yetkisi gerekir.');
    }

    const title = (body?.title || '').trim();
    const message = (body?.message || '').trim();
    if (!title || !message) {
      return { success: false, count: 0 };
    }

    let targetIds = Array.isArray(body.userIds) ? body.userIds.filter(Boolean) : [];
    if (targetIds.length === 0) {
      const activeUsers = await this.prisma.user.findMany({
        where: { isActive: true },
        select: { id: true },
        take: 5000,
      });
      targetIds = activeUsers.map((u) => u.id);
    }

    const res = await this.notificationsService.notifyManyUsers(targetIds, {
      category: 'ADMIN_ANNOUNCEMENT',
      type: 'ADMIN_BROADCAST',
      title,
      body: message,
      actionUrl: body.actionUrl || '/(tabs)',
    });

    return { success: true, sentCount: res.count };
  }
}
