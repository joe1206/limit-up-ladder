import { AbilityConstant, UIAbility, Want } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { BusinessError } from '@kit.BasicServicesKit';
import { DataNotifier } from '../utils/DataNotifier';

export default class EntryAbility extends UIAbility {

  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    console.info('[LimitUpLadder] EntryAbility onCreate');
  }

  onDestroy(): void {
    console.info('[LimitUpLadder] EntryAbility onDestroy');
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    windowStage.loadContent('pages/Index', (err) => {
      if (err.code) {
        console.error(`[LimitUpLadder] loadContent failed, code: ${err.code}, message: ${err.message}`);
        return;
      }
      console.info('[LimitUpLadder] loadContent success');
    });
  }

  onWindowStageDestroy(): void {
    console.info('[LimitUpLadder] EntryAbility onWindowStageDestroy');
  }

  onForeground(): void {
    console.info('[LimitUpLadder] EntryAbility onForeground');
    // 应用启动/从后台返回时检查云端数据标记，发现新数据则发本地通知
    DataNotifier.check(this.context).catch((err: BusinessError) => {
      console.error(`[LimitUpLadder] data notice check failed: ${JSON.stringify(err)}`);
    });
  }

  onBackground(): void {
    console.info('[LimitUpLadder] EntryAbility onBackground');
  }
}
