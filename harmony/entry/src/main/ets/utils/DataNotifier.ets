import { http } from '@kit.NetworkKit';
import { notificationManager } from '@kit.NotificationKit';
import { preferences } from '@kit.ArkData';
import { common } from '@kit.AbilityKit';
import { BusinessError } from '@kit.BasicServicesKit';

/**
 * 数据更新本地通知。
 * 每次调用 check()：
 *  1. 拉取云端轻量标记 notice.json（含最新数据日期）
 *  2. 与本地 preferences 中已通知日期比对
 *  3. 若日期更新，发布本地通知，记录新日期
 * 首次运行时只记录日期，不打扰用户。
 */
export class DataNotifier {
  private static readonly TAG = '[LimitUpLadder][Notifier]';
  private static readonly URL =
    'https://limit-up-ladder-32532.app.workbuddy.host/notice.json?sharecode=M77FH5XTIH&v=' + Date.now();
  private static readonly PREF_NAME = 'ladder_notice';
  private static readonly KEY_DATE = 'last_notified_date';
  private static readonly NOTICE_ID = 20261130;

  static async check(context: common.UIAbilityContext): Promise<void> {
    try {
      const prefs = preferences.getPreferencesSync(context, { name: DataNotifier.PREF_NAME });
      const lastDate = prefs.hasSync(DataNotifier.KEY_DATE)
        ? String(prefs.getSync(DataNotifier.KEY_DATE, ''))
        : '';

      const req = http.createHttp();
      const resp = await req.request(DataNotifier.URL, {
        method: http.RequestMethod.GET,
        header: { 'Accept': 'application/json' },
        connectTimeout: 8000,
        readTimeout: 8000
      });
      const raw = typeof resp.result === 'string' ? resp.result : '';
      req.destroy();

      if (resp.responseCode !== 200 || !raw) {
        console.warn(`${DataNotifier.TAG} fetch failed: code=${resp.responseCode}`);
        return;
      }

      const info: Record<string, Object> = JSON.parse(raw) as Record<string, Object>;
      const date = String(info['date'] ?? '');
      const count = Number(info['count'] ?? 0);
      if (!date) {
        console.warn(`${DataNotifier.TAG} missing date`);
        return;
      }

      // 首次运行或日期变化：发布通知并更新记录
      if (date !== lastDate) {
        await DataNotifier.publish(context, date, count);
        prefs.putSync(DataNotifier.KEY_DATE, date);
        prefs.flush();
        console.info(`${DataNotifier.TAG} notified ${date} (was ${lastDate || 'none'})`);
      }
    } catch (err) {
      const e = err as BusinessError;
      console.error(`${DataNotifier.TAG} error: ${JSON.stringify(e)}`);
    }
  }

  /** 将 2026-11-30 转为 2026年11月30日 */
  private static toChineseDate(date: string): string {
    const parts = date.split('-');
    if (parts.length === 3) {
      return `${parts[0]}年${Number(parts[1])}月${Number(parts[2])}日`;
    }
    return date;
  }

  private static async publish(context: common.UIAbilityContext, date: string, count: number): Promise<void> {
    try {
      const enabled = notificationManager.isNotificationEnabledSync();
      if (!enabled) {
        // 未授权时请求一次（HarmonyOS 弹出系统授权框）
        await notificationManager.requestEnableNotification(context);
      }

      const cnDate = DataNotifier.toChineseDate(date);
      const request: notificationManager.NotificationRequest = {
        id: DataNotifier.NOTICE_ID,
        content: {
          notificationContentType: notificationManager.ContentType.NOTIFICATION_CONTENT_BASIC_TEXT,
          normal: {
            title: `涨停天梯 · ${cnDate}数据已推送`,
            text: `${cnDate} 归档完成，共 ${count} 只涨停股，点击查看`,
            additionalText: '涨停天梯'
          }
        },
        appMessageId: 'ladder-daily-' + date
      };
      await notificationManager.publish(request);
    } catch (e) {
      const err = e as BusinessError;
      console.warn(`${DataNotifier.TAG} publish failed: ${JSON.stringify(err)}`);
    }
  }
}
