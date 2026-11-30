import { AbilityConstant, UIAbility, Want } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';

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
  }

  onBackground(): void {
    console.info('[LimitUpLadder] EntryAbility onBackground');
  }
}
